//! Reads what a program prints for `--help`, in the layouts that clap, Cobra, argparse, Commander, yargs and GNU tools use.

use std::iter::Peekable;
use std::str::Lines;

use super::Words;
use super::text::{code, kebab, sentence};

const TAB: &str = "    ";
/// An option may stand this much further in than the one before it, because it has no short name.
const NO_SHORT_NAME: usize = 4;
const CODE_INDENT: usize = 4;
const LONGEST_DEFAULT: usize = 60;
/// Sections with names in front of their texts, where other sections only have options.
const NAMED: [&str; 7] = [
    "command",
    "argument",
    "positional",
    "parameter",
    "operand",
    "environment",
    "variable",
];
const PROSE: [&str; 4] = ["usage", "example", "learn more", "synopsis"];

#[derive(Debug, Default)]
pub struct Help {
    pub usage: Vec<String>,
    pub sections: Vec<Section>,
}

#[derive(Debug, Default)]
pub struct Section {
    pub title: String,
    pub entries: Vec<Entry>,
}

#[derive(Debug, Default, PartialEq)]
pub struct Entry {
    /// As it is printed, such as `-p, --port`.
    pub name: String,
    value: String,
    default: String,
    required: bool,
    /// Markdown.
    about: String,
    choices: Vec<String>,
    variable: String,
}

impl Section {
    pub fn is_called(&self, name: &str) -> bool {
        kebab(&self.title) == kebab(name)
    }
}

impl Entry {
    /// Whether this is one of its names, with or without dashes.
    pub fn is_called(&self, name: &str) -> bool {
        let wanted = name.trim_start_matches('-');
        let names = self.name.split([',', ' ']).map(|name| name.trim_start_matches('-'));
        names.into_iter().any(|name| !name.is_empty() && name == wanted)
    }

    /// The entry as an item of a `:::fields` list.
    pub fn item(&self, words: &Words) -> String {
        let mut out = format!("- {}", code(&self.name));
        if !self.value.is_empty() {
            out.push(' ');
            out.push_str(&escape(&self.value));
        }
        if self.required {
            out.push_str(", required");
        }
        if !self.default.is_empty() {
            out.push_str(&format!(", default {}", code(&self.default)));
        }
        let mut about = self.about.clone();
        let mut more = |note: String| about = format!("{} {note}", sentence(&about)).trim().to_string();
        if !self.choices.is_empty() {
            more(words.fill("One of {values}.", &[("values", &self.choices.join(", "))]));
        }
        if !self.variable.is_empty() {
            more(words.fill("Can also be set with {name}.", &[("name", &code(&self.variable))]));
        }
        let about = super::text::indent(&about, 2);
        format!("{out}: {}", about.trim_start()).trim_end().to_string()
    }
}

struct Line<'t> {
    indent: usize,
    text: &'t str,
}

/// An entry whose text is still being read.
struct Open {
    entry: Entry,
    indent: usize,
    /// Where the text starts, once there is some.
    column: Option<usize>,
    lines: Vec<(usize, String)>,
}

pub fn read(text: &str) -> Help {
    let text = without_colors(text).replace('\t', TAB);
    let mut help = Help::default();
    let mut lines = text.lines().peekable();
    let mut open: Option<Open> = None;
    let mut is_prose = false;
    while let Some(raw) = lines.next() {
        let line = line_of(raw);
        if line.text.is_empty() {
            if let Some(open) = &mut open {
                open.lines.push((0, String::new()));
            }
            continue;
        }
        if let Some(first) = usage_of(line.text) {
            close(&mut help, open.take());
            is_prose = false;
            read_usage(&mut help.usage, first, &mut lines);
            continue;
        }
        let limit = open.as_ref().map(|open| open.indent);
        if limit.is_none_or(|limit| line.indent < limit)
            && let Some(title) = title_of(&line, &mut lines)
        {
            close(&mut help, open.take());
            is_prose = has_word(title, &PROSE);
            help.sections.push(Section {
                title: calm(title),
                entries: Vec::new(),
            });
            continue;
        }
        if is_prose {
            continue;
        }
        let is_named = help
            .sections
            .last()
            .is_some_and(|section| has_word(&section.title, &NAMED));
        if let Some(entry) = entry_of(&line, open.as_ref(), is_named) {
            close(&mut help, open.replace(entry));
            continue;
        }
        match &mut open {
            Some(open) if line.indent > open.indent => {
                open.column.get_or_insert(line.indent);
                open.lines.push((line.indent, line.text.to_string()));
            }
            _ => close(&mut help, open.take()),
        }
    }
    close(&mut help, open);
    help.sections.retain(|section| !section.entries.is_empty());
    help
}

fn close(help: &mut Help, open: Option<Open>) {
    let Some(mut open) = open else { return };
    let text = paragraphs(&open.lines, open.column.unwrap_or_default());
    open.entry.about = take_notes(&text, &mut open.entry);
    if help.sections.is_empty() {
        help.sections.push(Section::default());
    }
    if let Some(section) = help.sections.last_mut() {
        section.entries.push(open.entry);
    }
}

fn line_of(raw: &str) -> Line<'_> {
    let text = raw.trim_start_matches(' ');
    Line {
        indent: raw.len() - text.len(),
        text: text.trim_end(),
    }
}

/// `CORE COMMANDS` as "Core commands".
fn calm(title: &str) -> String {
    if title.chars().any(char::is_lowercase) {
        return title.to_string();
    }
    let mut chars = title.chars();
    let first = chars.next().map(|c| c.to_uppercase().to_string()).unwrap_or_default();
    first + &chars.as_str().to_lowercase()
}

fn has_word(title: &str, words: &[&str]) -> bool {
    let title = title.to_lowercase();
    words.iter().any(|word| title.contains(word))
}

/// What stands behind `Usage:` on the same line, which may be nothing.
fn usage_of(text: &str) -> Option<&str> {
    let start = text.get(..5).filter(|start| start.eq_ignore_ascii_case("usage"))?;
    let rest = &text[start.len()..];
    match rest.strip_prefix(':') {
        Some(rest) => Some(rest.trim()),
        None => rest.is_empty().then_some(""),
    }
}

fn read_usage(usage: &mut Vec<String>, first: &str, lines: &mut Peekable<Lines>) {
    if !first.is_empty() {
        usage.push(first.to_string());
    }
    while let Some(line) = lines.peek().map(|raw| line_of(raw)) {
        if line.indent == 0 || line.text.is_empty() || line.text.starts_with('-') {
            return;
        }
        usage.push(line.text.trim_start_matches("or: ").to_string());
        lines.next();
    }
}

/// `Options:`, or `OPTIONS` at the start of a line.
fn title_of<'t>(line: &Line<'t>, lines: &mut Peekable<Lines>) -> Option<&'t str> {
    if line.text.starts_with('-') {
        return None;
    }
    if let Some(title) = line.text.strip_suffix(':') {
        let mut rest = lines.clone().map(line_of).skip_while(|next| next.text.is_empty());
        return rest.next().filter(|next| next.indent > line.indent).map(|_| title);
    }
    let is_capitals = line.text.chars().any(char::is_alphabetic) && !line.text.chars().any(char::is_lowercase);
    (line.indent == 0 && is_capitals).then_some(line.text)
}

fn entry_of(line: &Line, open: Option<&Open>, is_named: bool) -> Option<Open> {
    let is_inside = open.is_some_and(|open| match open.column {
        Some(column) => line.indent >= column,
        None => line.indent > open.indent + NO_SHORT_NAME,
    });
    if is_inside {
        return None;
    }
    let (entry, about) = if line.text.starts_with('-') {
        option(line.text)?
    } else if is_named && open.is_none_or(|open| line.indent <= open.indent) {
        named(line.text)?
    } else {
        return None;
    };
    let column = (!about.is_empty()).then(|| line.indent + line.text.len() - about.len());
    let mut lines = Vec::new();
    if let Some(column) = column {
        lines.push((column, about.to_string()));
    }
    Some(Open {
        entry,
        indent: line.indent,
        column,
        lines,
    })
}

/// `build, b    Compile the package`, or a name alone with its text on the next line.
fn named(text: &str) -> Option<(Entry, &str)> {
    let (name, about) = match text.split_once("  ") {
        Some((name, about)) => (name, about.trim_start()),
        None if !text.contains(' ') || text.starts_with(['<', '[']) => (text, ""),
        None => return None,
    };
    let name = name.trim_end_matches(':');
    if name.is_empty() || name.chars().all(|c| c == '.') {
        return None;
    }
    let entry = Entry {
        name: name.to_string(),
        ..Default::default()
    };
    Some((entry, about))
}

/// `-p, --port <n>  Port to use`. One space before the text is enough when the word cannot be a value.
fn option(text: &str) -> Option<(Entry, &str)> {
    let mut names: Vec<&str> = Vec::new();
    let mut value = String::new();
    let mut rest = text;
    loop {
        let word = word_of(rest);
        if word.is_empty() {
            break;
        }
        let bare = word.trim_end_matches(',');
        if bare.starts_with('-') {
            for name in bare.split('|') {
                let (name, own) = split_value(name);
                names.push(name);
                if !own.is_empty() {
                    value = own.to_string();
                }
            }
        } else if bare != value {
            if !is_value(bare, &rest[word.len()..], value.is_empty()) {
                break;
            }
            value = format!("{value} {bare}").trim().to_string();
        }
        rest = &rest[word.len()..];
        let gap = rest.len() - rest.trim_start().len();
        rest = rest.trim_start();
        if gap > 1 {
            break;
        }
    }
    if names.iter().all(|name| name.trim_matches('-').is_empty()) {
        return None;
    }
    let entry = Entry {
        name: names.join(", "),
        value,
        ..Default::default()
    };
    Some((entry, rest))
}

/// Up to a space that is not inside brackets.
fn word_of(text: &str) -> &str {
    let mut depth = 0_usize;
    for (i, c) in text.char_indices() {
        match c {
            '<' | '[' | '{' | '(' => depth += 1,
            '>' | ']' | '}' | ')' => depth = depth.saturating_sub(1),
            ' ' if depth == 0 => return &text[..i],
            _ => {}
        }
    }
    if depth > 0 {
        return text.split(' ').next().unwrap_or_default();
    }
    text
}

/// `--color[=WHEN]` and `--color=WHEN`, and the dots of an option that can be repeated.
fn split_value(name: &str) -> (&str, &str) {
    if let Some((name, value)) = name.split_once("[=") {
        return (name, value.trim_end_matches(']'));
    }
    if let Some((name, value)) = name.split_once('=') {
        return (name, value);
    }
    (name.trim_end_matches('.'), "")
}

fn is_value(word: &str, after: &str, is_first: bool) -> bool {
    if word.starts_with(['<', '[', '{']) || word == "..." {
        return true;
    }
    let is_capitals = word.chars().any(char::is_alphabetic) && !word.chars().any(char::is_lowercase);
    let is_one_case = is_capitals || !word.chars().any(char::is_uppercase);
    let ends_the_name = after.is_empty() || after.starts_with("  ");
    is_first
        && (is_capitals && word.len() > 1 || ends_the_name && is_one_case && word.chars().all(char::is_alphanumeric))
}

/// Joins the lines of a paragraph. Lines that stand further in are code, and lines with a dash are a list.
fn paragraphs(lines: &[(usize, String)], column: usize) -> String {
    let mut out: Vec<String> = Vec::new();
    for block in lines
        .split(|(_, text)| text.is_empty())
        .filter(|block| !block.is_empty())
    {
        if !out.is_empty() && block.iter().all(|(indent, _)| *indent >= column + CODE_INDENT) {
            let code: Vec<&str> = block.iter().map(|(_, text)| text.as_str()).collect();
            out.push(format!("```sh\n{}\n```", code.join("\n")));
            continue;
        }
        let mut text = String::new();
        for (_, line) in block {
            let item = line.strip_prefix("- ").or_else(|| line.strip_prefix("* "));
            if !text.is_empty() {
                text.push_str(if item.is_some() { "\n" } else { " " });
            }
            if item.is_some() {
                text.push_str("- ");
            }
            text.push_str(&escape(item.unwrap_or(line)));
        }
        out.push(text);
    }
    out.join("\n\n")
}

/// Moves notes such as `[default: 8080]` and `(required)` from the text to where they belong.
fn take_notes(text: &str, entry: &mut Entry) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find(['(', '[']) {
        let is_round = rest[at..].starts_with('(');
        let start = if is_round || !rest[..at].ends_with('\\') {
            at
        } else {
            at - 1
        };
        let inside = &rest[at + 1..];
        let Some(end) = inside.find(if is_round { ")" } else { "\\]" }) else {
            break;
        };
        let after = &inside[end + if is_round { 1 } else { 2 }..];
        let note = inside[..end].replace('\\', "");
        if !take_note(&note.replace('`', ""), entry) {
            out.push_str(&rest[..at + 1]);
            rest = inside;
            continue;
        }
        out.push_str(rest[..start].trim_end());
        rest = after;
    }
    out.push_str(rest);
    out.trim().to_string()
}

fn take_note(note: &str, entry: &mut Entry) -> bool {
    let lower = note.to_ascii_lowercase();
    let after = |start: &str| lower.starts_with(start).then(|| note[start.len()..].trim());
    if lower == "required" {
        entry.required = true;
        return true;
    }
    if let Some(value) = after("default:")
        .or_else(|| after("default="))
        .or_else(|| after("default "))
    {
        let is_prose = ["if ", "is ", "when ", "in ", "for "]
            .iter()
            .any(|word| value.starts_with(word));
        let value = value.trim_matches(['"', '\'']);
        if is_prose || value.is_empty() || value.contains(';') || value.len() > LONGEST_DEFAULT {
            return false;
        }
        entry.default = value.to_string();
        return true;
    }
    if let Some(values) = after("possible values:").or_else(|| after("choices:")) {
        entry.choices = values
            .split(',')
            .map(|value| code(value.trim().trim_matches('"')))
            .collect();
        return true;
    }
    if let Some(variable) = after("env:") {
        let name = variable.split('=').next().unwrap_or(variable);
        entry.variable = name.trim_start_matches('$').to_string();
        return true;
    }
    false
}

/// Plain text as Markdown. Options in it become code, which also keeps their dashes.
fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut in_code = false;
    let mut previous = ' ';
    let mut rest = text;
    while let Some(c) = rest.chars().next() {
        if !in_code && c == '-' && !previous.is_alphanumeric() && previous != '-' {
            let length = option_length(rest);
            if length > 0 {
                out.push_str(&code(&rest[..length]));
                rest = &rest[length..];
                previous = 'a';
                continue;
            }
        }
        in_code ^= c == '`' && (in_code || rest[1..].contains('`'));
        if !in_code && "\\*_<>[]$~|:#".contains(c) && !(c == ':' && !rest[1..].starts_with(':') && previous != ' ') {
            out.push('\\');
        }
        out.push(c);
        previous = c;
        rest = &rest[c.len_utf8()..];
    }
    out
}

fn option_length(text: &str) -> usize {
    let dashes = text.len() - text.trim_start_matches('-').len();
    let name = &text[dashes..];
    if dashes == 2 && !name.starts_with(|c: char| c.is_alphanumeric()) {
        return dashes;
    }
    if dashes > 2 || !name.starts_with(|c: char| c.is_ascii_alphabetic()) {
        return 0;
    }
    let length = name
        .find(|c: char| !c.is_ascii_alphanumeric() && c != '-')
        .unwrap_or(name.len());
    dashes + name[..length].trim_end_matches('-').len()
}

/// Programs that think they print to a terminal write escape codes for colours.
fn without_colors(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some((before, after)) = rest.split_once("\u{1b}[") {
        out.push_str(before);
        rest = after.trim_start_matches(|c: char| c.is_ascii_digit() || c == ';');
        rest = rest.strip_prefix(|c: char| c.is_ascii_alphabetic()).unwrap_or(rest);
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn items(text: &str) -> Vec<String> {
        let sections = read(text).sections;
        sections
            .iter()
            .flat_map(|s| s.entries.iter().map(|entry| entry.item(&Words::default())))
            .collect()
    }

    #[test]
    fn clap() {
        let help = read(
            "Compile a package\n\nUsage: cargo build [OPTIONS] <SPEC>\n\nArguments:\n  <SPEC>  What to build\n\nOptions:\n      --format <FMT>     Error format [possible values: human,\n                         json]\n  -v, --verbose...       Use verbose output\n  -p, --port <PORT>      Port [env: PORT=] [default: 8080]\n      --color[=<WHEN>]   Coloring\n",
        );
        assert_eq!(help.usage, ["cargo build [OPTIONS] <SPEC>"]);
        let titles: Vec<_> = help.sections.iter().map(|s| s.title.as_str()).collect();
        assert_eq!(titles, ["Arguments", "Options"]);
        assert_eq!(
            help.sections[0].entries[0].item(&Words::default()),
            "- `<SPEC>`: What to build"
        );
        let items: Vec<_> = help.sections[1]
            .entries
            .iter()
            .map(|entry| entry.item(&Words::default()))
            .collect();
        assert_eq!(
            items,
            [
                "- `--format` \\<FMT\\>: Error format. One of `human`, `json`.",
                "- `-v, --verbose`: Use verbose output",
                "- `-p, --port` \\<PORT\\>, default `8080`: Port. Can also be set with `PORT`.",
                "- `--color` \\<WHEN\\>: Coloring",
            ]
        );
    }

    #[test]
    fn long_clap_help_with_text_below() {
        let text = "OPTIONS:\n    -e PATTERN, --regexp=PATTERN\n        A pattern. Use -e for a dash.\n\n        For example:\n\n            rg -e -foo\n\n    -i\n        Ignore case.\n";
        assert_eq!(
            items(text),
            [
                "- `-e, --regexp` PATTERN: A pattern. Use `-e` for a dash.\n\n  For example:\n\n  ```sh\n  rg -e -foo\n  ```",
                "- `-i`: Ignore case.",
            ]
        );
    }

    #[test]
    fn cobra() {
        let text = "Work with lamps.\n\nUSAGE\n  lamp <command> [flags]\n\nCORE COMMANDS\n  create:        Add a lamp\n  list, ls:      List lamps\n\nFLAGS\n  -L, --limit int      Most lamps to show (default 30)\n  -o, --out string     File (default \"lamps.json\")\n      --web            Open it\n\nLEARN MORE\n  Use `lamp <command> --help` for more.\n";
        assert_eq!(
            items(text),
            [
                "- `create`: Add a lamp",
                "- `list, ls`: List lamps",
                "- `-L, --limit` int, default `30`: Most lamps to show",
                "- `-o, --out` string, default `lamps.json`: File",
                "- `--web`: Open it",
            ]
        );
    }

    #[test]
    fn argparse_and_gnu() {
        let text = "usage: server.py [-h] [-d DIR]\n                 [port]\n\npositional arguments:\n  port                  bind to this port (default: 8000)\n\noptions:\n  -d DIR, --directory DIR\n                        serve this directory\n\n Main operation mode:\n  -d, --diff, --compare      find differences\n  -g, --listed=FILE   handle a format\n";
        assert_eq!(read(text).usage, ["server.py [-h] [-d DIR]", "[port]"]);
        assert_eq!(
            items(text),
            [
                "- `port`, default `8000`: bind to this port",
                "- `-d, --directory` DIR: serve this directory",
                "- `-d, --diff, --compare`: find differences",
                "- `-g, --listed` FILE: handle a format",
            ]
        );
    }

    #[test]
    fn one_space_before_the_text() {
        assert_eq!(
            items(
                "Usage: curl <url>\n -u, --user <user:password> Server user and password\n -s, --silent               Silent mode\n"
            ),
            [
                "- `-u, --user` \\<user:password\\>: Server user and password",
                "- `-s, --silent`: Silent mode"
            ]
        );
    }

    #[test]
    fn text_cannot_become_markup() {
        assert_eq!(
            items(
                "  --a  Uses *x*, <b>, [y](z), $a$, ::name[x] and \u{1b}[1mbold\u{1b}[0m (default if none; see --b)\n"
            ),
            [
                "- `--a`: Uses \\*x\\*, \\<b\\>, \\[y\\](z), \\$a\\$, \\::name\\[x\\] and bold (default if none; see `--b`)"
            ]
        );
    }

    #[test]
    fn other_text_has_no_options() {
        assert!(
            read("Hello.\n\n- a list\n- of things\n\nEXAMPLES\n  -x\n")
                .sections
                .is_empty()
        );
    }
}
