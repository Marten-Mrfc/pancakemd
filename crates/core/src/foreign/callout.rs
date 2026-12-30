//! `> [!kind] Title` with every kind that Obsidian and others have, a title and a fold.

use super::{Writer, split_line};

/// The kind of aside, and a title when the aside has another one.
pub(super) fn kind_of(written: &str) -> (&'static str, Option<&'static str>) {
    match written {
        "note" => ("note", None),
        "info" => ("info", None),
        "tip" => ("tip", None),
        "important" => ("important", None),
        "warning" => ("warning", None),
        "caution" => ("caution", None),
        "danger" => ("danger", None),
        "success" => ("success", None),
        "example" => ("example", None),
        "bug" => ("bug", None),
        "deprecated" => ("deprecated", None),
        "experimental" => ("experimental", None),
        "performance" => ("performance", None),
        "tldr" => ("info", Some("TL;DR")),
        "faq" => ("info", Some("FAQ")),
        "todo" => ("info", Some("To do")),
        "abstract" => ("info", Some("Abstract")),
        "summary" => ("info", Some("Summary")),
        "question" => ("info", Some("Question")),
        "help" => ("info", Some("Help")),
        "hint" => ("tip", Some("Hint")),
        "check" => ("success", Some("Check")),
        "done" => ("success", Some("Done")),
        "attention" => ("warning", Some("Attention")),
        "failure" => ("danger", Some("Failure")),
        "fail" => ("danger", Some("Fail")),
        "missing" => ("danger", Some("Missing")),
        "error" => ("danger", Some("Error")),
        _ => ("note", Some("")),
    }
}

/// The ones that GitHub has, which the parser knows as long as they have no title.
const GITHUB: [&str; 5] = ["note", "tip", "important", "warning", "caution"];

struct Head<'h> {
    kind: String,
    fold: Option<char>,
    title: &'h str,
}

/// `#### Title {: .warning}` in a quote, as ExDoc writes it.
fn titled(quoted: &str) -> Option<Head<'_>> {
    let text = quoted.trim_start();
    let level = text.bytes().take_while(|byte| *byte == b'#').count();
    let (title, class) = text[level..].trim_end().strip_suffix('}')?.rsplit_once("{:")?;
    let kind = class.trim().strip_prefix('.')?.split([' ', '.']).next()?;
    let is_known = kind == "neutral" || kind_of(kind).1 != Some("");
    ((1..=6).contains(&level) && is_known).then(|| Head {
        kind: if kind == "neutral" { "note" } else { kind }.to_string(),
        fold: None,
        title: title.trim(),
    })
}

fn head(quoted: &str) -> Option<Head<'_>> {
    let (kind, rest) = quoted.trim_start().strip_prefix("[!")?.split_once(']')?;
    let kind = kind.split('|').next().unwrap_or(kind).trim();
    if kind.is_empty()
        || !kind
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | ' '))
    {
        return None;
    }
    let fold = rest.chars().next().filter(|c| matches!(c, '+' | '-'));
    let title = rest[fold.map_or(0, char::len_utf8)..].trim();
    Some(Head {
        kind: kind.to_lowercase(),
        fold,
        title,
    })
}

/// The text of a line in a quote.
fn unquote(line: &str) -> Option<&str> {
    let inner = line.trim_start().strip_prefix('>')?;
    Some(inner.strip_prefix(' ').unwrap_or(inner))
}

impl Writer<'_> {
    /// Writes the callout that the text starts with as an aside. Returns how much of the text it was.
    pub(super) fn callout(&self, text: &str, indent: usize, out: &mut String) -> Option<usize> {
        let (first, mut rest) = split_line(text);
        let quoted = unquote(first)?;
        let head = head(quoted).or_else(|| titled(quoted).filter(|_| self.has_attributes))?;
        let mut body = String::new();
        while let Some(line) = unquote(split_line(rest).0) {
            body.push_str(line);
            rest = split_line(rest).1;
        }
        if head.fold.is_none() && head.title.is_empty() && GITHUB.contains(&head.kind.as_str()) && !body.contains("[!")
        {
            return None;
        }
        let space = &first[..indent];
        let mut inner = String::with_capacity(body.len());
        self.blocks(&body, &mut inner);
        let (kind, own_title) = kind_of(&head.kind);
        let mut title = String::new();
        self.line(head.title, &mut title);
        if matches!(head.kind.as_str(), "quote" | "cite") {
            out.push_str(space);
            out.push('>');
            if !title.is_empty() {
                out.push_str(&format!(" **{title}**  "));
            }
            out.push('\n');
            for line in inner.split_inclusive('\n') {
                out.push_str(&format!("{space}> {line}"));
            }
            return Some(text.len() - rest.len());
        }
        if title.is_empty()
            && let Some(own) = own_title
        {
            title = if own.is_empty() {
                capitalized(&head.kind)
            } else {
                own.into()
            };
        }
        let mut opening = kind.to_string();
        if !title.is_empty() {
            opening.push_str(&format!("[{}]", balanced(&title)));
        }
        opening.push_str(match head.fold {
            Some('-') => "{collapsible}",
            Some(_) => "{open}",
            None => "",
        });
        fenced(&opening, &inner, space, out);
        // The end of the aside takes the place of the empty line below it, so that later lines keep their number.
        let (next, after) = split_line(rest);
        if !next.is_empty() && next.trim().is_empty() {
            rest = after;
        }
        Some(text.len() - rest.len())
    }
}

/// Writes a directive with more colons than any inside it.
pub(super) fn fenced(opening: &str, inner: &str, space: &str, out: &mut String) {
    let runs = inner
        .lines()
        .map(|line| line.trim_start().bytes().take_while(|b| *b == b':').count());
    let fence = ":".repeat(runs.max().unwrap_or(0).max(2) + 1);
    out.push_str(&format!("{space}{fence}{opening}\n"));
    for line in inner.split_inclusive('\n') {
        if line.trim().is_empty() {
            out.push('\n');
        } else {
            out.push_str(space);
            out.push_str(line);
        }
    }
    if !out.ends_with('\n') {
        out.push('\n');
    }
    out.push_str(&format!("{space}{fence}\n"));
}

pub(super) fn capitalized(kind: &str) -> String {
    let words = kind.replace(['-', '_'], " ");
    let mut chars = words.chars();
    chars
        .next()
        .map_or_else(String::new, |first| first.to_uppercase().chain(chars).collect())
}

/// A label ends at its closing bracket, so a loose one gets a backslash.
pub(super) fn balanced(title: &str) -> String {
    let mut depth = 0i32;
    for c in title.chars() {
        depth += match c {
            '[' => 1,
            ']' => -1,
            _ => 0,
        };
        if depth < 0 {
            break;
        }
    }
    match depth {
        0 => title.to_string(),
        _ => title.replace('[', "\\[").replace(']', "\\]"),
    }
}
