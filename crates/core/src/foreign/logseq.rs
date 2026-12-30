//! Pages of Logseq, in which everything is a list. Blocks at the top become paragraphs and headings, what is below them
//! stays a list, and properties and queries go away.

use std::fmt::Write;

use crate::content::Content;
use crate::directive::{closes_fence, opens_fence};
use crate::route;

struct Block {
    depth: usize,
    lines: Vec<String>,
}

pub(super) fn is_used(source: &str, content: &Content) -> bool {
    content.is_logseq() && !route::is_readme(source) && source.contains('/') | !content.dir.join("logseq").is_dir()
}

pub(super) fn plain(body: &str, source: &str) -> String {
    let mut title = None;
    let blocks = blocks(body, &mut title);
    let file = source.rsplit('/').next().unwrap_or(source);
    let title = title.unwrap_or_else(|| route::stem(file).replace("___", "/").replace("%2F", "/"));
    let level = |block: &Block| block.lines.first().map_or(0, |line| heading(line));
    let shift = usize::from(blocks.iter().any(|block| level(block) == 1));
    let mut out = format!("# {title}\n\n");
    let mut above: Vec<usize> = Vec::new();
    let mut was_item = false;
    for block in &blocks {
        above.retain(|depth| *depth < block.depth);
        let start = above.last().map_or(usize::from(block.depth > 0), |depth| depth + 1);
        let is_heading = level(block) > 0;
        let is_item = !is_heading && block.depth > 0;
        if was_item && !is_item {
            out.push('\n');
        }
        was_item = is_item;
        if is_heading {
            above.push(block.depth);
            let _ = write!(out, "{}", &"#"[..shift]);
        }
        let space = " ".repeat(if is_item {
            (block.depth - start.min(block.depth)) * 2
        } else {
            0
        });
        for (at, line) in block.lines.iter().enumerate() {
            let mark = match (is_item, at) {
                (false, _) => "",
                (true, 0) => "- ",
                (true, _) => "  ",
            };
            let _ = writeln!(out, "{}", format!("{space}{mark}{line}").trim_end());
        }
        if !is_item {
            out.push('\n');
        }
    }
    out
}

fn heading(line: &str) -> usize {
    let level = line.bytes().take_while(|b| *b == b'#').count();
    if level < 7 && line[level..].starts_with(' ') {
        level
    } else {
        0
    }
}

fn blocks(body: &str, title: &mut Option<String>) -> Vec<Block> {
    let mut blocks: Vec<Block> = Vec::new();
    let mut fence = None;
    let mut is_hidden = false;
    for line in body.lines() {
        let text = line.trim_start_matches('\t');
        let depth = line.len() - text.len();
        let item = if text == "-" { Some("") } else { text.strip_prefix("- ") };
        let item = item.filter(|_| fence.is_none());
        let text = match item {
            Some(item) => {
                is_hidden = false;
                blocks.push(Block {
                    depth,
                    lines: Vec::new(),
                });
                item
            }
            None => text.strip_prefix("  ").unwrap_or(text),
        };
        if blocks.is_empty() {
            blocks.push(Block {
                depth: 0,
                lines: Vec::new(),
            });
        }
        let Some(block) = blocks.last_mut() else { continue };
        if let Some((ch, len)) = fence {
            fence = fence.filter(|_| !closes_fence(text.trim(), ch, len));
            block.lines.push(text.to_string());
            continue;
        }
        fence = opens_fence(text.trim());
        if text.starts_with(":LOGBOOK:") {
            is_hidden = true;
        }
        if let Some((name, value)) = property(text) {
            if name == "title" && title.is_none() {
                *title = Some(value.trim().to_string());
            }
            continue;
        }
        let is_time = text.starts_with("SCHEDULED: ") || text.starts_with("DEADLINE: ");
        if !is_hidden && !is_time && !(item.is_some() && text.is_empty()) {
            block.lines.push(words(text));
        }
        is_hidden &= text != ":END:";
    }
    blocks.retain(|block| block.lines.iter().any(|line| !line.trim().is_empty()));
    blocks
}

/// `name:: value`.
fn property(line: &str) -> Option<(&str, &str)> {
    let (name, value) = line.split_once("::")?;
    let is_name = !name.is_empty()
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'));
    (is_name && (value.is_empty() || value.starts_with(' '))).then_some((name, value))
}

fn words(line: &str) -> String {
    for (word, mark) in [
        ("TODO ", "[ ] "),
        ("LATER ", "[ ] "),
        ("NOW ", "[ ] "),
        ("DOING ", "[ ] "),
        ("DONE ", "[x] "),
    ] {
        if let Some(rest) = line.strip_prefix(word) {
            return format!("{mark}{}", words(rest));
        }
    }
    if let Some(kind) = line.strip_prefix("#+BEGIN_") {
        let kind = kind.trim().to_ascii_lowercase();
        return match kind.split(' ').next().unwrap_or_default() {
            "quote" => "> ".into(),
            "example" => "```".into(),
            "src" => format!("```{}", kind["src".len()..].trim()),
            _ => format!("> [!{kind}]"),
        };
    }
    if let Some(kind) = line.strip_prefix("#+END_") {
        let is_code = ["EXAMPLE", "SRC"].iter().any(|code| kind.starts_with(code));
        return if is_code { "```".into() } else { String::new() };
    }
    let mut out = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(at) = rest.find(['{', '(', ']']) {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let used = macros(rest, &mut out)
            .or_else(|| reference(rest))
            .or_else(|| link(rest, &mut out));
        let len = used.unwrap_or_else(|| {
            out.push_str(&rest[..1]);
            1
        });
        rest = &rest[len..];
    }
    out.push_str(rest);
    out
}

/// `{{embed [[Page]]}}` and the like. A query needs the program, so it shows nothing.
fn macros(text: &str, out: &mut String) -> Option<usize> {
    let inside = &text.strip_prefix("{{")?[..text.find("}}")?.checked_sub(2)?];
    let (name, value) = inside.split_once(' ').unwrap_or((inside, ""));
    let value = value.trim();
    match name {
        "embed" if value.starts_with("[[") => out.push_str(value),
        "youtube" | "video" => out.push_str(&format!("<VideoPlayer src=\"{value}\" alt=\"Video\" />")),
        "cloze" | "tweet" | "mark" => out.push_str(value),
        "embed" | "query" | "function" | "cards" | "renderer" => {}
        _ => return None,
    }
    Some(inside.len() + 4)
}

/// `((id))`, which stands for another block.
fn reference(text: &str) -> Option<usize> {
    let id = &text.strip_prefix("((")?[..text.find("))")?.checked_sub(2)?];
    (id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')).then_some(id.len() + 4)
}

/// The end of `[text]([[Page]])`, which becomes `[text][[Page]]` here and a link below.
fn link(text: &str, out: &mut String) -> Option<usize> {
    let name = text.strip_prefix("]([[")?;
    let name = &name[..name.find("]])")?];
    let start = out.rfind('[')?;
    let shown = out.split_off(start);
    let _ = write!(out, "[[{name}|{}]]", &shown[1..]);
    Some(name.len() + "]([[]])".len())
}
