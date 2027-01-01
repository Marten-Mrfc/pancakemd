//! Blocks of MkDocs, GitBook, docsify and Quarto.

use super::callout::{fenced, kind_of};
use super::{Writer, split_line};

/// The lines below a block that are indented four more than it, without that indentation, and how much text that was.
fn indented(text: &str, indent: usize) -> (String, usize) {
    let mut out = String::new();
    let (mut at, mut end) = (0, 0);
    let mut kept = 0;
    for line in text.split_inclusive('\n') {
        at += line.len();
        if line.trim().is_empty() {
            out.push('\n');
            continue;
        }
        let depth: usize = line
            .bytes()
            .take_while(|b| matches!(b, b' ' | b'\t'))
            .map(|b| if b == b'\t' { 4 } else { 1 })
            .sum();
        if depth < indent + 4 {
            break;
        }
        let cut = line
            .bytes()
            .scan(0, |width, b| {
                *width += if b == b'\t' { 4 } else { 1 };
                Some(*width)
            })
            .take_while(|width| *width <= indent + 4)
            .count();
        out.push_str(&line[cut..]);
        (end, kept) = (at, out.len());
    }
    out.truncate(kept);
    (out, end)
}

/// `note "A title"` with the quotes, or `note` alone.
fn kind_and_title(text: &str) -> Option<(String, Option<&str>)> {
    let (kinds, title) = match text.split_once('"') {
        Some((kinds, title)) => (kinds, Some(title.trim_end().strip_suffix('"')?)),
        None => (text, None),
    };
    let mut words = kinds.split_whitespace();
    let kind = words.next()?;
    let is_name = words.all(|word| ["inline", "end", "annotate"].contains(&word))
        && kind.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    is_name.then(|| (kind.to_ascii_lowercase(), title))
}

/// The value of an attribute such as `style="info"`.
fn attribute<'t>(text: &'t str, name: &str) -> Option<&'t str> {
    let at = text.find(&format!("{name}=\""))? + name.len() + 2;
    text[at..].split('"').next()
}

/// The title and line numbers that GitBook writes around a code block go behind its language.
fn with_options(tag: &str, body: &str) -> String {
    let title = attribute(tag, "title").map_or(String::new(), |title| format!(" title=\"{title}\""));
    let numbers = match attribute(tag, "lineNumbers") {
        Some("true") => " showLineNumbers",
        _ => "",
    };
    let Some(at) = body.find("```") else {
        return body.to_string();
    };
    let end = body[at..].find('\n').map_or(body.len(), |line| at + line);
    format!("{}{title}{numbers}{}", body[..end].trim_end(), &body[end..])
}

impl Writer<'_> {
    /// Writes the block that the text starts with. Returns how much of the text it was.
    pub(super) fn foreign_block(&self, text: &str, indent: usize, out: &mut String) -> Option<usize> {
        let (first, rest) = split_line(text);
        let line = first.trim();
        let space = &first[..indent];
        let taken = match line.as_bytes().first()? {
            b'!' | b'?' if line.as_bytes().get(1) == Some(&b'>') => self.hint(line, rest, space, out)?,
            b'!' | b'?' => self.admonition(line, rest, space, out)?,
            b'=' => return self.tabs(text, space, out),
            b'/' => self.slashes(line, rest, space, out)?,
            b'{' => self.gitbook(line, rest, space, out)?,
            b'[' if is_toc(line) => {
                out.push('\n');
                0
            }
            b':' => match self.quarto(line, rest, space, out) {
                Some(taken) => taken,
                None => self.named_tabs(line, rest, space, out)?,
            },
            _ => return None,
        };
        Some(first.len() + taken)
    }

    /// `!> text` is a warning in docsify, and `?> text` a tip.
    fn hint(&self, line: &str, rest: &str, space: &str, out: &mut String) -> Option<usize> {
        let mut body = format!("{}\n", line[2..].trim());
        let mut taken = 0;
        for line in rest.split_inclusive('\n').take_while(|line| !line.trim().is_empty()) {
            body.push_str(line);
            taken += line.len();
        }
        let kind = if line.starts_with('!') { "warning" } else { "tip" };
        self.aside(kind, None, "", &body, space, out);
        Some(taken)
    }

    /// `!!! note "Title"`, and `???` for one that opens with a click.
    fn admonition(&self, line: &str, rest: &str, space: &str, out: &mut String) -> Option<usize> {
        let options = ["!!! ", "???+ ", "??? "]
            .into_iter()
            .zip(["", "{open}", "{collapsible}"]);
        let (head, options) = options
            .into_iter()
            .find_map(|(mark, options)| Some((line.strip_prefix(mark)?, options)))?;
        let (kind, title) = kind_and_title(head)?;
        let (body, taken) = indented(rest, space.len());
        self.aside(&kind, title, options, &body, space, out);
        Some(taken)
    }

    /// `/// note | Title` until `///`.
    fn slashes(&self, line: &str, rest: &str, space: &str, out: &mut String) -> Option<usize> {
        let head = line.strip_prefix("/// ")?;
        let (kind, title) = match head.split_once('|') {
            Some((kind, title)) => (kind.trim(), Some(title.trim())),
            None => (head.trim(), None),
        };
        if kind.is_empty() || kind.contains(' ') {
            return None;
        }
        let (body, taken) = until(rest, |line| line == "///")?;
        self.aside(&kind.to_ascii_lowercase(), title, "", body, space, out);
        Some(taken)
    }

    /// `{% hint style="info" %}` and the other blocks of GitBook. The ones that only draw something go away.
    fn gitbook(&self, line: &str, rest: &str, space: &str, out: &mut String) -> Option<usize> {
        let tag = line.strip_prefix("{%")?.strip_suffix("%}")?.trim();
        let name = tag.split_whitespace().next()?;
        match name {
            "hint" => {
                let (body, taken) = until(rest, |line| line.starts_with("{% endhint"))?;
                let kind = attribute(tag, "style").unwrap_or("info");
                self.aside(kind, None, "", body, space, out);
                Some(taken)
            }
            "tabs" => {
                let (body, taken) = until(rest, |line| line.starts_with("{% endtabs"))?;
                let mut tabs = String::new();
                let mut left = body;
                while !left.is_empty() {
                    let (first, after) = split_line(left);
                    let title = first
                        .trim()
                        .strip_prefix("{% tab ")
                        .and_then(|tag| attribute(tag, "title"));
                    left = after;
                    let Some(title) = title else { continue };
                    let (inside, used) = until(after, |line| line.starts_with("{% endtab "))?;
                    left = &after[used..];
                    let mut inner = String::new();
                    self.blocks(inside, &mut inner);
                    fenced(&format!("tab[{title}]"), &inner, "", &mut tabs);
                }
                fenced("tabs", &tabs, space, out);
                Some(taken)
            }
            "embed" => {
                let url = attribute(tag, "url")?;
                match ["youtu.be/", "youtube.com/", "vimeo.com/"]
                    .iter()
                    .any(|site| url.contains(site))
                {
                    true => out.push_str(&format!("{space}<VideoPlayer src=\"{url}\" alt=\"Video\" />\n")),
                    false => out.push_str(&format!("{space}<{url}>\n")),
                }
                Some(0)
            }
            "stepper" => {
                let (body, taken) = until(rest, |line| line.starts_with("{% endstepper"))?;
                let mut inner = String::new();
                self.blocks(body, &mut inner);
                fenced("steps", &inner, space, out);
                Some(taken)
            }
            "columns" => {
                let (body, taken) = until(rest, |line| line.starts_with("{% endcolumns"))?;
                let mut columns = String::new();
                let mut left = body;
                while !left.is_empty() {
                    let (first, after) = split_line(left);
                    left = after;
                    if !first.trim().starts_with("{% column") {
                        continue;
                    }
                    let (inside, used) = until(after, |line| line.starts_with("{% endcolumn"))?;
                    left = &after[used..];
                    let mut inner = String::new();
                    self.blocks(inside, &mut inner);
                    fenced("column", &inner, "", &mut columns);
                }
                fenced("columns", &columns, space, out);
                out.push('\n');
                Some(taken)
            }
            "code" => {
                let (body, taken) = until(rest, |line| line.starts_with("{% endcode"))?;
                self.blocks(&with_options(tag, body), out);
                Some(taken)
            }
            "endcode" | "content-ref" | "endcontent-ref" | "endembed" | "endstepper" | "step" | "endstep" => {
                out.push('\n');
                Some(0)
            }
            _ => None,
        }
    }

    /// `::: {.callout-note title="Title"}` until `:::`.
    fn quarto(&self, line: &str, rest: &str, space: &str, out: &mut String) -> Option<usize> {
        let head = line
            .trim_start_matches(':')
            .trim()
            .strip_prefix('{')?
            .strip_suffix('}')?;
        let kind = head
            .split_whitespace()
            .find_map(|part| part.strip_prefix(".callout-"))?;
        let colons = line.bytes().take_while(|b| *b == b':').count();
        let (body, taken) = until(rest, |line| line.len() == colons && line.bytes().all(|b| b == b':'))?;
        let options = match attribute(head, "collapse") {
            Some("true") => "{collapsible}",
            _ => "",
        };
        let (first, after) = split_line(body.trim_start_matches('\n'));
        let title = attribute(head, "title");
        let heading = first.trim_start_matches('#').trim();
        let is_titled = title.is_none() && first.starts_with('#') && !heading.is_empty();
        let (title, body) = if is_titled {
            (Some(heading), after)
        } else {
            (title, body)
        };
        self.aside(kind, title, options, body, space, out);
        Some(taken)
    }

    /// `::: tabs` with lines such as `== Name` inside, as a plugin of VitePress has it.
    fn named_tabs(&self, line: &str, rest: &str, space: &str, out: &mut String) -> Option<usize> {
        let head = line.trim_start_matches(':').trim();
        if head != "tabs" && !head.starts_with("tabs ") {
            return None;
        }
        let (body, taken) = super::colons::until_closed(rest)?;
        let mut tabs = String::new();
        for (name, text) in super::colons::tabs(body)? {
            let mut inner = String::new();
            self.blocks(text, &mut inner);
            fenced(
                &format!("tab[{}]", super::callout::balanced(name)),
                &inner,
                "",
                &mut tabs,
            );
        }
        fenced("tabs", &tabs, space, out);
        Some(taken)
    }

    pub(super) fn aside(
        &self,
        kind: &str,
        title: Option<&str>,
        options: &str,
        body: &str,
        space: &str,
        out: &mut String,
    ) {
        let (known, own) = kind_of(kind);
        let mut inner = String::with_capacity(body.len());
        self.blocks(body, &mut inner);
        let title = title.map(str::to_string).or_else(|| {
            own.map(|own| {
                if own.is_empty() {
                    super::callout::capitalized(kind)
                } else {
                    own.into()
                }
            })
        });
        let label = title
            .filter(|title| !title.is_empty())
            .map_or(String::new(), |title| format!("[{}]", super::callout::balanced(&title)));
        fenced(&format!("{known}{label}{options}"), &inner, space, out);
    }

    /// `=== "Name"` and the ones that follow it, each with its text indented.
    fn tabs(&self, text: &str, space: &str, out: &mut String) -> Option<usize> {
        let mut tabs = String::new();
        let mut at = 0;
        let mut end = 0;
        while let Some(name) = tab_name(split_line(&text[at..]).0, space.len()) {
            let start = at + split_line(&text[at..]).0.len();
            let (body, taken) = indented(&text[start..], space.len());
            let mut inner = String::new();
            self.blocks(&body, &mut inner);
            fenced(
                &format!("tab[{}]", super::callout::balanced(name)),
                &inner,
                "",
                &mut tabs,
            );
            end = start + taken;
            let after = &text[end..];
            at = end + (after.len() - after.trim_start_matches(['\n', '\r']).len());
        }
        if tabs.is_empty() {
            return None;
        }
        fenced("tabs", &tabs, space, out);
        Some(end)
    }
}

fn tab_name(line: &str, indent: usize) -> Option<&str> {
    if line.len() - line.trim_start().len() != indent {
        return None;
    }
    let rest = line.trim().strip_prefix("===")?.trim_start_matches(['!', '+']);
    let name = rest.strip_prefix(' ')?.trim();
    let quote = name.chars().next().filter(|c| matches!(c, '"' | '\''))?;
    name.strip_prefix(quote)?.strip_suffix(quote)
}

pub(super) fn is_toc(line: &str) -> bool {
    let line = line.trim();
    ["[TOC]", "[[toc]]", "[[TOC]]", "[[_TOC_]]", "[toc]"].contains(&line)
}

/// The text up to a line, and how much it was with that line.
fn until(text: &str, is_end: impl Fn(&str) -> bool) -> Option<(&str, usize)> {
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        if is_end(line.trim()) {
            return Some((&text[..at], at + line.len()));
        }
        at += line.len();
    }
    None
}
