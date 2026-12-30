//! `:::` in VitePress and Docusaurus closes the outermost block that has no more colons, and everything inside it.
//! PancakeMD closes the innermost one. Pages that count on the first rule leave blocks open under the second.

use std::borrow::Cow;

use super::split_line;
use crate::directive::{closes_fence, closing_colons, opens_fence, parse_block_open};

/// What the lines of a text do to the open blocks.
struct Open {
    fence: Option<(u8, usize)>,
    blocks: Vec<usize>,
}

enum Step {
    Text,
    Close(usize),
}

impl Open {
    fn new() -> Self {
        Open {
            fence: None,
            blocks: Vec::new(),
        }
    }

    fn step(&mut self, line: &str) -> Step {
        let text = line.trim();
        if let Some((ch, len)) = self.fence {
            if closes_fence(text, ch, len) {
                self.fence = None;
            }
            return Step::Text;
        }
        if let Some(fence) = opens_fence(text) {
            self.fence = Some(fence);
            return Step::Text;
        }
        if !text.starts_with(":::") {
            return Step::Text;
        }
        match closing_colons(text) {
            Some(colons) => Step::Close(colons),
            None => {
                if let Some((colons, _)) = parse_block_open(text) {
                    self.blocks.push(colons);
                }
                Step::Text
            }
        }
    }
}

/// Writes every `:::` as often as it closes a block, when the page leaves blocks open otherwise.
pub fn closed(body: &str) -> Cow<'_, str> {
    if !body.contains(":::") {
        return Cow::Borrowed(body);
    }
    let mut open = Open::new();
    for line in body.split_inclusive('\n') {
        if let Step::Close(colons) = open.step(line) {
            let at = open.blocks.iter().rposition(|own| *own == colons);
            let at = at.or_else(|| open.blocks.iter().rposition(|own| *own < colons));
            open.blocks.truncate(at.unwrap_or(open.blocks.len()));
        }
    }
    if open.blocks.is_empty() || open.fence.is_some() {
        return Cow::Borrowed(body);
    }
    let mut open = Open::new();
    let mut out = String::with_capacity(body.len() + 64);
    for line in body.split_inclusive('\n') {
        let Step::Close(colons) = open.step(line) else {
            out.push_str(line);
            continue;
        };
        let indent = &line[..line.len() - line.trim_start().len()];
        let first = open.blocks.iter().position(|own| *own <= colons);
        let closed = open.blocks.split_off(first.unwrap_or(open.blocks.len()));
        for own in closed.iter().rev() {
            out.push_str(&format!("{indent}{}\n", ":".repeat(*own)));
        }
    }
    Cow::Owned(out)
}

/// The text up to the `:::` that closes a block, and how much it was with that line.
pub fn until_closed(text: &str) -> Option<(&str, usize)> {
    let mut open = Open::new();
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        if let Step::Close(_) = open.step(line)
            && open.blocks.pop().is_none()
        {
            return Some((&text[..at], at + line.len()));
        }
        at += line.len();
    }
    None
}

/// The parts below lines such as `== Name`, outside of code and blocks. Nothing when the text starts with another line.
pub fn tabs(text: &str) -> Option<Vec<(&str, &str)>> {
    let mut open = Open::new();
    let mut parts: Vec<(&str, usize, usize)> = Vec::new();
    let mut at = 0;
    while at < text.len() {
        let line = split_line(&text[at..]).0;
        let is_free = line.trim_start().starts_with("==") && open.fence.is_none() && open.blocks.is_empty();
        let name = line
            .trim()
            .trim_start_matches('=')
            .strip_prefix(' ')
            .filter(|_| is_free);
        if let Some(name) = name {
            if let Some(last) = parts.last_mut() {
                last.2 = at;
            }
            parts.push((name.trim(), at + line.len(), text.len()));
        } else if parts.is_empty() && !line.trim().is_empty() {
            return None;
        }
        if let Step::Close(_) = open.step(line) {
            open.blocks.pop();
        }
        at += line.len();
    }
    let found: Vec<_> = parts
        .into_iter()
        .map(|(name, from, to)| (name, &text[from..to]))
        .collect();
    (!found.is_empty()).then_some(found)
}
