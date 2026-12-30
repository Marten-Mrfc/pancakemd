//! What DocC, the documentation of Swift, adds to Markdown: `<doc:Page>`, pictures without the end of their file
//! name, settings such as `@Metadata { … }` and notes that start with a word and a colon.

use super::labels::title_of;
use super::names::{Found, relative};
use super::split_line;
use crate::content::Content;
use crate::directive::{closes_fence, opens_fence};
use crate::plain::code_spans;
use crate::slug::slugify;

const PICTURES: [&str; 6] = [".png", "@2x.png", ".svg", ".jpg", "@2x.jpg", "@3x.png"];

pub(super) fn is_used(source: &str, content: &Content) -> bool {
    source.contains(".docc/") || content.dir.to_string_lossy().ends_with(".docc")
}

pub(super) fn plain(body: &str, source: &str, content: &Content) -> String {
    let mut out = String::with_capacity(body.len());
    let mut rest = body;
    let mut fence = None;
    let mut is_quoted = false;
    while !rest.is_empty() {
        let (line, after) = split_line(rest);
        let text = line.trim();
        if let Some((ch, len)) = fence {
            fence = fence.filter(|_| !closes_fence(text, ch, len));
            out.push_str(line);
            rest = after;
            continue;
        }
        fence = opens_fence(text);
        if text.starts_with('@') && text[1..].starts_with(|c: char| c.is_ascii_uppercase()) {
            rest = &rest[setting(rest)..];
            continue;
        }
        rest = after;
        let was_quoted = std::mem::replace(&mut is_quoted, text.starts_with('>'));
        let quote = text.strip_prefix('>').map(str::trim_start).filter(|_| !was_quoted);
        let kind = quote.and_then(|quote| quote.split_once(':'));
        let kind = kind.filter(|(kind, _)| {
            kind.starts_with(|c: char| c.is_ascii_uppercase()) && kind.bytes().all(|b| b.is_ascii_alphabetic())
        });
        match kind {
            Some((kind, words)) => {
                out.push_str(&format!("> [!{}]\n> ", kind.to_ascii_lowercase()));
                words_of(words.trim_start(), source, content, &mut out);
                out.push('\n');
            }
            None => words_of(line, source, content, &mut out),
        }
    }
    out
}

/// How long a setting is, with what stands between its braces. A picture and columns keep what is in them.
fn setting(text: &str) -> usize {
    let first = split_line(text).0;
    let mut depth = 0;
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        depth += line.matches(['{', '(']).count() as i32 - line.matches(['}', ')']).count() as i32;
        at += line.len();
        if depth <= 0 {
            return at;
        }
    }
    first.len()
}

fn words_of(line: &str, source: &str, content: &Content, out: &mut String) {
    let names = content.names();
    for (part, is_code) in code_spans(line) {
        if is_code {
            out.push_str(part);
            continue;
        }
        let mut rest = part;
        while let Some(at) = rest.find("<doc:").into_iter().chain(rest.find("![")).min() {
            out.push_str(&rest[..at]);
            rest = &rest[at..];
            names.used_by(source);
            let used = match rest.starts_with('<') {
                true => page(rest, source, content, out),
                false => picture(rest, source, content, out),
            };
            let len = used.unwrap_or_else(|| {
                out.push_str(&rest[..1]);
                1
            });
            rest = &rest[len..];
        }
        out.push_str(rest);
    }
}

fn page(text: &str, source: &str, content: &Content, out: &mut String) -> Option<usize> {
    let target = text.strip_prefix("<doc:")?.split('>').next()?;
    let (name, anchor) = target.split_once('#').unwrap_or((target, ""));
    let name = name.rsplit('/').next().unwrap_or(name);
    let len = "<doc:>".len() + target.len();
    let Some(Found::File(file)) = content.names().find(name, source) else {
        out.push_str(&format!("`{name}`"));
        return Some(len);
    };
    let (shown, anchor) = match anchor {
        "" => (title_of(&file, content), String::new()),
        anchor => (anchor.replace('-', " "), format!("#{}", slugify(anchor))),
    };
    out.push_str(&format!("[{shown}]({}{anchor})", relative(source, &file)));
    Some(len)
}

fn picture(text: &str, source: &str, content: &Content, out: &mut String) -> Option<usize> {
    let middle = text.find("](")?;
    let name = text[middle + 2..].split(')').next()?;
    if name.contains(['/', ' ']) {
        return None;
    }
    let find = |dark: &str| {
        PICTURES.iter().find_map(
            |end| match content.names().find(&format!("{name}{dark}{end}"), source)? {
                Found::File(file) => Some(relative(source, &file)),
                _ => None,
            },
        )
    };
    let light = find("")?;
    let dark = find("~dark").map_or(String::new(), |dark| format!("{{dark={dark}}}"));
    out.push_str(&format!("{}]({light}){dark}", &text[..middle]));
    Some(middle + 2 + name.len() + 1)
}
