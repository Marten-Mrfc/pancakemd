//! Exports of Notion. Every name ends in 32 digits of the page's id, a database is a CSV file beside the folder with its
//! pages, and callouts are `<aside>` elements.

use std::fmt::Write;
use std::path::Path;

use crate::route;

const ID_LENGTH: usize = 32;
/// How much of an id an address keeps, because pages in one folder often have the same name.
const KEPT: usize = 4;

/// Splits `Holidays 2a1b…` into its name and id.
fn split_id(name: &str) -> Option<(&str, &str)> {
    let at = name.len().checked_sub(ID_LENGTH + 1).filter(|at| *at > 0)?;
    let (clean, id) = name.split_at_checked(at)?;
    let id = id.strip_prefix(' ')?;
    id.bytes()
        .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
        .then_some((clean, id))
}

/// The name for readers.
pub fn clean_name(name: &str) -> &str {
    split_id(name).map_or(name, |(clean, _)| clean)
}

/// The name for an address.
pub fn short_name(name: &str) -> Option<String> {
    split_id(name).map(|(clean, id)| format!("{clean}-{}", &id[ID_LENGTH - KEPT..]))
}

/// Whether a path is a database. The copy with all columns, `Tasks 3b2c…_all.csv`, is not one.
pub fn is_database(path: &str) -> bool {
    path.strip_suffix(".csv")
        .is_some_and(|name| split_id(name.rsplit('/').next().unwrap_or(name)).is_some())
}

pub fn is_export(source: &str) -> bool {
    split_id(route::stem(source.rsplit('/').next().unwrap_or(source))).is_some()
}

/// Writes a database as a table, in which the first cell of a row leads to its page.
pub fn table(csv: &str, source: &str, dir: &Path) -> String {
    let stem = source.trim_end_matches(".csv");
    let name = stem.rsplit('/').next().unwrap_or(stem);
    let mut out = format!("# {}\n\n", clean_name(name));
    let pages: Vec<String> = std::fs::read_dir(dir.join(stem))
        .map(|entries| {
            entries
                .flatten()
                .filter_map(|entry| entry.file_name().into_string().ok())
                .collect()
        })
        .unwrap_or_default();
    let mut is_linked = vec![false; pages.len()];
    let page_of = |title: &str, is_linked: &mut Vec<bool>| {
        let key = file_name(title);
        let index = pages.iter().enumerate().position(|(i, file)| {
            !is_linked[i] && file.ends_with(".md") && key == file_name(clean_name(route::stem(file)))
        })?;
        is_linked[index] = true;
        Some(format!("<./{name}/{}>", pages[index]))
    };
    for (i, row) in rows(csv).iter().enumerate() {
        for (j, cell) in row.iter().enumerate() {
            let text = cell_text(cell);
            let page = (i > 0 && j == 0).then(|| page_of(cell, &mut is_linked)).flatten();
            let _ = match page {
                Some(page) => write!(out, "| [{text}]({page}) "),
                None => write!(out, "| {text} "),
            };
        }
        out.push_str("|\n");
        if i == 0 {
            out.push_str(&"| --- ".repeat(row.len()));
            out.push_str("|\n");
        }
    }
    out
}

/// Notion leaves signs out of file names and cuts long ones off.
fn file_name(title: &str) -> String {
    title.chars().filter(|c| c.is_alphanumeric()).take(40).collect()
}

fn cell_text(cell: &str) -> String {
    let words: Vec<&str> = cell.split_whitespace().collect();
    words.join(" ").replace('|', "\\|").replace('<', "&lt;")
}

fn rows(csv: &str) -> Vec<Vec<String>> {
    let mut rows = vec![vec![String::new()]];
    let mut is_quoted = false;
    let mut chars = csv.trim_start_matches('\u{FEFF}').trim_end().chars().peekable();
    while let Some(c) = chars.next() {
        let row = rows.last_mut().expect("a row");
        let cell = row.last_mut().expect("a cell");
        match c {
            '"' if is_quoted && chars.peek() == Some(&'"') => {
                chars.next();
                cell.push('"');
            }
            '"' => is_quoted = !is_quoted,
            ',' if !is_quoted => row.push(String::new()),
            '\n' if !is_quoted => rows.push(vec![String::new()]),
            _ => cell.push(c),
        }
    }
    rows
}

/// Writes callouts as asides, and the properties under the title as lines of their own.
pub fn tidy(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 64);
    let mut lines = text.split_inclusive('\n').enumerate().peekable();
    let mut in_callout = false;
    let mut may_have_properties = text.starts_with("# ");
    while let Some((i, line)) = lines.next() {
        let trimmed = line.trim();
        if trimmed == "<aside>" && !in_callout {
            in_callout = true;
            let icon = lines.peek().and_then(|(_, next)| emoji(next)).unwrap_or_default();
            let kind = kind_of(icon);
            let indent = &line[..line.len() - line.trim_start().len()];
            let _ = writeln!(out, "{indent}:::{kind}");
            if let Some((_, next)) = lines.next_if(|_| !icon.is_empty()) {
                out.push_str(
                    &next
                        .replacen(icon, "", 1)
                        .replacen("  ", " ", 1)
                        .trim_start()
                        .replace("\u{FE0F}", ""),
                );
            }
            continue;
        }
        if trimmed == "</aside>" && in_callout {
            in_callout = false;
            out.push_str(&line.replace("</aside>", ":::"));
            continue;
        }
        if i > 0 && may_have_properties && !trimmed.is_empty() {
            match property(trimmed) {
                Some((name, value)) => {
                    let _ = writeln!(out, "**{name}:** {value}\\");
                    continue;
                }
                None => may_have_properties = false,
            }
        }
        if trimmed.is_empty() && out.ends_with("\\\n") {
            may_have_properties = false;
            out.truncate(out.len() - 2);
            out.push('\n');
        }
        out.push_str(line);
    }
    if out.ends_with("\\\n") {
        out.truncate(out.len() - 2);
        out.push('\n');
    }
    out
}

fn property(line: &str) -> Option<(&str, &str)> {
    let (name, value) = line.split_once(": ")?;
    let is_name =
        name.chars().count() <= 40 && name.starts_with(char::is_alphanumeric) && !name.contains(['*', '`', '[']);
    is_name.then_some((name, value))
}

/// The sign that a callout starts with.
fn emoji(line: &str) -> Option<&str> {
    let first = line.trim_start().split(' ').next()?;
    let is_sign = !first.is_empty() && first.chars().all(|c| c as u32 >= 0x2100 && !c.is_alphabetic());
    is_sign.then_some(first)
}

fn kind_of(emoji: &str) -> &'static str {
    match emoji.trim_end_matches('\u{FE0F}') {
        "💡" | "✨" | "👉" => "tip",
        "⚠" | "🚧" => "warning",
        "🚨" | "🛑" | "⛔" | "❌" | "🔥" => "danger",
        "❗" | "‼" | "📌" => "important",
        "✅" | "🎉" => "success",
        "ℹ" => "info",
        _ => "note",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "2a1b3c4d5e6f708192a3b4c5d6e7f809";

    #[test]
    fn names_without_ids() {
        assert_eq!(clean_name(&format!("Holidays & leave {ID}")), "Holidays & leave");
        assert_eq!(clean_name("Holidays"), "Holidays");
        assert_eq!(clean_name(ID), ID);
        assert_eq!(short_name(&format!("Één {ID}")).as_deref(), Some("Één-f809"));
        assert!(is_database(&format!("a/Tasks {ID}.csv")));
        assert!(!is_database(&format!("a/Tasks {ID}_all.csv")));
        assert!(!is_database("a/data.csv"));
    }

    #[test]
    fn databases_become_tables() {
        let csv = "\u{FEFF}Name,Note\n\"a | b\",\"say \"\"hi\"\",\nthen go\"\n,<x>\n";
        assert_eq!(
            table(csv, &format!("Tasks {ID}.csv"), Path::new("/nowhere")),
            "# Tasks\n\n| Name | Note |\n| --- | --- |\n| a \\| b | say \"hi\", then go |\n|  | &lt;x> |\n"
        );
    }

    #[test]
    fn callouts_and_properties() {
        let page = "# A\n\nCreated: May 1\nTags: x, y\n\nText: not one.\n\n<aside>\n⚠️ Mind **this**.\n\n</aside>\n\n<aside>\nPlain\n</aside>\n";
        assert_eq!(
            tidy(page),
            "# A\n\n**Created:** May 1\\\n**Tags:** x, y\n\nText: not one.\n\n:::warning\nMind **this**.\n\n:::\n\n:::note\nPlain\n:::\n"
        );
        assert_eq!(tidy("# A\n\nOwner: Sam\n"), "# A\n\n**Owner:** Sam\n");
    }
}
