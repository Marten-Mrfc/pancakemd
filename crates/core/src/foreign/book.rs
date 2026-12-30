//! What mdBook writes between `{{#` and `}}`.

use super::Writer;

struct Include<'i> {
    command: &'i str,
    file: &'i str,
    /// Lines or the name of a part, as PancakeMD writes it after the file.
    part: String,
}

fn include(text: &str) -> Option<Include<'_>> {
    let inner = text.trim().strip_prefix("{{#")?.strip_suffix("}}")?;
    let (command, rest) = inner.split_once(char::is_whitespace)?;
    if !matches!(command, "include" | "rustdoc_include" | "playground" | "playpen") {
        return None;
    }
    let written = rest.split_whitespace().next()?;
    let (file, part) = written.split_once(':').unwrap_or((written, ""));
    Some(Include {
        command,
        file,
        part: part_of(part),
    })
}

/// Lines such as `2:5`, or the name of a part.
pub(super) fn part_of(part: &str) -> String {
    match part.split_once(':') {
        _ if part.is_empty() => String::new(),
        Some(("", to)) => format!("#1-{to}"),
        Some((from, "")) => format!("#{from}-end"),
        Some((from, to)) => format!("#{from}-{to}"),
        None => format!("#{part}"),
    }
}

pub(super) fn from_here(file: &str) -> String {
    match file.starts_with(['.', '/']) {
        true => file.to_string(),
        false => format!("./{file}"),
    }
}

/// A fence with nothing but the name of a file.
pub fn fence(fence: &str, first: &str) -> Option<String> {
    let mut lines = fence.lines().skip(1).filter(|line| !line.trim().is_empty());
    let found = include(lines.next()?)?;
    let close = lines.next().filter(|_| lines.next().is_none())?;
    let gap = "\n".repeat(fence.lines().count().saturating_sub(2));
    let first = first.trim_end();
    let first = match first.trim_start().trim_start_matches(['`', '~']).is_empty() {
        true => format!("{first}txt"),
        false => first.to_string(),
    };
    Some(format!(
        "{first} file=\"{}{}\"\n{gap}{close}\n",
        from_here(found.file),
        found.part
    ))
}

impl Writer<'_> {
    /// Writes a line with a command of its own. Returns false when it is something else.
    pub(super) fn book_line(&self, line: &str, out: &mut String) -> bool {
        if line.trim().starts_with("{{#title ") && line.trim().ends_with("}}") {
            out.push('\n');
            return true;
        }
        let Some(found) = include(line) else { return false };
        let file = from_here(found.file);
        if matches!(found.command, "playground" | "playpen") {
            out.push_str(&format!("```rust file=\"{file}{}\"\n```\n", found.part));
        } else if crate::route::is_markdown(&file) {
            out.push_str(&format!("::include{{file=\"{file}\"}}\n"));
        } else {
            return false;
        }
        true
    }
}
