//! Helpers to write text from an API description as Markdown.

use std::collections::HashSet;

use serde_json::Value;

pub const TAGS: [&str; 44] = [
    "a",
    "abbr",
    "b",
    "blockquote",
    "br",
    "code",
    "dd",
    "del",
    "details",
    "div",
    "dl",
    "dt",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "i",
    "img",
    "ins",
    "kbd",
    "li",
    "ol",
    "p",
    "pre",
    "s",
    "small",
    "span",
    "strong",
    "sub",
    "summary",
    "sup",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
    "mark",
];

/// A description as Markdown that cannot break the page around it. Its headings start at `depth`.
pub fn description(value: Option<&Value>, depth: usize) -> String {
    let Some(text) = value.and_then(Value::as_str) else {
        return String::new();
    };
    let text = text.replace("\r\n", "\n");
    let shift = text
        .lines()
        .filter_map(heading_depth)
        .min()
        .map_or(0, |least| depth.saturating_sub(least));
    let mut out = String::with_capacity(text.len());
    let mut fence: Option<(char, usize)> = None;
    for line in text.trim().lines() {
        let trimmed = line.trim_start();
        let mark = trimmed.chars().next().filter(|c| matches!(c, '`' | '~'));
        let count = mark.map_or(0, |mark| trimmed.chars().take_while(|c| *c == mark).count());
        let is_fence = line.len() - trimmed.len() < 4 && !(mark == Some('`') && trimmed[count..].contains('`'));
        if let Some((open, length)) = fence {
            if mark == Some(open) && count >= length && trimmed[count..].trim().is_empty() {
                fence = None;
            }
            out.push_str(line);
        } else if let (Some(mark), 3.., true) = (mark, count, is_fence) {
            fence = Some((mark, count));
            out.push_str(line);
        } else {
            if let Some(depth) = heading_depth(line) {
                out.push_str(&"#".repeat(shift.min(6 - depth)));
            }
            let (indent, line) = line.split_at(line.len() - trimmed.len());
            out.push_str(indent);
            if trimmed.starts_with("::") {
                out.push('\\');
            }
            escape_tags(line, &mut out);
        }
        out.push('\n');
    }
    if let Some((mark, length)) = fence {
        out.push_str(&mark.to_string().repeat(length));
    }
    out.trim_end().to_string()
}

fn heading_depth(line: &str) -> Option<usize> {
    let depth = line.bytes().take_while(|b| *b == b'#').count();
    ((1..=6).contains(&depth) && line[depth..].starts_with(' ')).then_some(depth)
}

/// Text such as `List<Pet>` is not HTML, and a browser would swallow it.
fn escape_tags(line: &str, out: &mut String) {
    let mut code = false;
    for (i, c) in line.char_indices() {
        code ^= c == '`';
        if c != '<' || code {
            out.push(c);
            continue;
        }
        let rest = line[i + 1..].trim_start_matches('/');
        let name = rest
            .split(|c: char| !c.is_ascii_alphanumeric())
            .next()
            .unwrap_or_default();
        let is_link = rest.starts_with("http") || rest.starts_with("mailto:") || rest.starts_with("!--");
        out.push_str(if is_link || TAGS.contains(&name) { "<" } else { "&lt;" });
    }
}

/// Inline code, also when the text itself has backticks or line breaks.
pub fn code(text: &str) -> String {
    let text = text.replace('\n', "\\n");
    if !text.contains('`') {
        return format!("`{text}`");
    }
    format!("`` {text} ``")
}

pub fn value_code(value: &Value) -> String {
    match value {
        Value::String(text) if text.is_empty() => code("\"\""),
        Value::String(text) => code(text),
        other => code(&other.to_string()),
    }
}

/// Text for the label of a directive, which stands between brackets on one line.
pub fn label(text: &str) -> String {
    plain_line(text).replace('[', "\\[").replace(']', "\\]")
}

pub fn plain_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The first text of a description that is not a heading, for search engines.
pub fn first_paragraph(value: Option<&Value>) -> Option<String> {
    let text = value?.as_str()?.replace("\r\n", "\n");
    let mut blocks = text.split("\n\n").map(plain_line);
    blocks.find(|block| block.starts_with(|c: char| c.is_alphanumeric() || matches!(c, '`' | '*' | '[' | '"')))
}

pub fn indent(text: &str, spaces: usize) -> String {
    let margin = " ".repeat(spaces);
    let lines = text.lines().map(|line| {
        if line.trim().is_empty() {
            String::new()
        } else {
            format!("{margin}{line}")
        }
    });
    lines.collect::<Vec<_>>().join("\n")
}

pub fn sentence(text: &str) -> String {
    if text.is_empty() || text.ends_with(['.', '!', '?', ':', '…', '`', '>', ')']) && !text.ends_with("`") {
        return text.to_string();
    }
    format!("{text}.")
}

/// A name for a file or an anchor: `listPets` and `List pets` both become `list-pets`.
pub fn kebab(text: &str) -> String {
    let mut out = String::new();
    let mut previous = ' ';
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if !c.is_alphanumeric() {
            if !out.is_empty() && !out.ends_with('-') {
                out.push('-');
            }
            previous = c;
            continue;
        }
        let starts_word = c.is_uppercase()
            && (previous.is_lowercase()
                || previous.is_numeric()
                || previous.is_uppercase() && chars.peek().is_some_and(|next| next.is_lowercase()));
        if starts_word && !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
        out.extend(c.to_lowercase());
        previous = c;
    }
    out.truncate(out.trim_end_matches('-').len());
    out
}

/// `listPets` becomes "List pets".
pub fn title_of(name: &str) -> String {
    let words = kebab(name).replace('-', " ");
    let mut chars = words.chars();
    chars
        .next()
        .map_or_else(String::new, |first| first.to_uppercase().chain(chars).collect())
}

/// Hands out names that are unique within one folder.
#[derive(Default)]
pub struct Names(HashSet<String>);

impl Names {
    pub fn unique(&mut self, wanted: &str, fallback: &str) -> String {
        let base = if wanted.is_empty() || wanted == "index" {
            fallback
        } else {
            wanted
        };
        let mut name = base.to_string();
        let mut n = 2;
        while !self.0.insert(name.clone()) {
            name = format!("{base}-{n}");
            n += 1;
        }
        name
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names() {
        assert_eq!(kebab("listPets"), "list-pets");
        assert_eq!(kebab("getHTTPStatus"), "get-http-status");
        assert_eq!(kebab("/pets/{petId}"), "pets-pet-id");
        assert_eq!(kebab("Store & orders"), "store-orders");
        assert_eq!(title_of("find_petsByTag"), "Find pets by tag");
        let mut names = Names::default();
        assert_eq!(names.unique("a", "x"), "a");
        assert_eq!(names.unique("a", "x"), "a-2");
        assert_eq!(names.unique("", "x"), "x");
    }

    #[test]
    fn descriptions_stay_inside_their_place() {
        let text = Value::String("# Title\nA List<Pet> and `List<Pet>`, <b>bold</b>.\n\n```\nopen <x>".into());
        assert_eq!(
            description(Some(&text), 3),
            "### Title\nA List&lt;Pet> and `List<Pet>`, <b>bold</b>.\n\n```\nopen <x>\n```"
        );
        assert_eq!(description(None, 3), "");
    }

    #[test]
    fn sentences_end() {
        assert_eq!(sentence("A name"), "A name.");
        assert_eq!(sentence("Really?"), "Really?");
        assert_eq!(sentence("Use `x`"), "Use `x`.");
        assert_eq!(sentence(""), "");
    }
}
