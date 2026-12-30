//! What DocFX and Microsoft Learn add to Markdown: `:::image source="a.png":::`, `[!INCLUDE [a](a.md)]`, code from
//! files, tabs written as headings and `<xref:Name>`.

use super::callout::{balanced, fenced};
use super::labels::title_of;
use super::names::{Found, relative};
use super::{book, split_line};
use crate::code::files;
use crate::content::Content;
use crate::directive::{closes_fence, opens_fence};
use crate::frontmatter;
use crate::plain::code_spans;
use crate::route;

const MARKS: [&str; 9] = [
    ":::image",
    ":::code",
    ":::moniker",
    ":::zone",
    ":::row",
    ":::no-loc",
    "[!INCLUDE",
    "[!code",
    "(#tab/",
];
const LEARN: &str = "(https://learn.microsoft.com/";
const API: &str = "https://learn.microsoft.com/dotnet/api/";
/// How deep one part may take in another inside of a line.
const DEPTH: usize = 4;

pub(super) fn is_used(body: &str, content: &Content) -> bool {
    MARKS.iter().any(|mark| body.contains(mark))
        || body.contains("[!div")
        || body.contains("](~/")
        || body.contains("]: ~/")
        || (body.contains("](/") || body.contains("]: /") || body.contains("xref:")) && !content.docfx().is_empty()
        || body.contains("[!include")
}

struct Page<'p> {
    source: &'p str,
    content: &'p Content,
    /// Whether text for older versions goes away, because the page has it for the newest one as well.
    is_newest: bool,
    /// Whether this is a part of Microsoft Learn, where `/azure/` leads to another part.
    is_learn: bool,
}

pub(super) fn plain(body: &str, source: &str, content: &Content) -> String {
    let settings = content.docfx();
    let page = Page {
        source,
        content,
        is_learn: ["learn.microsoft.com", "docs.microsoft.com", "\"uhfHeaderId\""]
            .iter()
            .any(|mark| settings.contains(mark)),
        is_newest: body.lines().filter_map(moniker).any(is_open),
    };
    let mut out = String::with_capacity(body.len() + 256);
    page.write(body, &mut out);
    out
}

/// The inside of `:::name attributes:::`.
fn block(line: &str) -> Option<&str> {
    let rest = line.trim().strip_prefix(":::")?;
    Some(rest.strip_suffix(":::").unwrap_or(rest).trim())
}

fn attribute<'t>(text: &'t str, name: &str) -> Option<&'t str> {
    let at = text.find(&format!(" {name}=\""))? + name.len() + 3;
    text[at..].split('"').next()
}

fn moniker(line: &str) -> Option<&str> {
    attribute(block(line).filter(|head| head.starts_with("moniker "))?, "range")
}

/// Whether a range of versions has no end, so that it includes the newest one.
fn is_open(range: &str) -> bool {
    range.contains(">=") && !range.contains('<')
}

/// `[!name[title](address)]`: the name, the title, the address and how long it all is.
fn command(text: &str) -> Option<(&str, &str, &str, usize)> {
    let rest = text.strip_prefix("[!")?;
    let open = rest.find('[')?;
    let (title, after) = rest[open + 1..].split_once(']')?;
    let address = after.trim_start().strip_prefix('(')?;
    let end = address.find(')')?;
    let left = address[end + 1..].trim_start().strip_prefix(']')?;
    Some((
        rest[..open].trim(),
        title,
        address[..end].trim(),
        text.len() - left.len(),
    ))
}

/// The name of a tab in `# [Name](#tab/id)`.
fn tab(line: &str) -> Option<&str> {
    let text = line.trim();
    let hashes = text.bytes().take_while(|b| *b == b'#').count();
    let (name, target) = text[hashes..].trim().strip_prefix('[')?.rsplit_once("](")?;
    (hashes > 0 && target.starts_with("#tab/")).then_some(name)
}

impl Page<'_> {
    fn write(&self, body: &str, out: &mut String) {
        let mut rest = body;
        let mut fence = None;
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
            if fence.is_some() {
                out.push_str(line);
                continue;
            }
            let space = &line[..line.len() - line.trim_start().len()];
            if let Some(head) = block(line).filter(|head| !head.is_empty())
                && let Some(used) = self.block(head, space, after, out)
            {
                rest = &after[used..];
                continue;
            }
            if tab(line).is_some() {
                let used = self.tabs(&body[body.len() - after.len() - line.len()..], space, out);
                rest = &body[body.len() - after.len() - line.len() + used..];
                continue;
            }
            if text.starts_with('>') && text.contains("[!div") {
                out.push_str(space);
                out.push_str(">\n");
                continue;
            }
            if let Some((name, title, address, len)) = command(text)
                && len == text.len()
                && self.command(name, title, address, space, out)
            {
                continue;
            }
            self.line(line, 0, out);
        }
    }

    /// Writes what a line with colons stands for. Returns how much of the text below it belongs to it.
    fn block(&self, head: &str, space: &str, after: &str, out: &mut String) -> Option<usize> {
        match head.split_whitespace().next()? {
            "moniker" => {
                out.push('\n');
                let is_old = self.is_newest && !attribute(head, "range").is_some_and(is_open);
                let end = is_old.then(|| until_end(after, "moniker-end"));
                Some(end.unwrap_or(0))
            }
            "moniker-end" | "zone" | "zone-end" | "row" | "row-end" | "column" | "column-end" | "image-end" => {
                out.push('\n');
                Some(0)
            }
            "image" => {
                let source = self.address(attribute(head, "source")?);
                let alt = attribute(head, "alt-text").unwrap_or_default();
                out.push_str(&format!("{space}![{}](<{source}>)\n", balanced(alt)));
                let is_long = attribute(head, "type") == Some("complex");
                Some(if is_long { until_end(after, "image-end") } else { 0 })
            }
            "code" => {
                let source = attribute(head, "source")?;
                let part = attribute(head, "id").or_else(|| attribute(head, "range"));
                let marked = attribute(head, "highlight");
                self.code(attribute(head, "language"), "", source, part, marked, space, out);
                Some(0)
            }
            _ => None,
        }
    }

    fn command(&self, name: &str, title: &str, address: &str, space: &str, out: &mut String) -> bool {
        if name.eq_ignore_ascii_case("include") {
            let file = self.address(address);
            out.push_str(&format!("{space}::include{{file=\"{}\"}}\n", book::from_here(&file)));
            return true;
        }
        let Some(lang) = name.strip_prefix("code") else {
            return false;
        };
        let (file, query) = address.split_once(['?', '#']).unwrap_or((address, ""));
        let option = |wanted: &str| {
            query
                .split('&')
                .filter_map(|pair| pair.split_once('='))
                .find(|(name, _)| *name == wanted)
                .map(|(_, value)| value)
        };
        let part = option("name").or_else(|| option("range"));
        let part = part.or_else(|| Some(query).filter(|query| !query.is_empty() && !query.contains('=')));
        let lang = lang.strip_prefix('-');
        self.code(lang, title, file, part, option("highlight"), space, out);
        true
    }

    #[allow(clippy::too_many_arguments)]
    fn code(
        &self,
        lang: Option<&str>,
        title: &str,
        source: &str,
        part: Option<&str>,
        marked: Option<&str>,
        space: &str,
        out: &mut String,
    ) {
        let file = book::from_here(&self.address(source));
        let path = files::resolve(
            if file.starts_with('/') {
                ""
            } else {
                route::parent_dir(self.source)
            },
            file.trim_start_matches('/'),
        );
        let name = file.rsplit('/').next().unwrap_or(&file);
        if files::read(self.content, &path).is_none() {
            out.push_str(&format!("{space}`{name}`\n"));
            return;
        }
        let part = part.map_or(String::new(), |part| format!("#{}", lines(part)));
        let extension = name.rsplit_once('.').map_or("txt", |(_, end)| end);
        let lang = lang.unwrap_or(extension).to_ascii_lowercase();
        let title = match title.trim() {
            "" => String::new(),
            title if title.eq_ignore_ascii_case("main") => String::new(),
            title => format!(" title=\"{}\"", title.replace('"', "'")),
        };
        let marked = marked.map_or(String::new(), |lines| format!(" {{{lines}}}"));
        out.push_str(&format!(
            "{space}```{lang} file=\"{file}{part}\"{title}{marked}\n{space}```\n"
        ));
    }

    /// `~/` is the folder with the settings. Everything else is an address like any other.
    fn address(&self, written: &str) -> String {
        match written.strip_prefix("~/") {
            Some(rest) => format!("/{rest}"),
            None => written.to_string(),
        }
    }

    /// Headings that are tabs, up to a line across the page or the next heading.
    fn tabs(&self, text: &str, space: &str, out: &mut String) -> usize {
        let mut tabs = String::new();
        let mut at = 0;
        while let Some(name) = tab(split_line(&text[at..]).0) {
            at += split_line(&text[at..]).0.len();
            let len = self.until_next(&text[at..]);
            let mut inner = String::new();
            self.write(&text[at..at + len], &mut inner);
            let name = name.split(" and ").next().filter(|_| name.len() > 60).unwrap_or(name);
            fenced(
                &format!("tab[{}]", balanced(name)),
                inner.trim_matches('\n'),
                "",
                &mut tabs,
            );
            at += len;
        }
        let line = split_line(&text[at..]).0;
        if matches!(line.trim(), "---" | "***" | "* * *" | "- - -") {
            at += line.len();
        }
        fenced("tabs", &tabs, space, out);
        out.push('\n');
        at
    }

    fn until_next(&self, text: &str) -> usize {
        let mut fence = None;
        let mut at = 0;
        for line in text.split_inclusive('\n') {
            let trimmed = line.trim();
            if let Some((ch, len)) = fence {
                fence = fence.filter(|_| !closes_fence(trimmed, ch, len));
            } else {
                fence = opens_fence(trimmed);
                let is_end = matches!(trimmed, "---" | "***" | "* * *" | "- - -");
                if is_end || line.starts_with("# ") || line.starts_with("## ") || tab(line).is_some() {
                    return at;
                }
            }
            at += line.len();
        }
        at
    }

    fn line(&self, line: &str, depth: usize, out: &mut String) {
        if let Some((name, address)) = line.split_once("]: ").filter(|_| line.trim_start().starts_with('[')) {
            let mut place = String::new();
            let address = format!("({address}");
            let used = self
                .reference(&address, &mut place)
                .or_else(|| self.word(&address, &mut place));
            if let Some(used) = used {
                out.push_str(&format!(
                    "{name}]: {}{}",
                    place.trim_start_matches('('),
                    &address[used..]
                ));
                return;
            }
        }
        let has_mark = ["[!", "xref:", ":::", "~/"].iter().any(|mark| line.contains(mark));
        if !has_mark && !(self.is_learn && line.contains("](/")) {
            out.push_str(line);
            return;
        }
        for (part, is_code) in code_spans(line) {
            if is_code {
                out.push_str(part);
                continue;
            }
            let mut rest = part;
            while let Some(at) = rest.find(['[', '<', '(', ':']) {
                out.push_str(&rest[..at]);
                rest = &rest[at..];
                let used = self
                    .included(rest, depth, out)
                    .or_else(|| self.reference(rest, out))
                    .or_else(|| self.word(rest, out));
                let len = used.unwrap_or_else(|| {
                    out.push_str(&rest[..1]);
                    1
                });
                rest = &rest[len..];
            }
            out.push_str(rest);
        }
    }

    /// The text of another file in the middle of a line.
    fn included(&self, text: &str, depth: usize, out: &mut String) -> Option<usize> {
        let (name, _, address, len) = command(text)?;
        if !name.eq_ignore_ascii_case("include") || depth > DEPTH {
            return None;
        }
        let address = self.address(address);
        let folder = if address.starts_with('/') {
            ""
        } else {
            route::parent_dir(self.source)
        };
        let file = files::read(self.content, &files::resolve(folder, address.trim_start_matches('/')))?;
        let words = frontmatter::body(&file)
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        self.line(&words, depth + 1, out);
        Some(len)
    }

    /// `:::no-loc text="Name":::`, and `~/` in the address of a link.
    fn word(&self, text: &str, out: &mut String) -> Option<usize> {
        if let Some(rest) = text.strip_prefix("(~/") {
            out.push_str(&format!("({}", self.address("~/")));
            return Some(text.len() - rest.len());
        }
        if let Some(rest) = text.strip_prefix("(/").filter(|_| self.is_learn) {
            let first = rest
                .split(|c: char| matches!(c, '/' | ')' | '#' | '?') || c.is_whitespace())
                .next()?;
            let is_here = self.content.dir.join(first).exists();
            let end = rest
                .find(|c: char| matches!(c, ')' | '#' | '?') || c.is_whitespace())
                .unwrap_or(rest.len());
            if let Some(file) = self.published(&rest[..end]) {
                self.content.names().used_by(self.source);
                out.push_str(&format!("({}", relative(self.source, &file)));
                return Some(end + 1);
            }
            let start = if is_here || first.is_empty() { "(/" } else { LEARN };
            out.push_str(start);
            return Some(2);
        }
        let rest = text.strip_prefix(":::no-loc")?;
        let end = rest.find(":::")?;
        out.push_str(attribute(&rest[..end], "text")?);
        Some(":::no-loc".len() + end + 3)
    }

    /// The page at an address of Microsoft Learn, by where `docfx.json` says that folders go. The first part of the
    /// address is the name of the whole. A page for several versions is taken from the one of the page with the link.
    fn published(&self, address: &str) -> Option<String> {
        let (_, inside) = address.trim_end_matches('/').split_once('/')?;
        let settings: serde_json::Value = serde_json::from_str(self.content.docfx()).ok()?;
        let places = settings["build"]["content"].as_array()?.iter().filter_map(|place| {
            let folder = place["src"].as_str()?.trim_matches('/');
            let rest = inside.strip_prefix(place["dest"].as_str()?)?.strip_prefix('/')?;
            Some((folder, format!("{folder}/{rest}")))
        });
        let mut places: Vec<(&str, String)> = places.collect();
        places.sort_by_key(|(folder, _)| !self.source.starts_with(folder));
        places
            .iter()
            .find_map(|(_, path)| match self.content.names().exact(path)? {
                Found::File(file) if route::is_page(&file) => Some(file),
                _ => None,
            })
    }

    /// `<xref:Name>` and `(xref:Name)`, which lead to a page or to the reference of .NET.
    fn reference(&self, text: &str, out: &mut String) -> Option<usize> {
        let is_link = text.starts_with("(xref:");
        let inner = text.strip_prefix("<xref:").or_else(|| text.strip_prefix("(xref:"))?;
        let mut open = 0;
        let end = inner.find(|c: char| {
            open += i32::from(c == '(') - i32::from(c == ')' && open > 0);
            (is_link && c == ')' && open == 0) || !is_link && c == '>'
        })?;
        let (name, query) = inner[..end].split_once('?').unwrap_or((&inner[..end], ""));
        let (name, anchor) = name.split_once('#').unwrap_or((name, ""));
        let name = crate::links::decode(name);
        let anchor = if anchor.is_empty() {
            String::new()
        } else {
            format!("#{anchor}")
        };
        let len = 6 + end + 1;
        self.content.names().used_by(self.source);
        let names = self.content.names();
        if let Some(file) = names.with_id(&name, self.content) {
            let address = super::names::relative(self.source, &file);
            let label = if is_link {
                String::new()
            } else {
                format!("[{}]", title_of(&file, self.content))
            };
            out.push_str(&format!("{label}({address}{anchor})"));
            return Some(len);
        }
        let clean = name.split('(').next().unwrap_or(&name).trim_end_matches('*');
        let is_dotnet = clean.starts_with("System.") || clean.starts_with("Microsoft.");
        let address = format!("{API}{}", clean.to_lowercase().replace('`', "-"));
        let shown = shown_name(clean, query);
        match (is_link, is_dotnet) {
            (true, true) => out.push_str(&format!("({address})")),
            (true, false) => out.push_str("()"),
            (false, true) => out.push_str(&format!("[`{shown}`]({address})")),
            (false, false) => out.push_str(&format!("`{shown}`")),
        }
        Some(len)
    }
}

/// The last part of the name of a type or member, or more of it when the link asks for that.
fn shown_name(name: &str, query: &str) -> String {
    let name = name.split('`').next().unwrap_or(name);
    let count = match query.strip_prefix("displayProperty=") {
        Some("fullName") => usize::MAX,
        Some("nameWithType") => 2,
        _ => 1,
    };
    let mut parts: Vec<&str> = name.rsplit('.').take(count).collect();
    parts.reverse();
    parts.join(".")
}

/// `1-5,8` becomes the lines from the first to the last, because code from a file is one piece.
fn lines(part: &str) -> String {
    if !part
        .bytes()
        .all(|b| b.is_ascii_digit() || matches!(b, b'-' | b',' | b' '))
    {
        return part.to_string();
    }
    let first = part.split(['-', ',']).next().unwrap_or(part).trim();
    let last = part.rsplit(['-', ',']).next().unwrap_or(part).trim();
    format!("{first}-{}", if last.is_empty() { "end" } else { last })
}

/// How much text there is up to and including the line that ends a block.
fn until_end(text: &str, name: &str) -> usize {
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        at += line.len();
        if block(line) == Some(name) {
            return at;
        }
    }
    0
}
