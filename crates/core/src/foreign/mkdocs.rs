//! What MkDocs and Jekyll write inside and around text: attributes between braces, icons by the name of a set, keys
//! between `++`, grids of cards, and Markdown inside HTML.

use super::callout::{balanced, fenced, kind_of};
use super::{Writer, split_line};

/// Names of HTML that old pages write in capitals. A letter alone can also be a type, so that needs its closing tag.
const CAPITALS: [&str; 28] = [
    "A", "B", "I", "U", "P", "BR", "HR", "UL", "OL", "LI", "DL", "DT", "DD", "TR", "TD", "TH", "TT", "EM", "IMG",
    "PRE", "SUP", "SUB", "DIV", "FONT", "CODE", "TABLE", "CENTER", "STRONG",
];

/// The line with the names of such tags in small letters.
pub(super) fn small_tags(line: &str) -> Option<String> {
    let is_start = |at: usize| {
        line[at + 1..]
            .trim_start_matches('/')
            .starts_with(|c: char| c.is_ascii_uppercase())
    };
    if !line.match_indices('<').any(|(at, _)| is_start(at)) {
        return None;
    }
    let mut out = line.to_string();
    for (at, _) in line.match_indices('<').filter(|(at, _)| is_start(*at)) {
        let start = at + 1 + usize::from(line[at + 1..].starts_with('/'));
        let len = line[start..].bytes().take_while(u8::is_ascii_alphanumeric).count();
        let name = &line[start..start + len];
        let is_alone = len == 1 && !line.contains(&format!("</{name}>"));
        if CAPITALS.contains(&name) && !is_alone {
            out[start..start + len].make_ascii_lowercase();
        }
    }
    Some(out)
}

/// The start of icon codes, with the set in front.
const SETS: [&str; 6] = [
    "material-",
    "octicons-",
    "fontawesome-solid-",
    "fontawesome-regular-",
    "fontawesome-brands-",
    "simple-",
];

/// Icons of those sets that say something, by the name without the size and the style, with PancakeMD's icon for it.
const ICONS: [(&str, &str); 74] = [
    ("account", "user"),
    ("account-group", "users"),
    ("alert", "triangle-alert"),
    ("alert-circle", "circle-alert"),
    ("arrow-down", "arrow-down"),
    ("arrow-left", "arrow-left"),
    ("arrow-right", "arrow-right"),
    ("arrow-top-right", "arrow-up-right"),
    ("arrow-up", "arrow-up"),
    ("bell", "bell"),
    ("book", "book"),
    ("book-open", "book-open"),
    ("bug", "bug"),
    ("calendar", "calendar"),
    ("check", "check"),
    ("check-all", "check-check"),
    ("check-bold", "check"),
    ("check-circle", "circle-check"),
    ("chevron-right", "chevron-right"),
    ("circle-check", "circle-check"),
    ("circle-info", "info"),
    ("circle-xmark", "circle-x"),
    ("clock", "clock"),
    ("clock-fast", "clock"),
    ("close", "x"),
    ("close-circle", "circle-x"),
    ("close-thick", "x"),
    ("cloud", "cloud"),
    ("code", "code"),
    ("code-tags", "code"),
    ("cog", "settings"),
    ("console", "terminal"),
    ("database", "database"),
    ("download", "download"),
    ("email", "mail"),
    ("eye", "eye"),
    ("file", "file"),
    ("file-code", "file-code"),
    ("file-document", "file-text"),
    ("folder", "folder"),
    ("gear", "settings"),
    ("git", "git-branch"),
    ("heart", "heart"),
    ("help-circle", "circle-question-mark"),
    ("history", "history"),
    ("home", "house"),
    ("information", "info"),
    ("key", "key"),
    ("lightbulb", "lightbulb"),
    ("lightning-bolt", "zap"),
    ("link", "link"),
    ("lock", "lock"),
    ("magnify", "search"),
    ("minus", "minus"),
    ("open-in-new", "external-link"),
    ("package", "package"),
    ("palette", "palette"),
    ("paper-plane", "send"),
    ("pencil", "pencil"),
    ("play", "play"),
    ("plus", "plus"),
    ("puzzle", "puzzle"),
    ("question", "circle-question-mark"),
    ("rocket", "rocket"),
    ("rocket-launch", "rocket"),
    ("scale-balance", "scale"),
    ("search", "search"),
    ("server", "server"),
    ("shield", "shield"),
    ("star", "star"),
    ("tag", "tag"),
    ("terminal", "terminal"),
    ("trash-can", "trash"),
    ("wrench", "wrench"),
];

const STYLES: [&str; 5] = ["-outline", "-variant", "-fill", "-12", "-16"];

/// An icon such as `:material-check:` at the colon at `at`, and where its code ends. An icon that only decorates, and
/// one that PancakeMD does not have, become nothing.
pub(super) fn icon_at(text: &str, at: usize) -> Option<(String, usize)> {
    let code = &text[at + 1..];
    let set = SETS.iter().find(|set| code.starts_with(**set))?;
    let end = code.find(':')?;
    let mut name = &code[set.len()..end];
    if name.is_empty() || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return None;
    }
    name = name.strip_suffix("-24").unwrap_or(name);
    while let Some(shorter) = STYLES.iter().find_map(|style| name.strip_suffix(style)) {
        name = shorter;
    }
    let known = ICONS.iter().find(|(other, _)| *other == name);
    let mut end = at + end + 2;
    end += attributes(&text[end..]).map_or(0, |(_, len)| len);
    Some(match known {
        Some((_, icon)) => (format!(":icon[{icon}]"), end),
        None => {
            let gap = text[end..].starts_with(' ') && (text[..at].is_empty() || text[..at].ends_with([' ', '[']));
            (String::new(), end + usize::from(gap))
        }
    })
}

/// Keys such as `++ctrl+c++`, and where they end.
pub(super) fn keys_at(text: &str, at: usize) -> Option<(String, usize)> {
    let inner = text[at..].strip_prefix("++")?;
    let end = inner.find("++")?;
    let keys = &inner[..end];
    let is_key = |key: &str| !key.is_empty() && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    let is_free = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric() && c != '+');
    if !keys.split('+').all(is_key)
        || !is_free(text[..at].chars().next_back())
        || !is_free(inner[end + 2..].chars().next())
    {
        return None;
    }
    let shown: Vec<String> = keys
        .split('+')
        .map(|key| match key {
            "cmd" | "command" => "Cmd".to_string(),
            "arrow-up" => "Up".to_string(),
            "arrow-down" => "Down".to_string(),
            "arrow-left" => "Left".to_string(),
            "arrow-right" => "Right".to_string(),
            key => super::callout::capitalized(key),
        })
        .collect();
    Some((format!(":kbd[{}]", shown.join("+")), at + end + 4))
}

/// The classes, ids and values in `{ .a #b c="d" }` or `{: .a }` at the start of a text, and how long it is.
pub(super) fn attributes(text: &str) -> Option<(&str, usize)> {
    let end = text.find('}')?;
    let inner = text[..end].strip_prefix('{')?.trim();
    let inner = inner.strip_prefix(':').unwrap_or(inner).trim();
    let mut quote = None;
    let words = inner.split(|c: char| match quote {
        Some(open) if c == open => {
            quote = None;
            false
        }
        Some(_) => false,
        None if c == '"' || c == '\'' => {
            quote = Some(c);
            false
        }
        None => c.is_whitespace(),
    });
    let is_name = |name: &str| {
        !name.is_empty()
            && name
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b':'))
    };
    let mut any = false;
    for word in words.filter(|word| !word.is_empty()) {
        let fits = match word.strip_prefix(['.', '#']) {
            Some(name) => name.starts_with(|c: char| c.is_ascii_alphabetic() || c == '_' || c == '-'),
            None => word.split_once('=').is_some_and(|(name, _)| is_name(name)),
        };
        if !fits {
            return None;
        }
        any = true;
    }
    any.then_some((inner, end + 1))
}

/// Applies the attributes behind a link to what was written so far: a link can be a button or a place to link to.
pub(super) fn attach(attributes: &str, out: &mut String) {
    let id = attributes.split_whitespace().find_map(|word| word.strip_prefix('#'));
    if out.ends_with("[]()") {
        out.truncate(out.len() - "[]()".len());
        if let Some(id) = id {
            out.push_str(&format!("<a id=\"{id}\"></a>"));
        }
        return;
    }
    let is_button = attributes
        .split_whitespace()
        .any(|word| matches!(word, ".md-button" | ".btn" | ".button"));
    if !is_button {
        return;
    }
    let is_quiet = !attributes.contains("primary") && attributes.contains("md-button");
    let Some((start, label, href)) = last_link(out) else {
        return;
    };
    let quiet = if is_quiet { " quiet" } else { "" };
    let button = format!(":button[{label}]{{href=\"{href}\"{quiet}}}");
    out.truncate(start);
    out.push_str(&button);
}

/// The link at the end of a text: where it starts, its label and its address.
fn last_link(text: &str) -> Option<(usize, &str, &str)> {
    let middle = text.strip_suffix(')')?.rfind("](")?;
    let href = &text[middle + 2..text.len() - 1];
    let mut depth = 0;
    let start = text[..middle].char_indices().rev().find_map(|(at, c)| match c {
        ']' => {
            depth += 1;
            None
        }
        '[' if depth == 0 => Some(at),
        '[' => {
            depth -= 1;
            None
        }
        _ => None,
    })?;
    let is_image = text[..start].ends_with('!');
    (!is_image && !href.contains(['"', ' '])).then(|| (start, text[start + 1..middle].trim(), href))
}

impl Writer<'_> {
    /// Lines that only MkDocs, Jekyll and VitePress understand. Returns how much of the text it was.
    pub(super) fn around(&self, text: &str, space: &str, out: &mut String) -> Option<usize> {
        let (first, rest) = split_line(text);
        let line = first.trim();
        if line.starts_with("<script ") && (line.contains(" setup") || line.contains(" lang="))
            || line.starts_with("<style ") && (line.contains(" scoped") || line.contains(" module"))
        {
            let end = if line.starts_with("<script") {
                "</script>"
            } else {
                "</style>"
            };
            let taken = text.find(end)? + end.len();
            out.push_str(&"\n".repeat(text[..taken].matches('\n').count()));
            return Some(taken);
        }
        if line.starts_with("*[") && line.contains("]: ") || line.eq_ignore_ascii_case("{:toc}") {
            out.push('\n');
            return Some(first.len());
        }
        if let Some((inner, _)) = attributes(line).filter(|(_, len)| *len == line.len()) {
            return Some(first.len() + self.attributed(inner, rest, space, out)?);
        }
        if is_contents(line, rest) {
            out.push_str("\n\n");
            return Some(first.len() + split_line(rest).0.len());
        }
        if !line.starts_with('<') {
            return None;
        }
        let tag = line.strip_suffix('>')?;
        if tag.contains('>') {
            return None;
        }
        let name = ["markdown=\"1\"", "markdown=\"block\"", "markdown=1", "markdown"]
            .into_iter()
            .find(|name| tag.contains(&format!(" {name}")))?;
        if tag.contains("grid cards")
            && let Some(taken) = self.cards(rest, space, out)
        {
            return Some(first.len() + taken);
        }
        let tag = tag.replacen(&format!(" {name}"), "", 1);
        out.push_str(&format!("{space}{tag}>\n\n"));
        Some(first.len())
    }

    /// `{: .note }` makes an aside of the text below it in themes of Jekyll. Other classes say nothing here.
    fn attributed(&self, inner: &str, rest: &str, space: &str, out: &mut String) -> Option<usize> {
        let class = inner.split_whitespace().find_map(|word| word.strip_prefix('.'));
        let class = class.unwrap_or_default();
        let (kind, has_title) = match class.strip_suffix("-title") {
            Some(kind) => (kind, true),
            None => (class, false),
        };
        let is_known = kind_of(kind).1 != Some("") || matches!(kind, "new" | "highlight");
        let next = split_line(rest).0.trim();
        let width = inner.split_whitespace().find_map(|word| word.strip_prefix("width="));
        let width = width.map(|width| width.trim_matches('"').trim_end_matches("px"));
        if let Some(width) = width.filter(|width| width.bytes().all(|b| b.is_ascii_digit()))
            && let Some(picture) = out.strip_suffix(")\n")
            && picture
                .rsplit('\n')
                .next()
                .is_some_and(|line| line.trim_start().starts_with("!["))
        {
            out.truncate(out.len() - 1);
            out.push_str(&format!("{{width={width}}}\n"));
            return Some(0);
        }
        if !is_known || next.is_empty() {
            out.push('\n');
            return Some(0);
        }
        let is_quote = next.starts_with('>');
        let mut body = String::new();
        let mut taken = 0;
        for line in rest.split_inclusive('\n') {
            let text = line.trim_start();
            match text.strip_prefix('>') {
                Some(inner) if is_quote => body.push_str(inner.strip_prefix(' ').unwrap_or(inner)),
                None if !is_quote && !text.trim().is_empty() => body.push_str(line),
                _ => break,
            }
            taken += line.len();
        }
        let (title, below) = split_line(&body);
        let (title, below) = if has_title {
            (Some(title.trim()), below)
        } else {
            (None, body.as_str())
        };
        let kind = if kind == "highlight" { "note" } else { kind };
        self.aside(kind, title, "", below, space, out);
        Some(taken)
    }

    /// `<div class="grid cards">` with a list. The cards need a line between their title and their text.
    fn cards(&self, rest: &str, space: &str, out: &mut String) -> Option<usize> {
        let end = rest.find("</div>")?;
        let list = &rest[..end];
        let mut cards: Vec<String> = Vec::new();
        for line in list.split_inclusive('\n') {
            let item = line
                .strip_prefix("- ")
                .or_else(|| line.strip_prefix("* "))
                .map(str::trim_start);
            match (item, cards.last_mut()) {
                (Some(item), _) => cards.push(item.to_string()),
                (None, Some(card)) if line.trim().is_empty() => card.push('\n'),
                (None, Some(card)) => card.push_str(line.strip_prefix("    ").unwrap_or(line.trim_start())),
                (None, None) if line.trim().is_empty() => {}
                (None, None) => return None,
            }
        }
        let mut inner = String::new();
        for card in &cards {
            let (title, body) = card.split_once("\n---\n")?;
            let mut shown = String::new();
            let title: Vec<&str> = title.split_whitespace().filter(|word| *word != "&nbsp;").collect();
            self.line(&title.join(" "), &mut shown);
            let icon = shown.strip_prefix(":icon[").and_then(|rest| rest.split_once(']'));
            let (icon, shown) = icon.map_or((None, shown.as_str()), |(icon, rest)| (Some(icon), rest));
            let shown = shown.trim().trim_matches(['*', '_']);
            let mut text = String::new();
            let body = body.replace("\n---\n", "\n");
            self.blocks(body.trim_matches('\n'), &mut text);
            let (label, own) = match last_link(shown).filter(|(start, ..)| *start == 0) {
                Some((_, label, href)) => (label.to_string(), Some(href.to_string())),
                None => (shown.to_string(), None),
            };
            let below = text.trim_end();
            let href = own.or_else(|| {
                let last = below.rsplit("\n\n").next()?.trim();
                let (_, _, href) = last_link(last).filter(|(start, ..)| *start == 0)?;
                (below.matches("](").count() == 1).then(|| href.to_string())
            });
            let body = match &href {
                Some(_) if below.matches("](").count() == 1 => below.rsplit_once("\n\n").map_or("", |(text, _)| text),
                _ => below,
            };
            let mut options = String::new();
            if let Some(href) = href {
                options.push_str(&format!(" href=\"{href}\""));
            }
            if let Some(icon) = icon {
                options.push_str(&format!(" icon={icon}"));
            }
            let head = format!("card[{}]{{{}}}", balanced(&label), options.trim_start());
            fenced(&head, &format!("{body}\n"), "", &mut inner);
        }
        if cards.is_empty() {
            return None;
        }
        fenced("cards", &inner, space, out);
        Some(end + "</div>".len())
    }
}

/// `* TOC` with `{:toc}` below it, where Jekyll puts a table of contents.
fn is_contents(line: &str, rest: &str) -> bool {
    let is_item = line.starts_with(['*', '-', '1']);
    is_item && split_line(rest).0.trim().to_ascii_lowercase().starts_with("{:toc")
}
