//! Blocks of GitBook that do not stand on lines of their own, or that are one line of HTML, such as cards.

use super::callout::{balanced, fenced};
use crate::directive::{closes_fence, opens_fence};

/// Blocks with an end, whose text can start behind the tag on the same line.
const BLOCKS: [&str; 7] = ["tab", "hint", "step", "column", "content-ref", "file", "update"];
const CARDS: &str = "<table data-view=\"cards\"";
const BUTTON: &str = "class=\"button";

pub(super) fn is_used(body: &str) -> bool {
    body.contains("{% end") || body.contains("{% include \"") || body.contains(CARDS) || body.contains(BUTTON)
}

pub(super) fn plain(body: &str) -> String {
    let mut lines = String::with_capacity(body.len() + 256);
    let mut fence = None;
    for line in body.split_inclusive('\n') {
        if code_fence(line, &mut fence) {
            lines.push_str(line);
        } else {
            split(line, &mut lines);
        }
    }
    let mut out = String::with_capacity(lines.len() + 256);
    let mut file: Option<&str> = None;
    let mut fence = None;
    for line in lines.split_inclusive('\n') {
        if code_fence(line, &mut fence) {
            out.push_str(line);
            continue;
        }
        let space = &line[..line.len() - line.trim_start().len()];
        let words = line.trim();
        if let Some(address) = file {
            if words.starts_with("{% endfile") {
                file = None;
                out.push_str(&link(address, ""));
            } else if !words.is_empty() {
                file = None;
                out.push_str(&link(address, words));
            }
            continue;
        }
        if words.starts_with(CARDS) {
            cards(words, space, &mut out);
            continue;
        }
        match tag(words) {
            Some(("include", tag)) => match tag.split('"').nth(1).filter(|path| path.ends_with(".md")) {
                Some(path) => out.push_str(&format!("{space}::include{{file=\"{path}\"}}\n")),
                None => out.push_str(line),
            },
            Some(("file", tag)) => file = attribute(tag, "src"),
            Some(("update", tag)) => {
                let date = attribute(tag, "date").unwrap_or_default();
                out.push_str(&format!("{space}**{date}**\n\n"));
            }
            Some(("endfile" | "updates" | "endupdates" | "endupdate", _)) => out.push('\n'),
            Some(("openapi-operation" | "endopenapi-operation" | "openapi" | "endopenapi", _)) => out.push('\n'),
            _ => out.push_str(&with_buttons(line)),
        }
    }
    if let Some(address) = file {
        out.push_str(&link(address, ""));
    }
    out
}

fn link(address: &str, label: &str) -> String {
    let name = address.rsplit('/').next().unwrap_or(address);
    let label = if label.is_empty() { name } else { label };
    format!("[{}](<{address}>)\n", balanced(label))
}

/// Whether a line is code, or the start or end of it.
fn code_fence(line: &str, fence: &mut Option<(u8, usize)>) -> bool {
    let words = line.trim();
    if let Some((mark, len)) = *fence {
        fence.take_if(|_| closes_fence(words, mark, len));
        return true;
    }
    *fence = opens_fence(words);
    fence.is_some()
}

/// Puts the tags of blocks on lines of their own.
fn split(line: &str, out: &mut String) {
    let words = line.trim();
    let opens = tag_at(words).is_some_and(|(name, _)| words.starts_with("{% ") && BLOCKS.contains(&name));
    let head = words.find("%}").filter(|_| opens).map_or(0, |at| at + 2);
    let (head, rest) = words.split_at(head);
    let close = rest.find("{% end").filter(|_| rest.ends_with("%}"));
    if rest.is_empty() || words.starts_with("{% end") || (!opens && close.is_none()) {
        out.push_str(line);
        return;
    }
    let space = &line[..line.len() - line.trim_start().len()];
    let (text, close) = rest.split_at(close.unwrap_or(rest.len()));
    for part in [head, text.trim(), close.trim()] {
        if !part.is_empty() {
            out.push_str(&format!("{space}{part}\n"));
        }
    }
}

/// The first tag in a text, by its name.
fn tag_at(text: &str) -> Option<(&str, &str)> {
    let start = text.find("{% ")?;
    let inner = &text[start + 3..];
    let inner = &inner[..inner.find("%}")?];
    Some((inner.split_whitespace().next()?, inner))
}

/// The tag that a line is.
fn tag(line: &str) -> Option<(&str, &str)> {
    (line.starts_with("{% ") && line.ends_with("%}"))
        .then(|| tag_at(line))
        .flatten()
}

pub(super) fn attribute<'t>(text: &'t str, name: &str) -> Option<&'t str> {
    let mark = format!("{name}=\"");
    let at = text
        .match_indices(&mark)
        .find(|(at, _)| text[..*at].ends_with(char::is_whitespace))?
        .0;
    text[at + mark.len()..].split('"').next()
}

/// The parts of a text between `<name …>` and `</name>`, with the attributes.
fn elements<'t>(text: &'t str, name: &str) -> Vec<(&'t str, &'t str)> {
    let (open, close) = (format!("<{name}"), format!("</{name}>"));
    let mut found = Vec::new();
    let mut rest = text;
    while let Some(at) = rest.find(&open) {
        let after = &rest[at + open.len()..];
        let Some(head) = after.find('>') else { break };
        let is_other = after.starts_with(char::is_alphabetic);
        let end = after.find(&close).unwrap_or(after.len());
        if !is_other && end > head {
            found.push((&after[..head], &after[head + 1..end]));
        }
        rest = &after[if is_other { head } else { end }..];
    }
    found
}

/// A table that GitBook shows as cards: each row is one, and the heads of hidden columns say what is in there.
fn cards(table: &str, space: &str, out: &mut String) {
    let heads: Vec<&str> = elements(table, "th").into_iter().map(|(head, _)| head).collect();
    let column = |mark: &str| heads.iter().position(|head| head.contains(mark));
    let (target, cover) = (column("data-card-target"), column("data-card-cover"));
    let rows = table.split_once("<tbody>").map_or("", |(_, rows)| rows);
    let mut inner = String::new();
    for (_, row) in elements(rows, "tr") {
        let cells: Vec<&str> = elements(row, "td").into_iter().map(|(_, cell)| cell).collect();
        let address = |column: Option<usize>| {
            column
                .and_then(|i| cells.get(i))
                .and_then(|cell| attribute(cell, "href"))
        };
        let mut words = cells
            .iter()
            .enumerate()
            .filter(|(i, _)| heads.get(*i).is_none_or(|head| !head.contains("data-hidden")))
            .map(|(_, cell)| markdown(cell))
            .filter(|cell| !cell.is_empty());
        let title = words.next().unwrap_or_default();
        let marks = [("href", address(target)), ("image", address(cover))]
            .into_iter()
            .filter_map(|(name, value)| value.map(|value| format!("{name}=\"{value}\"")))
            .collect::<Vec<_>>()
            .join(" ");
        let marks = if marks.is_empty() {
            marks
        } else {
            format!("{{{marks}}}")
        };
        let text = words.map(|text| format!("{text}\n")).collect::<Vec<_>>().join("\n");
        fenced(
            &format!("card[{}]{marks}", balanced(title.trim_matches('*'))),
            &text,
            "",
            &mut inner,
        );
    }
    out.push('\n');
    fenced("cards", &inner, space, out);
}

/// The few elements that GitBook writes in a cell.
fn markdown(cell: &str) -> String {
    let mut out = String::new();
    let mut rest = cell;
    let mut address = None;
    while let Some(at) = rest.find('<') {
        out.push_str(&rest[..at]);
        let Some(end) = rest[at..].find('>').map(|end| at + end) else {
            break;
        };
        let element = &rest[at + 1..end];
        match element.split_whitespace().next().unwrap_or_default() {
            "strong" | "/strong" => out.push_str("**"),
            "em" | "/em" => out.push('*'),
            "code" | "/code" => out.push('`'),
            "br" | "br/" | "/p" => out.push(' '),
            "a" => {
                address = attribute(element, "href");
                out.push('[');
            }
            "/a" => out.push_str(&format!("]({})", address.take().unwrap_or_default())),
            _ => {}
        }
        rest = &rest[end + 1..];
    }
    out.push_str(rest);
    out.trim().to_string()
}

/// `<a href="…" class="button primary">Text</a>` as a button of PancakeMD.
fn with_buttons(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(at) = rest.find("<a ") {
        out.push_str(&rest[..at]);
        let element = &rest[at..];
        let found = element.find("</a>").and_then(|end| {
            let head = element.find('>').filter(|head| *head < end)?;
            let class = attribute(&element[..head], "class").filter(|class| class.starts_with("button"))?;
            let quiet = if class.contains("secondary") { " quiet" } else { "" };
            let address = attribute(&element[..head], "href")?;
            let label = balanced(&markdown(&element[head + 1..end]));
            Some((format!(":button[{label}]{{href=\"{address}\"{quiet}}}"), end + 4))
        });
        let (shown, len) = found.unwrap_or_else(|| (element[..3].to_string(), 3));
        out.push_str(&shown);
        rest = &element[len..];
    }
    out.push_str(rest);
    out
}
