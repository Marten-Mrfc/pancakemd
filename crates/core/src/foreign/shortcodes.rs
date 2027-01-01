//! Tags of Hugo and Jekyll, such as `{{< ref "page.md" >}}` and `{% link page.md %}`.

use super::callout::{balanced, capitalized, fenced};
use super::{Writer, split_line};
use crate::route;

/// Kinds of asides that themes of Hugo have as a tag of their own.
const ASIDES: [&str; 9] = [
    "note",
    "tip",
    "info",
    "warning",
    "caution",
    "danger",
    "important",
    "success",
    "error",
];
/// Tags that take the kind of aside from their first word or an attribute.
const NAMED: [&str; 5] = ["hint", "notice", "callout", "admonition", "alert"];
const DETAILS: [&str; 4] = ["details", "expand", "collapse", "accordion-item"];

struct Tag<'t> {
    name: &'t str,
    /// Words and `name="value"` pairs. A word has an empty name.
    values: Vec<(&'t str, &'t str)>,
    closes: bool,
    len: usize,
}

impl<'t> Tag<'t> {
    fn named(&self, names: &[&str]) -> Option<&'t str> {
        let found = self.values.iter().find(|(name, _)| names.contains(name));
        found.map(|(_, value)| *value).filter(|value| !value.is_empty())
    }

    fn word(&self, index: usize) -> Option<&'t str> {
        self.values
            .iter()
            .filter(|(name, _)| name.is_empty())
            .nth(index)
            .map(|(_, value)| *value)
    }
}

/// The tag of Hugo that a text starts with.
fn tag(text: &str) -> Option<Tag<'_>> {
    let rest = text.strip_prefix("{{")?;
    let (inner, end) = match rest.as_bytes().first()? {
        b'<' => (&rest[1..], ">}}"),
        b'%' => (&rest[1..], "%}}"),
        _ => return None,
    };
    let len = inner.find(end)?;
    let inner = inner[..len].trim().trim_end_matches('/').trim_end();
    let closes = inner.starts_with('/');
    let inner = inner.trim_start_matches('/').trim_start();
    let split = inner.find(char::is_whitespace).unwrap_or(inner.len());
    let (name, rest) = inner.split_at(split);
    let is_name = |c: char| c.is_alphanumeric() || matches!(c, '-' | '_' | '/' | '.');
    (!name.is_empty() && name.chars().all(is_name)).then(|| Tag {
        name,
        values: values(rest),
        closes,
        len: len + 6,
    })
}

fn values(text: &str) -> Vec<(&str, &str)> {
    let mut found = Vec::new();
    let mut rest = text.trim_start();
    while !rest.is_empty() {
        let name_end = rest.find(|c: char| c == '=' || c.is_whitespace() || matches!(c, '"' | '`'));
        let (name, value) = match name_end {
            Some(end) if rest[end..].starts_with('=') => (&rest[..end], rest[end + 1..].trim_start()),
            _ => ("", rest),
        };
        let quote = value.chars().next().filter(|c| matches!(c, '"' | '`' | '\''));
        let (value, after) = match quote {
            Some(quote) => value[1..].split_once(quote).unwrap_or((&value[1..], "")),
            None => value.split_at(value.find(char::is_whitespace).unwrap_or(value.len())),
        };
        found.push((name, value));
        rest = after.trim_start();
    }
    found
}

/// The text up to the tag that closes this one, and how much it was with that tag.
fn until_closed<'t>(text: &'t str, name: &str) -> Option<(&'t str, usize)> {
    let mut depth = 0;
    let mut at = 0;
    while let Some(found) = text[at..].find("{{").map(|i| at + i) {
        at = found + 2;
        let Some(tag) = tag(&text[found..]).filter(|tag| tag.name == name) else {
            continue;
        };
        if !tag.closes {
            depth += 1;
        } else if depth == 0 {
            return Some((&text[..found], found + tag.len));
        } else {
            depth -= 1;
        }
    }
    None
}

/// The Liquid tag that a text starts with, `{% name words %}`, and how long it is.
fn liquid(text: &str) -> Option<(&str, &str, usize)> {
    let inner = text.strip_prefix("{%")?;
    let end = inner.find("%}")?;
    let inner = inner[..end].trim_matches('-').trim();
    let (name, rest) = inner.split_once(char::is_whitespace).unwrap_or((inner, ""));
    Some((name, rest.trim(), end + 4))
}

/// A tag inside a line that stands for an address or a word.
pub(super) fn inline_at(text: &str) -> Option<(String, usize)> {
    if let Some((name, rest, len)) = liquid(text) {
        return match name {
            "link" => Some((format!("/{}", rest.trim_start_matches('/')), len)),
            "raw" | "endraw" => Some((String::new(), len)),
            _ => None,
        };
    }
    if let Some(comment) = text.strip_prefix("{{/*") {
        return comment.find("*/}}").map(|end| (String::new(), end + 8));
    }
    if let Some(tag) = tag(text) {
        let shown = match tag.name {
            "kbd" => return Some((format!("<kbd>{}</kbd>", tag.word(0)?), tag.len)),
            "pagebreak" => return Some((String::new(), tag.len)),
            "ref" | "relref" => tag.named(&["path"]).or_else(|| tag.word(0))?,
            _ if tag.closes => return None,
            "heading" => return Some((heading(tag.word(0)?), tag.len)),
            _ => tag.named(&["text"])?,
        };
        return Some((shown.to_string(), tag.len));
    }
    let end = text.find("}}")?;
    let inner = text[..end].strip_prefix("{{")?.trim();
    if matches!(inner, "site.baseurl" | "site.url" | "site.github.url") {
        return Some((String::new(), end + 2));
    }
    let (value, filter) = inner.split_once('|')?;
    let filter = filter.trim();
    let is_address = ["relative_url", "absolute_url", "prepend: site.baseurl"]
        .iter()
        .any(|known| filter.starts_with(known));
    let value = value.trim();
    let quote = value.chars().next().filter(|c| matches!(c, '"' | '\''))?;
    let value = value.strip_prefix(quote)?.strip_suffix(quote)?;
    is_address.then(|| (value.to_string(), end + 2))
}

/// Headings that the documentation of Kubernetes and projects like it name by a word.
fn heading(name: &str) -> String {
    match name {
        "prerequisites" => "Before you begin".into(),
        "whatsnext" => "What's next".into(),
        "cleanup" => "Cleaning up".into(),
        name => capitalized(name),
    }
}

/// `{{</* note */>}}` in code is how Hugo shows a tag without running it.
pub(super) fn shown_tags(code: &str) -> Option<String> {
    code.contains("*/").then(|| {
        [("{{</*", "{{<"), ("*/>}}", ">}}"), ("{{%/*", "{{%"), ("*/%}}", "%}}")]
            .iter()
            .fold(code.to_string(), |code, (hidden, shown)| code.replace(hidden, shown))
    })
}

impl Writer<'_> {
    /// Writes the block of Hugo or Jekyll that the text starts with. Returns how much of the text it was.
    pub(super) fn tagged(&self, text: &str, space: &str, out: &mut String) -> Option<usize> {
        let (first, rest) = split_line(text);
        let line = first.trim();
        if !line.starts_with('{') {
            return None;
        }
        if let Some((name, words, len)) = liquid(line) {
            if name != "highlight" || len != line.len() {
                return None;
            }
            let end = rest.find("{% endhighlight")?;
            let numbers = if words.contains("linenos") {
                " showLineNumbers"
            } else {
                ""
            };
            let lang = words.split_whitespace().next().unwrap_or("txt");
            code(&format!("{lang}{numbers}"), &rest[..end], space, out);
            return Some(first.len() + end + split_line(&rest[end..]).0.len());
        }
        let start = text.len() - text.trim_start().len();
        let tag = tag(&text[start..])?;
        let below = &text[start + tag.len..];
        let before = start + tag.len;
        if !split_line(below).0.trim().is_empty() && !below.starts_with("{{") {
            let closed = until_closed(below, tag.name)?;
            if !split_line(&below[closed.1..]).0.trim().is_empty() {
                return None;
            }
        }
        match tag.name {
            "figure" | "img" if tag.named(&["src"]).is_some() => {
                let src = tag.named(&["src"])?;
                let caption = tag.named(&["caption", "title"]).unwrap_or_default().replace('"', "'");
                let alt = tag.named(&["alt"]).unwrap_or(&caption);
                let title = if caption.is_empty() {
                    String::new()
                } else {
                    format!(" \"{caption}\"")
                };
                let width = tag.named(&["width"]).map(|width| width.trim_end_matches("px"));
                let width = width.filter(|width| width.bytes().all(|b| b.is_ascii_digit()));
                let width = width.map(|width| format!("{{width={width}}}")).unwrap_or_default();
                out.push_str(&format!("{space}![{}](<{src}>{title}){width}\n", balanced(alt)));
                return Some(before + split_line(below).0.len());
            }
            "include" if tag.word(0).is_some_and(route::is_markdown) => {
                let file = super::book::from_here(tag.word(0)?);
                out.push_str(&format!("{space}::include{{file=\"{file}\"}}\n"));
                return Some(before + split_line(below).0.len());
            }
            "video" => {
                let address = tag.word(0).or_else(|| tag.named(&["src"]))?;
                let alt = tag.named(&["title"]).unwrap_or("Video");
                out.push_str(&format!("{space}<VideoPlayer src=\"{address}\" alt=\"{alt}\" />\n"));
                return Some(before + split_line(below).0.len());
            }
            "youtube" | "vimeo" => {
                let id = tag.named(&["id"]).or_else(|| tag.word(0))?;
                let address = match tag.name {
                    "vimeo" => format!("https://vimeo.com/{id}"),
                    _ => format!("https://www.youtube.com/watch?v={id}"),
                };
                let alt = tag.named(&["title"]).unwrap_or("Video");
                out.push_str(&format!("{space}<VideoPlayer src=\"{address}\" alt=\"{alt}\" />\n"));
                return Some(before + split_line(below).0.len());
            }
            "gist" => {
                let (user, id) = (tag.word(0)?, tag.word(1)?);
                out.push_str(&format!("{space}<https://gist.github.com/{user}/{id}>\n"));
                return Some(before + split_line(below).0.len());
            }
            _ if tag.closes => return None,
            _ => {}
        }
        let (body, taken) = until_closed(below, tag.name)?;
        let used = before + taken + split_line(&below[taken..]).0.len();
        if tag.name == "comment" {
            return Some(used);
        }
        let kind = if ASIDES.contains(&tag.name) {
            Some(tag.name.to_string())
        } else {
            let known = |word: &&str| word.bytes().all(|b| b.is_ascii_alphabetic());
            NAMED.contains(&tag.name).then(|| {
                let own = tag.named(&["type", "color", "style", "context"]);
                let own = own
                    .or_else(|| tag.word(0).filter(known))
                    .unwrap_or("note")
                    .to_lowercase();
                if own == "primary" { "note".into() } else { own }
            })
        };
        if let Some(kind) = kind {
            let second = tag
                .word(1)
                .or_else(|| tag.word(0).filter(|_| ASIDES.contains(&tag.name)));
            let title = tag.named(&["title", "heading", "header"]).or(second);
            self.aside(&kind, title, "", body.trim_matches('\n'), space, out);
            out.push('\n');
            return Some(used);
        }
        let mut inner = String::new();
        if tag.name == "highlight" {
            let options = tag.word(1).or_else(|| tag.named(&["options"])).unwrap_or_default();
            let lang = tag.word(0).or_else(|| tag.named(&["lang"])).unwrap_or("txt");
            code(
                &format!("{lang}{}", highlighted(options)),
                body.trim_start_matches('\n'),
                space,
                out,
            );
        } else if DETAILS.contains(&tag.name) {
            self.blocks(body, &mut inner);
            let title = tag.named(&["title", "summary", "label"]).or_else(|| tag.word(0));
            let title = title.map_or_else(|| "Details".to_string(), balanced);
            fenced(&format!("details[{title}]"), inner.trim_start_matches('\n'), space, out);
        } else if let Some(tabs) = self.tabs_in(&tag, body) {
            fenced("tabs", &tabs, space, out);
        } else {
            self.blocks(body.trim_matches('\n'), &mut inner);
            out.push('\n');
            out.push_str(&inner);
            out.push('\n');
        }
        out.push('\n');
        Some(used)
    }

    /// The tabs between the tags of `{{< tabs >}}` or `{{< tabpane >}}`.
    fn tabs_in(&self, tag: &Tag, body: &str) -> Option<String> {
        if !matches!(tag.name, "tabs" | "tabpane") {
            return None;
        }
        let mut names = tag.named(&["items"]).unwrap_or_default().split(',');
        let mut out = String::new();
        let mut at = 0;
        while let Some(found) = body[at..].find("{{").map(|i| at + i) {
            at = found + 2;
            let Some(tab) = self::tag(&body[found..]).filter(|tab| tab.name == "tab" && !tab.closes) else {
                continue;
            };
            let listed = names.next().map(str::trim).filter(|name| !name.is_empty());
            let name = tab
                .named(&["name", "header", "title", "text", "label"])
                .or_else(|| tab.word(0))
                .or(listed)?;
            let from = found + tab.len;
            let (inside, used) = until_closed(&body[from..], "tab")?;
            let mut inner = String::new();
            match tab.named(&["lang", "codelang"]).filter(|_| !inside.contains("```")) {
                Some(lang) => code(lang, inside.trim_start_matches('\n'), "", &mut inner),
                None => self.blocks(inside.trim_start_matches('\n'), &mut inner),
            }
            fenced(
                &format!("tab[{}]", balanced(&capitalized_code(name))),
                &inner,
                "",
                &mut out,
            );
            at = from + used;
        }
        (!out.is_empty()).then_some(out)
    }
}

/// A name as it is, or with a capital when it has none and is a plain word.
fn capitalized_code(name: &str) -> String {
    match name.bytes().all(|b| b.is_ascii_lowercase()) && name.len() > 3 {
        true => capitalized(name),
        false => name.to_string(),
    }
}

/// Options of `highlight`, such as `linenos=inline, hl_Lines=1 3-4`, as PancakeMD writes them.
fn highlighted(options: &str) -> String {
    let options: Vec<(String, &str)> = options
        .split(',')
        .filter_map(|option| option.split_once('='))
        .map(|(name, value)| (name.trim().to_ascii_lowercase(), value.trim()))
        .collect();
    let value = |name: &str| options.iter().find(|(known, _)| known == name).map(|(_, value)| *value);
    let lines = value("hl_lines").map(|lines| lines.split_whitespace().collect::<Vec<_>>().join(","));
    let numbers = value("linenos").is_some_and(|value| value != "false");
    format!(
        "{}{}{}",
        lines.map(|lines| format!(" {{{lines}}}")).unwrap_or_default(),
        if numbers { " showLineNumbers" } else { "" },
        value("linenostart")
            .map(|start| format!(" startLine={start}"))
            .unwrap_or_default()
    )
}

fn code(info: &str, text: &str, space: &str, out: &mut String) {
    out.push_str(&format!("{space}````{info}\n"));
    for line in text.trim_end().lines() {
        out.push_str(&format!("{space}{line}\n"));
    }
    out.push_str(&format!("{space}````\n"));
}
