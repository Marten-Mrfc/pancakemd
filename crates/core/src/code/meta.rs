use std::ops::RangeInclusive;

use crate::diagnostic::{Diagnostic, closest, is_clear};

pub type Lines = RangeInclusive<usize>;

const OPTIONS: [&str; 17] = [
    "title",
    "lang",
    "mark",
    "ins",
    "del",
    "highlight",
    "collapse",
    "focus",
    "showLineNumbers",
    "startLine",
    "wrap",
    "collapse-traces",
    "frame",
    "file",
    "vars",
    "types",
    "run",
];

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Kind {
    Mark,
    Ins,
    Del,
}

impl Kind {
    pub fn tag(self) -> &'static str {
        match self {
            Kind::Mark => "mark",
            Kind::Ins => "ins",
            Kind::Del => "del",
        }
    }
}

#[derive(Debug, PartialEq)]
pub struct LineMark {
    pub kind: Kind,
    pub lines: Lines,
    pub label: Option<String>,
}

#[derive(Debug, PartialEq)]
pub enum Pattern {
    Text(String),
    Regex(String),
}

/// The options written after the language of a code fence.
#[derive(Debug, Default)]
pub struct Meta {
    pub title: Option<String>,
    /// A file to take the code from, or just its name.
    pub file: Option<String>,
    pub lang: Option<String>,
    pub frame: Option<String>,
    pub marks: Vec<LineMark>,
    pub texts: Vec<(Kind, Pattern)>,
    pub collapse: Vec<Lines>,
    pub focus: Vec<Lines>,
    pub numbers: bool,
    pub start: Option<usize>,
    /// Only set when the author chose.
    pub wrap: Option<bool>,
    pub collapse_traces: bool,
    /// Names in the code show their TypeScript type.
    pub types: bool,
    /// `pancakemd test` runs the code.
    pub run: bool,
}

enum Value {
    None,
    Text(String),
    Regex(String),
    Braces(String),
}

impl Value {
    fn text(self) -> Option<String> {
        match self {
            Value::None => None,
            Value::Text(t) | Value::Regex(t) => Some(t),
            Value::Braces(t) => Some(t.trim().trim_matches(['"', '\'']).to_string()),
        }
    }

    fn enabled(self) -> bool {
        !matches!(self.text().as_deref(), Some("false"))
    }
}

pub fn parse(source: &str, errors: &mut Vec<Diagnostic>) -> Meta {
    let mut meta = Meta::default();
    read(source, false, &mut meta, errors);
    meta
}

/// Whether braces hold options, as in `{file="a.html" copy=true}` of Hugo, and not lines.
fn has_options(rest: &str) -> bool {
    rest.split_once('}').is_some_and(|(inside, _)| {
        inside.split_once('=').is_some_and(|(name, _)| {
            name.ends_with(|c: char| c.is_ascii_alphanumeric()) && !name.contains(['"', '\'', '/'])
        })
    })
}

fn read(source: &str, is_list: bool, meta: &mut Meta, errors: &mut Vec<Diagnostic>) {
    let mut cursor = Cursor { rest: source, is_list };
    loop {
        cursor.rest = cursor.rest.trim_start();
        let Some(first) = cursor.rest.chars().next() else { break };
        match first {
            '{' if has_options(cursor.rest) => {
                let inner = cursor.enclosed('}').unwrap_or_default();
                read(&inner, true, meta, errors);
            }
            '{' if has_object(cursor.rest) => {
                let inner = cursor.enclosed('}').unwrap_or_default();
                read_object(&inner, meta, errors);
            }
            '{' | '"' | '\'' | '/' => {
                let value = cursor.value();
                meta.add_mark(Kind::Mark, value, errors);
            }
            '[' => {
                if let Some(label) = cursor.enclosed(']') {
                    meta.title.get_or_insert(label);
                }
            }
            ',' => cursor.rest = &cursor.rest[1..],
            c if c.is_ascii_alphabetic() => {
                let name = cursor.name();
                if cursor.rest.starts_with(['/', '.', ':']) {
                    cursor.skip_word();
                    continue;
                }
                let value = if cursor.rest.starts_with('=') {
                    cursor.rest = &cursor.rest[1..];
                    cursor.value()
                } else {
                    Value::None
                };
                meta.set(name, value, errors);
            }
            _ => cursor.skip_word(),
        }
    }
}

impl Meta {
    fn set(&mut self, name: &str, value: Value, errors: &mut Vec<Diagnostic>) {
        match name {
            "title" | "filename" => self.title = value.text().filter(|t| !t.is_empty()),
            "file" => self.file = value.text().filter(|t| !t.is_empty()),
            "lang" => self.lang = value.text(),
            "frame" => self.frame = value.text(),
            "mark" | "highlight" => {
                if let Value::Text(text) = &value
                    && let Some(sets) = sets_with_kinds(text)
                {
                    for (kind, lines) in sets {
                        self.add_mark(kind, Value::Braces(lines.to_string()), errors);
                    }
                    return;
                }
                let value = match value {
                    Value::Text(text) if is_line_set(&text) => Value::Braces(text),
                    value => value,
                };
                self.add_mark(Kind::Mark, value, errors);
            }
            "hl_lines" => {
                let text = value.text().unwrap_or_default();
                let lines = text
                    .replace(' ', ",")
                    .replace(",,", ",")
                    .replace(['"', '\'', '[', ']'], "");
                self.add_mark(Kind::Mark, Value::Braces(lines), errors);
            }
            "linenums" | "linenos" => self.numbers = value.enabled(),
            "ins" => self.add_mark(Kind::Ins, value, errors),
            "del" => self.add_mark(Kind::Del, value, errors),
            "collapse" if matches!(&value, Value::Text(text) if text == "true" || text == "false") => {}
            "collapse" => self.collapse.extend(line_sets(value, errors)),
            "focus" => self.focus.extend(line_sets(value, errors)),
            "showLineNumbers" => self.numbers = value.enabled(),
            "hideLineNumbers" => self.numbers = false,
            "wrap" => self.wrap = Some(value.enabled()),
            "types" => self.types = value.enabled(),
            "run" => self.run = value.enabled(),
            "collapse-traces" => self.collapse_traces = value.enabled(),
            "startLine" | "startFrom" => match value.text().and_then(|t| t.parse().ok()) {
                Some(start) => {
                    self.start = Some(start);
                    self.numbers = true;
                }
                None => errors.push(
                    Diagnostic::warning("code/bad-number", "startLine needs a number").hint("Write it as startLine=10"),
                ),
            },
            _ => {
                if let Some(known) = suggest(name, OPTIONS) {
                    let problem = Diagnostic::warning("code/unknown-option", format!("unknown code option \"{name}\""));
                    let problem = if is_clear(name, known, OPTIONS) {
                        problem.fix(name, known)
                    } else {
                        problem
                    };
                    errors.push(problem.did_you_mean(Some(format!("\"{known}\""))));
                }
            }
        }
    }

    fn add_mark(&mut self, kind: Kind, value: Value, errors: &mut Vec<Diagnostic>) {
        match value {
            Value::None => {}
            Value::Text(text) if text.is_empty() => {}
            Value::Text(text) => self.texts.push((kind, Pattern::Text(text))),
            Value::Regex(source) => self.texts.push((kind, Pattern::Regex(source))),
            Value::Braces(source) if [": [", ": {"].iter().any(|sign| source.contains(sign)) => {}
            Value::Braces(source) => {
                for item in split_items(&source) {
                    let (label, range) = split_label(item);
                    for range in range.split(',').map(str::trim) {
                        match parse_range(range) {
                            Some(lines) => self.marks.push(LineMark {
                                kind,
                                lines,
                                label: label.clone(),
                            }),
                            None => errors.push(bad_range(range)),
                        }
                    }
                }
            }
        }
    }
}

fn line_sets(value: Value, errors: &mut Vec<Diagnostic>) -> Vec<Lines> {
    let Some(source) = value.text() else { return Vec::new() };
    split_items(&source)
        .into_iter()
        .filter_map(|item| {
            let range = parse_range(item);
            if range.is_none() {
                errors.push(bad_range(item));
            }
            range
        })
        .collect()
}

/// Other tools write marked lines as `highlight="1,4-6"`.
fn is_line_set(text: &str) -> bool {
    text.starts_with(|c: char| c.is_ascii_digit())
        && text.chars().all(|c| c.is_ascii_digit() || matches!(c, ',' | '-' | ' '))
}

/// Lines with their kind behind them, as in `highlight=3-5;add|7;delete` on the site of Prisma.
fn sets_with_kinds(text: &str) -> Option<Vec<(Kind, &str)>> {
    let sets = text.split('|').map(|set| {
        let (lines, name) = set.split_once(';').filter(|(lines, _)| is_line_set(lines))?;
        let kind = match name.trim_end_matches(';') {
            "add" => Kind::Ins,
            "delete" => Kind::Del,
            _ => Kind::Mark,
        };
        Some((kind, lines))
    });
    sets.collect()
}

/// Whether braces hold an object, as in `{header: "app.ts", highlight: [3, 5]}` and `{hideCopy}` of Angular.
fn has_object(rest: &str) -> bool {
    let inside = rest[1..].split_once('}').map_or("", |(inside, _)| inside);
    let name = inside.split([':', ',']).next().unwrap_or_default().trim();
    let is_name = !name.is_empty() && name.bytes().all(|byte| byte.is_ascii_alphabetic());
    is_name && (inside.contains(':') || matches!(name, "avoid" | "prefer" | "hideCopy" | "hideDollar" | "linenums"))
}

fn read_object(source: &str, meta: &mut Meta, errors: &mut Vec<Diagnostic>) {
    let mut in_lines = false;
    for item in split_items(source) {
        let (name, value) = item.split_once(':').unwrap_or((item, ""));
        in_lines = name.trim() == "highlight" || in_lines && name.starts_with(|c: char| c.is_ascii_digit());
        let value = value.trim();
        match name.trim() {
            "header" | "title" => meta.title = Some(value.trim_matches(['"', '\'', '`']).to_string()),
            "linenums" => meta.numbers = value != "false",
            name if in_lines => {
                let lines = if name == "highlight" { value } else { name };
                let lines = lines.trim_matches(['[', ']', ' ', '"', '\'']).to_string();
                meta.add_mark(Kind::Mark, Value::Braces(lines), errors);
            }
            _ => {}
        }
    }
}

fn bad_range(source: &str) -> Diagnostic {
    let message = format!("\"{source}\" is not a line or a range of lines");
    Diagnostic::warning("code/bad-range", message).hint("Write lines as {4} or {4-6}")
}

fn split_items(source: &str) -> Vec<&str> {
    let mut items = Vec::new();
    let mut quote = None;
    let mut start = 0;
    for (i, c) in source.char_indices() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '"' || c == '\'' => quote = Some(c),
            None if c == ',' => {
                items.push(&source[start..i]);
                start = i + 1;
            }
            None => {}
        }
    }
    items.push(&source[start..]);
    items.into_iter().map(str::trim).filter(|s| !s.is_empty()).collect()
}

fn split_label(item: &str) -> (Option<String>, &str) {
    let Some(quote) = item.chars().next().filter(|c| matches!(c, '"' | '\'')) else {
        return (None, item);
    };
    let Some((label, rest)) = item[1..].rsplit_once(quote) else {
        return (None, item);
    };
    match rest.trim_start().strip_prefix(':') {
        Some(range) => (Some(label.to_string()).filter(|l| !l.is_empty()), range.trim()),
        None if rest.trim().is_empty() => (None, label),
        None => (None, item),
    }
}

fn parse_range(source: &str) -> Option<Lines> {
    let (from, to) = source.split_once('-').unwrap_or((source, source));
    let from: usize = from.trim().parse().ok()?;
    let to: usize = to.trim().parse().ok()?;
    (from > 0 && to > 0).then(|| from.min(to)..=from.max(to))
}

/// A known name for a misspelled one. Short names are left alone, because almost any of them is one letter away.
pub fn suggest<'n>(name: &str, known: impl IntoIterator<Item = &'n str>) -> Option<&'n str> {
    if name.len() < 4 {
        return None;
    }
    closest(name, known)
}

struct Cursor<'a> {
    rest: &'a str,
    /// Whether a comma ends a value, as in `{linenos=true,hl_lines=4}`.
    is_list: bool,
}

impl<'a> Cursor<'a> {
    fn name(&mut self) -> &'a str {
        let end = self
            .rest
            .find(|c: char| !c.is_ascii_alphanumeric() && c != '-' && c != '_')
            .unwrap_or(self.rest.len());
        let (name, rest) = self.rest.split_at(end);
        self.rest = rest;
        name
    }

    fn skip_word(&mut self) {
        let end = self.rest.find(char::is_whitespace).unwrap_or(self.rest.len());
        self.rest = &self.rest[end..];
    }

    /// A pattern with a slash of its own, such as `/(?<!//.*)a/`, ends at the slash before a space.
    fn pattern(&mut self) -> Option<String> {
        let end = self.rest.find("/ ").filter(|at| *at > 0).or_else(|| {
            let end = self.rest.len().checked_sub(1)?;
            (end > 0 && self.rest.ends_with('/')).then_some(end)
        })?;
        let source = &self.rest[1..end];
        if !source.contains("(?<") || !source.contains('/') {
            return None;
        }
        self.rest = &self.rest[end + 1..];
        Some(source.to_string())
    }

    fn value(&mut self) -> Value {
        match self.rest.chars().next() {
            Some(quote @ ('"' | '\'')) => match self.enclosed(quote) {
                Some(text) => Value::Text(text),
                None => Value::None,
            },
            Some('/') => match self.pattern().or_else(|| self.enclosed('/')) {
                Some(source) => Value::Regex(source),
                None => Value::None,
            },
            Some('{') => self.braces(),
            Some('[') => self.enclosed(']').map_or(Value::None, Value::Text),
            _ => {
                let is_end = |c: char| c.is_whitespace() || self.is_list && c == ',';
                let end = self.rest.find(is_end).unwrap_or(self.rest.len());
                let (word, rest) = self.rest.split_at(end);
                self.rest = rest;
                Value::Text(word.to_string())
            }
        }
    }

    /// Reads up to the closing character. A backslash keeps that character in the text.
    fn enclosed(&mut self, close: char) -> Option<String> {
        let mut out = String::new();
        let mut chars = self.rest.char_indices().skip(1).peekable();
        while let Some((i, c)) = chars.next() {
            if c == close {
                self.rest = &self.rest[i + c.len_utf8()..];
                return Some(out);
            }
            if c == '\\' && chars.peek().is_some_and(|(_, next)| *next == close) {
                out.push(close);
                chars.next();
                continue;
            }
            out.push(c);
        }
        self.skip_word();
        None
    }

    fn braces(&mut self) -> Value {
        let mut quote = None;
        for (i, c) in self.rest.char_indices().skip(1) {
            match quote {
                Some(q) if c == q => quote = None,
                Some(_) => {}
                None if c == '"' || c == '\'' => quote = Some(c),
                None if c == '}' => {
                    let inner = self.rest[1..i].to_string();
                    self.rest = &self.rest[i + 1..];
                    return Value::Braces(inner);
                }
                None => {}
            }
        }
        self.skip_word();
        Value::None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ok(source: &str) -> Meta {
        let mut errors = Vec::new();
        let meta = parse(source, &mut errors);
        assert!(errors.is_empty(), "{errors:?}");
        meta
    }

    fn errors(source: &str) -> Vec<String> {
        let mut errors = Vec::new();
        parse(source, &mut errors);
        errors.iter().map(Diagnostic::text).collect()
    }

    #[test]
    fn reads_line_marks() {
        let meta = ok(r#"title="config.yml" {2,4-6} ins={8} del={3-1}"#);
        assert_eq!(meta.title.as_deref(), Some("config.yml"));
        let marks: Vec<_> = meta.marks.iter().map(|m| (m.kind, m.lines.clone())).collect();
        assert_eq!(
            marks,
            [
                (Kind::Mark, 2..=2),
                (Kind::Mark, 4..=6),
                (Kind::Ins, 8..=8),
                (Kind::Del, 1..=3)
            ]
        );
    }

    #[test]
    fn reads_labels_with_awkward_characters() {
        let meta = ok(r#"{"Step 1, then: go}":3-5, 'It''s':7}"#);
        assert_eq!(meta.marks[0].label.as_deref(), Some("Step 1, then: go}"));
        assert_eq!(meta.marks[0].lines, 3..=5);
        assert_eq!(meta.marks[1].lines, 7..=7);
    }

    #[test]
    fn reads_text_marks() {
        let meta = ok(r#""say \"hi\"" /a\/b(c)/ ins='x' highlight="Plugin""#);
        assert_eq!(meta.texts[0], (Kind::Mark, Pattern::Text("say \"hi\"".into())));
        assert_eq!(meta.texts[1], (Kind::Mark, Pattern::Regex("a/b(c)".into())));
        assert_eq!(meta.texts[2], (Kind::Ins, Pattern::Text("x".into())));
        assert_eq!(meta.texts[3], (Kind::Mark, Pattern::Text("Plugin".into())));
    }

    #[test]
    fn reads_the_spelling_of_other_tools() {
        assert_eq!(ok(r#"highlight={"1,4-6"}"#).marks.len(), 2);
        assert_eq!(ok("filename='app/page.tsx'").title.as_deref(), Some("app/page.tsx"));
        let meta = ok(r#"file="app/page.tsx" highlight="1,40-45" highlight={"4"} hideLineNumbers switcher"#);
        let lines: Vec<_> = meta.marks.iter().map(|m| m.lines.clone()).collect();
        assert_eq!(lines, [1..=1, 40..=45, 4..=4]);
        assert_eq!(meta.file.as_deref(), Some("app/page.tsx"));
        let meta = ok("highlight=1,3-5;add|7;delete|9;normal;");
        let kinds: Vec<Kind> = meta.marks.iter().map(|mark| mark.kind).collect();
        assert_eq!(kinds, [Kind::Ins, Kind::Ins, Kind::Del, Kind::Mark]);

        let meta = ok(r#"{ avoid, header: 'a, b.ts', highlight: [3, 5-6], linenums}"#);
        assert_eq!(
            (meta.title.as_deref(), meta.marks.len(), meta.numbers),
            (Some("a, b.ts"), 2, true)
        );
        assert!(ok("{hideCopy}").marks.is_empty());
        assert_eq!(ok(r#"{ .docker .annotate hl_lines="9 11" }"#).marks.len(), 2);
        assert!(ok("{expectedErrors: {'react-compiler': [9, 20]}}").marks.is_empty());
        let meta = ok(r#"{linenos=true,hl_lines=["1-2",7]} docs/a/b"#);
        let lines: Vec<_> = meta.marks.iter().map(|m| m.lines.clone()).collect();
        assert_eq!((lines, meta.numbers), (vec![1..=2, 7..=7], true));
        assert!(meta.texts.is_empty());
        let meta = ok(r#"/(?<!//.*)env.[A-Z]+/ "b""#);
        assert_eq!(
            meta.texts[0],
            (Kind::Mark, Pattern::Regex("(?<!//.*)env.[A-Z]+".into()))
        );
    }

    #[test]
    fn reads_flags_and_numbers() {
        let meta = ok("wrap startLine=10 collapse={5-20} focus={3} collapse-traces [server.ts] twoslash");
        assert!(meta.wrap == Some(true) && meta.numbers && meta.collapse_traces);
        assert_eq!(meta.start, Some(10));
        assert_eq!((meta.collapse[0].clone(), meta.focus[0].clone()), (5..=20, 3..=3));
        assert_eq!(meta.title.as_deref(), Some("server.ts"));
        assert!(!ok("showLineNumbers={false}").numbers);
    }

    #[test]
    fn explains_mistakes() {
        assert!(errors(r#"titel="x""#)[0].contains("Did you mean \"title\""));
        assert!(errors("{x}")[0].contains("not a line"));
        assert!(errors("{0}")[0].contains("not a line"));
        assert!(errors("startLine=x")[0].contains("startLine"));
        assert!(errors("live noInline copy \"open {2").is_empty());
    }
}
