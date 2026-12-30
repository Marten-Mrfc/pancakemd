//! Names that a generator of reference pages would turn into links: ``[`Name`]`` of rustdoc and Hugging Face, whose
//! `[[autodoc]]` is left out, ``[text](`Module.name/1`)`` of ExDoc, and the rules of the Rust reference, such as `r[items.fn]`.

use super::split_line;
use crate::directive::{closes_fence, opens_fence};

pub(super) fn is_used(body: &str) -> bool {
    body.contains("[`")
        || body.contains("](`")
        || body.contains("[[autodoc]]")
        || body.contains("[[open-in-colab]]")
        || body.contains("\nr[")
}

pub(super) fn plain(body: &str) -> String {
    let mut out = String::with_capacity(body.len());
    let mut rest = body;
    let mut fence = None;
    let mut rules = String::new();
    while !rest.is_empty() {
        let (line, after) = split_line(rest);
        let text = line.trim();
        rest = after;
        if let Some((ch, len)) = fence {
            fence = fence.filter(|_| !closes_fence(text, ch, len));
            out.push_str(line);
            continue;
        }
        fence = opens_fence(text);
        if text == "[[open-in-colab]]" {
            continue;
        }
        if text.starts_with("[[autodoc]]") {
            while split_line(rest).0.starts_with([' ', '\t']) {
                rest = split_line(rest).1;
            }
            continue;
        }
        if let Some(name) = rule(text) {
            rules.push_str(&format!("<span id=\"r-{name}\"></span>"));
            continue;
        }
        if !rules.is_empty() && !text.is_empty() {
            let is_text =
                fence.is_none() && text.starts_with(|c: char| c.is_alphabetic() || matches!(c, '[' | '`' | '*' | '_'));
            out.push_str(&rules);
            out.push_str(if is_text { "" } else { "\n\n" });
            rules.clear();
        }
        match line.contains("](`") {
            true => words(&unlinked(line), body, &mut out),
            false => words(line, body, &mut out),
        }
    }
    out
}

fn rule(line: &str) -> Option<&str> {
    let name = line.strip_prefix("r[")?.strip_suffix(']')?;
    let is_name = |b: u8| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_');
    (!name.is_empty() && name.bytes().all(is_name)).then_some(name)
}

/// Keeps the text of links that lead to a name in backticks.
fn unlinked(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(at) = rest.find("](`") {
        let Some(len) = rest[at + 3..].find("`)") else { break };
        let mut depth = 0;
        let start = rest[..at].bytes().rposition(|byte| {
            depth += i32::from(byte == b']') - i32::from(byte == b'[');
            depth < 0
        });
        let after = at + 3 + len + 2;
        match start {
            Some(start) => {
                out.push_str(&rest[..start]);
                out.push_str(&rest[start + 1..at]);
            }
            None => out.push_str(&rest[..after]),
        }
        rest = &rest[after..];
    }
    out + rest
}

fn words(line: &str, body: &str, out: &mut String) {
    let mut done = 0;
    let mut from = 0;
    while let Some(at) = line[from..].find("[`").map(|at| from + at) {
        from = at + 2;
        let Some(len) = line[from..].find('`') else { break };
        let after = &line[from + len + 1..];
        let is_name = after.starts_with(']') && !after[1..].starts_with(['(', '[', ':']);
        let is_free = line[..at].matches('`').count().is_multiple_of(2) && !line[..at].ends_with([']', '\\', '!']);
        let name = &line[from..from + len];
        if !is_name || !is_free || body.contains(&format!("[`{name}`]:")) {
            continue;
        }
        let short = name.strip_prefix('~').and_then(|name| name.rsplit('.').next());
        out.push_str(&line[done..at]);
        out.push_str(&format!("`{}`", short.unwrap_or(name)));
        done = from + len + 2;
        from = done;
    }
    out.push_str(&line[done..]);
}
