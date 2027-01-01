use serde_json::{Map, Value};

use crate::diagnostic::{Diagnostic, Edit, closest, is_clear};

#[derive(Clone, Copy, PartialEq)]
enum Type {
    Text,
    Number,
    Flag,
    Any,
}

const FIELDS: &[(&str, Type)] = &[
    ("title", Type::Text),
    ("description", Type::Text),
    ("sidebarLabel", Type::Text),
    ("sidebar", Type::Flag),
    ("order", Type::Number),
    ("collapsed", Type::Flag),
    ("icon", Type::Text),
    ("badge", Type::Any),
    ("draft", Type::Flag),
    ("search", Type::Flag),
    ("llms", Type::Flag),
    ("sitemap", Type::Flag),
    ("aliases", Type::Any),
    ("link", Type::Text),
    ("mark", Type::Flag),
    ("autoTerms", Type::Flag),
    ("terms", Type::Any),
    ("layout", Type::Text),
    ("toc", Type::Any),
    ("keywords", Type::Any),
    ("searches", Type::Any),
    ("boost", Type::Number),
    ("redirectFrom", Type::Any),
    ("image", Type::Any),
    ("hero", Type::Any),
    ("features", Type::Any),
    ("aiDisclosure", Type::Text),
    ("canonical", Type::Text),
    ("head", Type::Any),
    ("noindex", Type::Flag),
    ("seoTitle", Type::Text),
    ("seoDescription", Type::Text),
    ("date", Type::Any),
    ("reviewed", Type::Any),
    ("feed", Type::Flag),
    ("changelog", Type::Flag),
    ("tags", Type::Any),
    ("authors", Type::Any),
    ("author", Type::Any),
    ("feedback", Type::Flag),
    ("comments", Type::Flag),
    ("unlisted", Type::Flag),
    ("postsPerPage", Type::Any),
];

/// Names that other tools have for the same field.
const OTHER_NAMES: [(&str, &str); 8] = [
    ("sidebar_label", "sidebarLabel"),
    ("linkTitle", "sidebarLabel"),
    ("nav_title", "sidebarLabel"),
    ("sidebar_position", "order"),
    ("nav_order", "order"),
    ("weight", "order"),
    ("redirect_from", "redirectFrom"),
    ("MetaDescription", "description"),
];

/// What Starlight writes below `sidebar`, with PancakeMD's own name for it.
const SIDEBAR: [(&str, &str); 3] = [("label", "sidebarLabel"), ("order", "order"), ("badge", "badge")];

const YAML: &str = "---";
const TOML: &str = "+++";

pub struct Split<'a> {
    pub data: Map<String, Value>,
    pub body: &'a str,
    /// Line of the file on which the body starts.
    pub first_line: u32,
    yaml: &'a str,
    problem: Option<Diagnostic>,
}

/// The text below the frontmatter.
pub fn body(source: &str) -> &str {
    let Some((mark, rest)) = opening(source) else {
        return source;
    };
    let Some(end) = find_closing(rest, mark) else {
        return source;
    };
    let after = &rest[end..];
    after.find('\n').map_or("", |i| &after[i + 1..])
}

/// The mark of the frontmatter, `---` for YAML and `+++` for TOML, and the text after its line.
fn opening(source: &str) -> Option<(&'static str, &str)> {
    let mark = [YAML, TOML].into_iter().find(|mark| source.starts_with(mark))?;
    let (first, rest) = source.split_once('\n')?;
    (first.trim_end() == mark).then_some((mark, rest))
}

pub fn split(source: &str) -> Split<'_> {
    let source = source.strip_prefix('\u{feff}').unwrap_or(source);
    let whole = |problem| Split {
        data: Map::new(),
        body: source,
        first_line: 1,
        yaml: "",
        problem,
    };
    let Some((mark, rest)) = opening(source) else {
        return whole(None);
    };
    let Some(end) = find_closing(rest, mark) else {
        let looks_like_yaml = rest.lines().next().is_some_and(|line| {
            line.split_once(": ")
                .is_some_and(|(key, _)| !key.is_empty() && !key.contains(' '))
        });
        let problem = Diagnostic::error("frontmatter/unclosed", "the frontmatter is never closed")
            .at(1)
            .hint("Add a line with --- after the last field.");
        return whole(looks_like_yaml.then_some(problem));
    };
    let yaml = &rest[..end];
    let after = &rest[end..];
    let body = after.find('\n').map_or("", |i| &after[i + 1..]);
    let breaks = source[..source.len() - body.len()].matches('\n').count();
    let mut split = Split {
        data: Map::new(),
        body,
        first_line: u32::try_from(breaks + 1).unwrap_or(1),
        yaml,
        problem: None,
    };
    if yaml.trim().is_empty() {
        return split;
    }
    if mark == TOML {
        match toml::from_str::<Map<String, Value>>(yaml) {
            Ok(mut data) => {
                data.values_mut().for_each(plain_date);
                split.data = with_usual_names(data);
            }
            Err(error) => {
                let problem = Diagnostic::error(
                    "frontmatter/invalid",
                    format!("invalid frontmatter: {}", error.message()),
                );
                let before = error.span().and_then(|span| yaml.get(..span.start)).unwrap_or_default();
                split.problem = Some(problem.at(u32::try_from(before.matches('\n').count() + 2).unwrap_or(2)));
            }
        }
        return split;
    }
    match serde_norway::from_str::<Value>(yaml) {
        Ok(Value::Object(data)) => split.data = with_usual_names(data),
        Ok(Value::Null) => {}
        Ok(_) => {
            let problem = Diagnostic::error("frontmatter/invalid", "the frontmatter is not a list of fields");
            split.problem = Some(problem.at(2).hint("Write one field per line, such as title: My page"));
        }
        Err(error) => {
            let line = error.location().map_or(2, |l| u32::try_from(l.line() + 1).unwrap_or(2));
            let mut problem =
                Diagnostic::error("frontmatter/invalid", format!("invalid frontmatter: {error}")).at(line);
            if let Ok(Value::Object(data)) = serde_norway::from_str::<Value>(&with_quotes(yaml)) {
                split.data = with_usual_names(data);
                let message = "this value needs quotes, because of the characters in it";
                problem = Diagnostic::warning("frontmatter/quotes", message).at(line);
                problem.fix = Some(quoting(yaml));
            }
            split.problem = Some(problem);
        }
    }
    split
}

/// Copies fields of other tools to PancakeMD's name for them. A field that is not what its name says there stays alone.
fn with_usual_names(mut data: Map<String, Value>) -> Map<String, Value> {
    if let Some(Value::Object(mut sidebar)) = data.get("sidebar").cloned() {
        data.insert(
            "sidebar".into(),
            (sidebar.get("hidden") != Some(&Value::Bool(true))).into(),
        );
        for (other, usual) in SIDEBAR {
            if let Some(value) = sidebar.remove(other) {
                data.entry(usual).or_insert(value);
            }
        }
    }
    if data.get("sidebar").and_then(Value::as_str) == Some("auto") {
        data.remove("sidebar");
    }
    for (other, usual) in OTHER_NAMES {
        let Some(value) = data.get(other) else {
            continue;
        };
        let fits = check_type(
            usual,
            value,
            FIELDS
                .iter()
                .find(|(name, _)| *name == usual)
                .map_or(Type::Any, |f| f.1),
        );
        if fits.is_none() && !data.contains_key(usual) {
            let value = value.clone();
            data.insert(usual.to_string(), value);
        }
    }
    data
}

/// Quotes the values that YAML can't read otherwise, such as `title: Git: the basics` and `title: @scope/name`.
fn with_quotes(yaml: &str) -> String {
    let quoted = |line: &str| {
        let item = line
            .trim_start()
            .strip_prefix("- ")
            .filter(|item| item.starts_with(['@', '`', '%']));
        if let Some(item) = item {
            let start = &line[..line.len() - item.len()];
            return Some(format!("{start}'{}'", item.trim_end().replace('\'', "''")));
        }
        let (key, value) = line.split_once(": ")?;
        let value = value.trim();
        let is_odd = value.contains(": ") || value.ends_with(':') || value.starts_with(['@', '`', '%', '*', '!']);
        let is_template = ["{%", "{{", "{@", "{#", "{:", "{/"]
            .iter()
            .any(|sign| value.starts_with(sign));
        let is_plain = is_template || !value.starts_with(['"', '\'', '[', '{', '|', '>']);
        ((is_odd || is_template) && is_plain).then(|| format!("{key}: '{}'", value.replace('\'', "''")))
    };
    let lines: Vec<String> = yaml
        .lines()
        .map(|line| quoted(line).unwrap_or_else(|| line.to_string()))
        .collect();
    lines.join("\n")
}

/// The lines that `with_quotes` changes.
fn quoting(yaml: &str) -> Box<[Edit]> {
    let quoted = with_quotes(yaml);
    let lines = yaml.lines().zip(quoted.lines()).zip(2..);
    lines
        .filter(|((before, after), _)| before != after)
        .map(|((before, after), line)| Edit {
            line: Some(line),
            find: before.trim_end().to_string(),
            replace: after.to_string(),
        })
        .collect()
}

impl Split<'_> {
    /// A field as text, also when YAML read it as a number or a boolean.
    pub fn text(&self, field: &str) -> Option<String> {
        match self.data.get(field)? {
            Value::String(text) => Some(text.trim().to_string()).filter(|t| !t.is_empty()),
            Value::Number(_) | Value::Bool(_) => {
                let line = self
                    .yaml
                    .lines()
                    .find_map(|l| l.strip_prefix(field)?.strip_prefix(':'))?;
                Some(line.split(" #").next()?.trim().to_string())
            }
            _ => None,
        }
    }

    fn line_of(&self, field: &str) -> u32 {
        let index = self.yaml.lines().position(|l| {
            l.trim_start_matches(['"', '\''])
                .strip_prefix(field)
                .is_some_and(|rest| rest.starts_with([':', '"', '\'', ' ']))
        });
        index.map_or(2, |i| u32::try_from(i + 2).unwrap_or(2))
    }

    /// Checks field names and types. Unknown names are only a problem when they resemble a known one,
    /// unless the site declares its own fields.
    pub fn check(&self, declared: Option<&[String]>) -> Vec<Diagnostic> {
        let mut out: Vec<Diagnostic> = self.problem.iter().cloned().collect();
        for (key, value) in &self.data {
            if declared.is_some_and(|fields| fields.contains(key)) {
                continue;
            }
            let line = self.line_of(key);
            if let Some((_, kind)) = FIELDS.iter().find(|(name, _)| name == key) {
                out.extend(check_type(key, value, *kind).map(|d| d.at(line)));
                continue;
            }
            let own = declared.unwrap_or_default().iter().map(String::as_str);
            if OTHER_NAMES.iter().any(|(name, _)| name == key) {
                continue;
            }
            let names = || FIELDS.iter().map(|(name, _)| *name).chain(own.clone());
            let suggestion = closest(key, names());
            if suggestion.is_none() && declared.is_none() {
                continue;
            }
            let problem = Diagnostic::warning("frontmatter/unknown", format!("unknown field `{key}`"));
            let clear = suggestion.filter(|meant| !self.data.contains_key(*meant) && is_clear(key, meant, names()));
            let problem = match clear {
                Some(meant) => problem.fix(key, meant),
                None => problem,
            };
            out.push(problem.at(line).did_you_mean(suggestion.map(|s| format!("`{s}`"))));
        }
        out
    }
}

fn check_type(key: &str, value: &Value, kind: Type) -> Option<Diagnostic> {
    let (fits, wanted) = match kind {
        Type::Any => return None,
        Type::Text => (!value.is_array() && !value.is_object(), "text"),
        Type::Number => (value.is_number(), "a number"),
        Type::Flag => (value.is_boolean(), "true or false"),
    };
    if fits || value.is_null() {
        return None;
    }
    let message = format!("`{key}` should be {wanted}, not {value}");
    Some(Diagnostic::warning("frontmatter/type", message))
}

/// A date in TOML is not text, and arrives as an object with one field.
fn plain_date(value: &mut Value) {
    let Value::Object(fields) = value else { return };
    if let Some(date) = fields.get("$__toml_private_datetime") {
        *value = date.clone();
    }
}

fn find_closing(rest: &str, mark: &str) -> Option<usize> {
    if rest.starts_with(mark) {
        return Some(0);
    }
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end() == mark {
            return Some(offset);
        }
        offset += line.len();
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_toml() {
        let split = split("+++\ntitle = \"A\"\ndate = 2024-05-01\ndraft = false\n+++\nText");
        assert_eq!(split.text("title").as_deref(), Some("A"));
        assert_eq!(split.data["date"], "2024-05-01");
        assert_eq!((split.body, split.first_line), ("Text", 6));
        assert_eq!(body("+++\na = 1\n+++\nText"), "Text");
    }

    #[test]
    fn reads_fields_and_values_of_other_tools() {
        let split = split("---\ntitle: Git: it's basic\nnav_order: 3\nlinkTitle: Git\nweight: 9\n---\n");
        assert_eq!(split.text("title").as_deref(), Some("Git: it's basic"));
        assert_eq!(
            (&split.data["order"], &split.data["sidebarLabel"]),
            (&3.into(), &"Git".into())
        );
        assert_eq!(split.check(None)[0].code, "frontmatter/quotes");
    }

    #[test]
    fn reads_the_sidebar_of_starlight() {
        let source = "---\ntitle: A\nsidebar:\n  label: B\n  order: 2\n  hidden: true\n---\n";
        let split = split(source);
        assert_eq!(split.data["sidebarLabel"], "B");
        assert_eq!(
            (&split.data["order"], &split.data["sidebar"]),
            (&2.into(), &false.into())
        );
        assert!(split.check(None).is_empty());
    }

    #[test]
    fn reads_values_with_template_tags() {
        let split = split("---\nMetaDescription: {% data x.y %} is fast\n---\n");
        assert_eq!(split.text("MetaDescription").as_deref(), Some("{% data x.y %} is fast"));
        assert_eq!(split.data["description"], "{% data x.y %} is fast");
    }

    #[test]
    fn splits_yaml() {
        let s = split("---\ntitle: Hi\n---\nbody\n");
        assert_eq!(s.data["title"], "Hi");
        assert_eq!(s.body, "body\n");
    }

    #[test]
    fn no_frontmatter() {
        let s = split("# hi\n");
        assert!(s.data.is_empty());
        assert_eq!(s.body, "# hi\n");
    }

    fn problems(source: &str, declared: Option<&[String]>) -> Vec<(Option<u32>, String)> {
        split(source)
            .check(declared)
            .iter()
            .map(|d| (d.line, d.text()))
            .collect()
    }

    #[test]
    fn body_line_counts_the_frontmatter() {
        assert_eq!(split("---\ntitle: Hi\n---\nbody\n").first_line, 4);
        assert_eq!(split("body\n").first_line, 1);
        assert_eq!(split("---\r\ntitle: Hi\r\n---\r\nbody\r\n").body, "body\r\n");
    }

    #[test]
    fn numbers_keep_their_spelling_as_text() {
        assert_eq!(split("---\ntitle: 1.20\n---\n").text("title").as_deref(), Some("1.20"));
        assert_eq!(split("---\ntitle: \"\"\n---\n").text("title"), None);
    }

    #[test]
    fn explains_mistakes() {
        assert_eq!(
            problems("---\ndescription: x\ntitel: Hi\n---\n", None),
            [(Some(3), "unknown field `titel`. Did you mean `title`?".into())]
        );
        assert_eq!(
            problems("---\norder: first\n---\n", None),
            [(Some(2), "`order` should be a number, not \"first\"".into())]
        );
        assert!(problems("---\nauthor: Me\n---\n", None).is_empty());
        assert_eq!(
            problems("---\nauthor: Me\nx: 1\n---\n", Some(&["author".into()])).len(),
            1
        );
        let colon = problems("---\ntitle: A: B\n---\n", None);
        assert_eq!(colon[0].0, Some(2));
        assert!(colon[0].1.contains("needs quotes"), "{colon:?}");
        assert_eq!(problems("---\ntitle: Hi\n\nText\n", None)[0].0, Some(1));
        assert!(problems("---\n\nA rule above.\n", None).is_empty());
    }
}
