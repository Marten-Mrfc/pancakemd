//! Reads what people write for GitHub, Obsidian, wikis and mdBook, and writes it as PancakeMD's own Markdown. The page,
//! its Markdown copy and the search index all start from the result. Lines keep their numbers where that is possible.

mod anchors;
mod block;
mod book;
mod callout;
mod code_names;
mod colons;
mod docc;
mod docfx;
mod gitbook;
mod imports;
mod insert;
mod labels;
mod logseq;
mod mkdocs;
mod myst;
pub mod names;
mod picture;
mod quarto;
mod shortcodes;
pub mod site_values;
mod text;

pub use anchors::{key as anchor_key, mend as mend_anchors};

use std::borrow::Cow;
use std::ops::Range;
use std::sync::LazyLock;

use aho_corasick::{AhoCorasick, MatchKind};

use crate::code::files;
use crate::content::Content;
use crate::directive::{closes_fence, closing_colons, opens_fence};
use crate::frontmatter;
use crate::route;
use crate::slug::slugify;

/// Finds a text that another tool includes by its name in a folder for such texts, which is beside the page or a folder
/// above it.
pub fn shared_file(content: &Content, source: &str, path: &str, written: &str) -> Option<String> {
    let is_loose = content.project.as_ref().is_some_and(|project| project.is_loose);
    if !is_loose || content.path(path).is_file() {
        return None;
    }
    let folders = std::iter::successors(Some(route::parent_dir(source)), |folder| {
        (!folder.is_empty()).then(|| route::parent_dir(folder.trim_end_matches('/')))
    });
    let original = source
        .split_once('/')
        .map(|(_, rest)| format!("en/{}", route::parent_dir(rest)));
    let places = folders.chain(std::iter::once("../")).chain(original.as_deref());
    let name = written.trim_start_matches(['.', '/']);
    let mut files = places
        .flat_map(|folder| ["_includes", "includes"].map(|shared| files::resolve(folder, &format!("{shared}/{name}"))));
    if written.starts_with('/') && content.path(&format!("..{written}")).is_file() {
        return Some(format!("..{written}"));
    }
    files.find(|file| content.path(file).is_file())
}

/// What the text is for, which decides what happens to its headings.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Role {
    Page,
    Changelog,
    /// Included in a page, so its headings keep their levels.
    Part,
}

pub fn normalize(text: String, source: &str, content: &Content, role: Role) -> String {
    let head = text.len() - frontmatter::body(&text).len();
    let (front, body) = text.split_at(head);
    let is_loose = content.project.as_ref().is_some_and(|project| project.is_loose);
    if !is_loose {
        return written(text, head, source, content, role);
    }
    let mut plain = Cow::Borrowed(body);
    if site_values::is_used(&plain)
        && let Some(filled) = site_values::filled(&plain, source, content)
    {
        plain = filled.into();
    }
    if imports::is_used(&plain) {
        plain = imports::plain(&plain, source, content).into();
    }
    if logseq::is_used(source, content) {
        plain = logseq::plain(&plain, source).into();
    }
    if code_names::is_used(&plain) {
        plain = code_names::plain(&plain).into();
    }
    if docc::is_used(source, content) {
        plain = docc::plain(&plain, source, content).into();
    }
    if docfx::is_used(&plain, content) {
        plain = docfx::plain(&plain, source, content).into();
    }
    if gitbook::is_used(&plain) {
        plain = gitbook::plain(&plain).into();
    }
    if content.is_quarto() || quarto::is_used(source, &plain) {
        plain = quarto::plain(&plain, source, content).into();
    } else if myst::is_used(&plain) {
        plain = myst::plain(&plain, source, content).into();
    }
    match plain {
        Cow::Owned(plain) => written(format!("{front}{plain}"), head, source, content, role),
        Cow::Borrowed(_) => written(text, head, source, content, role),
    }
}

fn written(text: String, head: usize, source: &str, content: &Content, role: Role) -> String {
    let (front, body) = text.split_at(head);
    let is_loose = content.project.as_ref().is_some_and(|project| project.is_loose);
    let deepens = is_loose && role != Role::Part && has_many_titles(front, body, route::is_readme(source));
    let shift = if role == Role::Page && !deepens {
        levels_above_title(front, body)
    } else {
        0
    };
    let body = match is_loose {
        true => colons::closed(body),
        false => body.into(),
    };
    static SOME: LazyLock<Option<AhoCorasick>> = LazyLock::new(|| any_of(&ATTRIBUTES));
    let has_attributes = is_loose && SOME.as_ref().is_none_or(|marks| marks.is_match(body.as_bytes()));
    if shift == 0 && !deepens && !has_attributes && !is_foreign(&body) {
        return match body {
            Cow::Owned(body) => format!("{front}{body}"),
            Cow::Borrowed(_) => text,
        };
    }
    let writer = Writer {
        source,
        content,
        shift,
        deepens,
        has_attributes,
        is_vault: std::cell::OnceCell::new(),
    };
    let mut out = String::with_capacity(text.len() + 256);
    out.push_str(front);
    writer.blocks(&body, &mut out);
    out
}

/// How blocks and headings of MkDocs, GitBook, docsify and Quarto start, where a table of contents would go, and
/// pictures for two themes.
const MARKS: [&str; 21] = [
    "[[",
    "[!",
    "{{#",
    "%%",
    "\n== ",
    "<<< ",
    "8<--",
    "@include:",
    "<picture",
    "!!! ",
    "??? ",
    "???+",
    "\n===",
    "/// ",
    "{% ",
    "!> ",
    "?> ",
    ".callout-",
    ":id=",
    "[TOC]",
    "[toc]",
];

/// What only a folder of another tool has: attributes, icons, keys, Markdown inside HTML and parts of Vue.
const ATTRIBUTES: [&str; 24] = [
    "</B>",
    "</A>",
    "</I>",
    "</TD>",
    "</P>",
    "<BR",
    "<HR",
    "{{",
    "{% ",
    "{%- ",
    "){",
    "`{",
    "{:",
    "{ .",
    "{ #",
    ":material-",
    ":octicons-",
    ":fontawesome-",
    ":simple-",
    "<script ",
    "<style ",
    " markdown",
    "++",
    "\n*[",
];

/// Looks for all of them at once. In this order it can compare many characters in one step.
fn any_of(marks: &[&str]) -> Option<AhoCorasick> {
    let mut builder = AhoCorasick::builder();
    builder.match_kind(MatchKind::LeftmostFirst).build(marks).ok()
}

/// Whether there is anything to rewrite, because most pages have nothing.
fn is_foreign(body: &str) -> bool {
    static ANY: LazyLock<Option<AhoCorasick>> = LazyLock::new(|| any_of(&MARKS));
    ANY.as_ref().is_none_or(|marks| marks.is_match(body))
        || body.contains(" ^") && names::has_block_id(body)
        || text::has_emoji(body)
}

struct Writer<'w> {
    source: &'w str,
    content: &'w Content,
    /// How many `#` to take off every heading.
    shift: usize,
    /// Whether every heading goes one level down, because none of them is the title.
    deepens: bool,
    /// Whether text has the attributes, icons and keys of MkDocs and Jekyll, in a folder that was not made for this site.
    has_attributes: bool,
    /// Whether the page is a note of Obsidian, where `%%` starts a comment.
    is_vault: std::cell::OnceCell<bool>,
}

impl Writer<'_> {
    fn blocks(&self, body: &str, out: &mut String) {
        let mut rest = body;
        let mut in_comment = false;
        let mut after_blank = true;
        let mut in_list = false;
        while !rest.is_empty() {
            let (line, after) = split_line(rest);
            let trimmed = line.trim_start();
            let indent = line.len() - trimmed.len();
            if in_comment {
                in_comment = !line.contains("%%");
                out.push('\n');
                rest = after;
                continue;
            }
            if let Some((ch, len)) = opens_fence(trimmed) {
                let end = fence_end(after, ch, len);
                let (fence, next) = rest.split_at(line.len() + end);
                match self.filled_fence(fence, line) {
                    Some(filled) => out.push_str(&filled),
                    None => out.push_str(fence),
                }
                rest = next;
                after_blank = false;
                continue;
            }
            let is_code = after_blank && !in_list && (indent >= 4 || line.starts_with('\t'));
            if trimmed.is_empty() || is_code {
                after_blank = trimmed.is_empty() || is_code;
                out.push_str(line);
                rest = after;
                continue;
            }
            in_list = is_item(trimmed) || in_list && indent > 0 || in_list && !after_blank;
            after_blank = false;
            if trimmed.starts_with('>')
                && let Some(used) = self.callout(rest, indent, out)
            {
                rest = &rest[used..];
                after_blank = true;
                continue;
            }
            if self.has_attributes
                && let Some(used) = self
                    .around(rest, &line[..indent], out)
                    .or_else(|| self.tagged(rest, &line[..indent], out))
            {
                rest = &rest[used..];
                after_blank = true;
                continue;
            }
            if let Some(used) = self.foreign_block(rest, indent, out) {
                rest = &rest[used..];
                after_blank = true;
                let (next, below) = split_line(rest);
                if out.ends_with(":::\n") && !next.is_empty() && next.trim().is_empty() {
                    rest = below;
                }
                continue;
            }
            if trimmed.starts_with("%%") && !trimmed[2..].contains("%%") && after.contains("%%") && self.is_vault() {
                in_comment = true;
                out.push('\n');
                rest = after;
                continue;
            }
            if trimmed.starts_with("{{#") && self.book_line(line, out) {
                rest = after;
                continue;
            }
            if trimmed.starts_with(['<', '-']) && self.inserted(line, out) {
                rest = after;
                continue;
            }
            let hashes = trimmed.bytes().take_while(|b| *b == b'#').count();
            if indent < 4 && is_heading(trimmed) {
                let cut = if hashes > self.shift { self.shift } else { 0 };
                if self.deepens && hashes < 6 {
                    out.push('#');
                }
                self.heading(&trimmed[cut..], out);
                rest = after;
                continue;
            }
            if let Some(at) = line.find("<picture") {
                let start = out.len();
                self.line(&line[..at], out);
                if let Some(used) = picture::picture(&rest[at..], out) {
                    rest = &rest[at + used..];
                    continue;
                }
                out.truncate(start);
            }
            self.line(line, out);
            let (under, below) = split_line(after);
            let other = match (self.shift, self.deepens) {
                (1, _) => Some(('-', "=")),
                (_, true) => Some(('=', "-")),
                _ => None,
            };
            if let Some((old, new)) = other
                && is_underline(under, old)
                && !after_blank
                && !in_list
            {
                out.push_str(&under.replace(old, new));
                rest = below;
                continue;
            }
            rest = after;
        }
    }

    fn is_vault(&self) -> bool {
        *self.is_vault.get_or_init(|| self.content.is_vault())
    }
}

/// Whether the largest headings are the parts of a page and not its title: the versions of a changelog, or the chapters
/// of a README that starts with a text.
fn has_many_titles(front: &str, body: &str, is_readme: bool) -> bool {
    let may_have = body.starts_with("# ") || body.contains("\n# ") || body.contains("\n==");
    if !may_have || front.lines().any(|line| line.starts_with("title:")) {
        return false;
    }
    let mut fence = None;
    let mut above = "";
    let mut has_text = false;
    let mut first = None;
    let mut count = 0;
    for line in body.lines() {
        let line = line.trim_end();
        let before = std::mem::replace(&mut above, line);
        if let Some((ch, len)) = fence {
            fence = fence.filter(|_| !closes_fence(line, ch, len));
            continue;
        }
        fence = opens_fence(line.trim_start());
        let title = match line.strip_prefix("# ") {
            Some(title) => title,
            None if !before.is_empty() && is_text(before) && is_underline(line, '=') => before,
            None => {
                has_text |= first.is_none() && before.is_empty() && line.starts_with(char::is_alphanumeric);
                continue;
            }
        };
        count += 1;
        first.get_or_insert((title, has_text && !std::ptr::eq(title, before)));
    }
    let Some((title, is_below_text)) = first else {
        return false;
    };
    let title = title.trim_start_matches(['[', 'v', 'V']);
    let is_version = title.starts_with(|c: char| c.is_ascii_digit()) && title.contains('.')
        || title.to_ascii_lowercase().starts_with("unreleased");
    count > 1 && (is_version || is_below_text) || is_readme && is_below_text
}

/// A page without a title that starts with a smaller heading, such as a chapter of a book, means that heading as its
/// title when everything else is below it. Returns how many levels it is too deep.
fn levels_above_title(front: &str, body: &str) -> usize {
    if !body.contains("## ") && !body.contains("\n--") || front.lines().any(|line| line.starts_with("title:")) {
        return 0;
    }
    let mut first = None;
    let mut fence = None;
    let mut in_comment = false;
    let mut above = "";
    for line in body.lines() {
        let line = line.trim();
        let before = std::mem::replace(&mut above, line);
        if in_comment {
            in_comment = !line.ends_with("-->");
            above = "";
            continue;
        }
        if let Some((ch, len)) = fence {
            if closes_fence(line, ch, len) {
                fence = None;
            }
            continue;
        }
        fence = opens_fence(line);
        if line.starts_with("<!--") {
            in_comment = !line.contains("-->");
            continue;
        }
        if line.is_empty() {
            if first.is_none() && is_text(before) {
                return 0;
            }
            continue;
        }
        let mut depth = line.bytes().take_while(|b| *b == b'#').count();
        let mut is_heading = is_heading(line);
        if !before.is_empty() && !before.starts_with(['#', '>', '|', '-', '*', '+', '<']) {
            for (under, level) in [('=', 1), ('-', 2)] {
                if is_underline(line, under) {
                    (depth, is_heading) = (level, true);
                }
            }
        }
        match first {
            None if is_heading && depth > 1 => first = Some(depth),
            None if before.is_empty() && is_text(line) => {}
            None => return 0,
            Some(top) if is_heading && depth <= top => return 0,
            Some(_) => {}
        }
    }
    first.map_or(0, |depth| depth - 1)
}

/// The part of a page below a heading, with the heading, or the paragraph with an id such as `^name`.
pub fn section(body: &str, name: &str) -> Option<Range<usize>> {
    if name.starts_with('^') {
        let at = body.find(&format!("id=\"{name}\""))?;
        let end = body[at..].find("\n\n").map_or(body.len(), |i| at + i + 1);
        return Some(block_start(body, at)..end);
    }
    let wanted = slugify(name);
    let mut fence = None;
    let mut found: Option<(usize, usize)> = None;
    let mut at = 0;
    for line in body.split_inclusive('\n') {
        let start = at;
        at += line.len();
        let line = line.trim();
        if let Some((ch, len)) = fence {
            fence = fence.filter(|_| !closes_fence(line, ch, len));
            continue;
        }
        fence = opens_fence(line);
        if !is_heading(line) {
            continue;
        }
        let depth = line.bytes().take_while(|b| *b == b'#').count();
        match found {
            Some((from, top)) if depth <= top => return Some(from..start),
            None if slugify(line.trim_matches('#')) == wanted => found = Some((start, depth)),
            _ => {}
        }
    }
    found.map(|(from, _)| from..body.len())
}

/// Where the block around an id starts. An id on a line of its own belongs to what is above it.
fn block_start(body: &str, at: usize) -> usize {
    let line = body[..at].rfind('\n').map_or(0, |i| i + 1);
    let is_alone = body[at..]
        .lines()
        .next()
        .is_some_and(|rest| rest.trim_end().ends_with("></span>"));
    let above = if is_alone { body[..line].trim_end() } else { &body[..at] };
    let last = above.lines().last().unwrap_or_default().trim();
    if closing_colons(last).is_some() {
        let mut from = above.len();
        while let Some(start) = above[..from].rfind(&format!("\n{last}")) {
            if above[start + 1 + last.len()..].starts_with(|c: char| c.is_ascii_alphabetic()) {
                return start + 1;
            }
            from = start;
        }
        return 0;
    }
    above.rfind("\n\n").map_or(0, |i| i + 2)
}

/// The line below a heading of the form that has one.
fn is_underline(line: &str, with: char) -> bool {
    let line = line.trim_end();
    line.len() > 1 && line.chars().all(|c| c == with)
}

/// Whether a first line can still turn out to be a heading, by the line below it.
fn is_text(line: &str) -> bool {
    line.starts_with(char::is_alphanumeric) || line.starts_with(['`', '['])
}

fn is_heading(line: &str) -> bool {
    let depth = line.bytes().take_while(|b| *b == b'#').count();
    (1..=6).contains(&depth) && line[depth..].starts_with([' ', '\t'])
}

fn is_item(line: &str) -> bool {
    let rest = line.trim_start_matches(|c: char| c.is_ascii_digit());
    match rest.len() == line.len() {
        true => line.starts_with(['-', '*', '+']) && line[1..].starts_with([' ', '\t']),
        false => rest.starts_with(['.', ')']) && rest[1..].starts_with([' ', '\t']),
    }
}

fn split_line(text: &str) -> (&str, &str) {
    text.split_at(text.find('\n').map_or(text.len(), |i| i + 1))
}

/// Length of the text up to and including the line that closes the fence.
fn fence_end(text: &str, ch: u8, len: usize) -> usize {
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        at += line.len();
        if closes_fence(line.trim_start(), ch, len) {
            break;
        }
    }
    at
}

#[cfg(test)]
mod tests;
