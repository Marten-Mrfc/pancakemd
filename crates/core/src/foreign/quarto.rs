//! What Quarto and R Markdown add to Markdown: cells such as ```` ```{r} ````, blocks such as `::: {.panel-tabset}`,
//! and names such as `{#fig-map}` that text refers to with `@fig-map`.

use std::cell::RefCell;

use super::callout::{balanced, fenced};
use super::myst::{CELLS, fence};
use super::names::relative;
use super::split_line;
use crate::content::Content;
use crate::directive::{closes_fence, opens_fence};
use crate::plain::code_spans;

/// Starts of names, with the word that a reference to one shows.
const KINDS: [(&str, &str); 14] = [
    ("sec", "Section"),
    ("fig", "Figure"),
    ("tbl", "Table"),
    ("tab", "Table"),
    ("eq", "Equation"),
    ("lst", "Listing"),
    ("thm", "Theorem"),
    ("lem", "Lemma"),
    ("def", "Definition"),
    ("exm", "Example"),
    ("exr", "Exercise"),
    ("nte", "Note"),
    ("tip", "Tip"),
    ("wrn", "Warning"),
];

pub(super) fn is_used(source: &str, body: &str) -> bool {
    let ends = [".qmd", ".Rmd", ".rmd"];
    ends.iter().any(|end| source.ends_with(end))
        || body
            .match_indices("```{")
            .any(|(at, mark)| is_cell(&body[at + mark.len()..]))
}

fn is_cell(rest: &str) -> bool {
    let name = rest.split(['}', '\n', ' ', ',']).next().unwrap_or_default();
    CELLS.contains(&name)
}

struct Page<'p> {
    source: &'p str,
    content: &'p Content,
    /// Footnotes that stand in the text as `^[words]`.
    notes: RefCell<Vec<String>>,
}

pub(super) fn plain(body: &str, source: &str, content: &Content) -> String {
    let mut out = String::with_capacity(body.len() + 256);
    let page = Page {
        source,
        content,
        notes: RefCell::default(),
    };
    page.write(body, &mut out);
    for (i, note) in page.notes.take().iter().enumerate() {
        out.push_str(&format!("\n[^inline-{}]: {note}\n", i + 1));
    }
    out
}

/// What stands between braces: `#name .class key="value"`.
fn attributes(text: &str) -> Option<&str> {
    text.trim().strip_prefix('{')?.strip_suffix('}').map(str::trim)
}

fn value<'t>(text: &'t str, name: &str) -> Option<&'t str> {
    let at = text.find(&format!("{name}="))? + name.len() + 1;
    match text[at..].strip_prefix('"') {
        Some(quoted) => quoted.split('"').next(),
        None => text[at..].split([' ', ',', '}']).next(),
    }
}

fn named(text: &str) -> Option<&str> {
    text.split_whitespace().find_map(|word| word.strip_prefix('#'))
}

fn has_class(text: &str, name: &str) -> bool {
    text.split_whitespace().any(|word| word.strip_prefix('.') == Some(name))
}

/// The attributes of a line that opens a block. A name alone is a class.
fn opening(line: &str) -> Option<String> {
    let rest = line.trim();
    let colons = rest.bytes().take_while(|b| *b == b':').count();
    let head = rest[colons..].trim().trim_end_matches(':').trim();
    if colons < 3 || head.is_empty() {
        return None;
    }
    match attributes(head) {
        Some(inner) => Some(inner.to_string()),
        None => (!head.contains(['{', ' ', '['])).then(|| format!(".{head}")),
    }
}

fn is_closing(line: &str) -> bool {
    let line = line.trim();
    line.len() >= 3 && line.bytes().all(|b| b == b':')
}

/// The text up to the line that closes a block, and how much it was with that line. Blocks inside close first.
fn body_of(text: &str) -> (&str, usize) {
    let mut fence = None;
    let mut depth = 0;
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim();
        if let Some((ch, len)) = fence {
            fence = fence.filter(|_| !closes_fence(trimmed, ch, len));
        } else if let Some(opened) = opens_fence(trimmed) {
            fence = Some(opened);
        } else if is_closing(trimmed) {
            if depth == 0 {
                return (&text[..at], at + line.len());
            }
            depth -= 1;
        } else if opening(trimmed).is_some() {
            depth += 1;
        }
        at += line.len();
    }
    (text, text.len())
}

impl Page<'_> {
    fn write(&self, body: &str, out: &mut String) {
        let mut rest = body;
        while !rest.is_empty() {
            let (line, after) = split_line(rest);
            let text = line.trim();
            let space = &line[..line.len() - line.trim_start().len()];
            rest = after;
            if let Some((ch, len)) = opens_fence(text) {
                let end = super::fence_end(after, ch, len);
                let (inside, next) = after.split_at(end);
                rest = next;
                self.code(line, len, inside, space, out);
                continue;
            }
            if let Some(head) = opening(line) {
                let (inside, used) = body_of(after);
                rest = &after[used..];
                self.block(&head, inside, space, out);
                continue;
            }
            if is_closing(line) {
                out.push('\n');
                continue;
            }
            if text == "$$" {
                let end = after.find("$$").map_or(after.len(), |at| at + 2);
                out.push_str(line);
                out.push_str(&without_numbers(&after[..end]));
                rest = &after[end..];
                continue;
            }
            if let Some((formula, used)) = formula(text, after) {
                out.push_str(&format!("$$\n{formula}\n$$\n"));
                rest = &after[used..];
                continue;
            }
            if line.starts_with('#') {
                self.heading(line, out);
                continue;
            }
            self.line(line, out);
        }
    }

    fn inner(&self, body: &str) -> String {
        let mut inner = String::new();
        self.write(body.trim_matches('\n'), &mut inner);
        inner
    }

    /// A block of code, with the attributes of Pandoc or the options of a cell.
    fn code(&self, first: &str, len: usize, inside: &str, space: &str, out: &mut String) {
        let head = first.trim()[len..].trim();
        let Some(inner) = attributes(head) else {
            out.push_str(first);
            out.push_str(inside);
            return;
        };
        let last = inside.trim_end().rfind('\n').map_or(0, |at| at + 1);
        let is_closed = inside[last..].trim().bytes().all(|b| matches!(b, b'`' | b'~'));
        let code = if is_closed { &inside[..last] } else { inside };
        let code = crate::code::files::dedent(&code.lines().collect::<Vec<_>>());
        let mut written = String::new();
        if let Some(shown) = inner.strip_prefix('{') {
            let lang = shown.trim_end_matches('}');
            let lang = lang.split([',', ' ']).next().unwrap_or(lang);
            fence(lang, &code, &mut written);
        } else if let Some(format) = inner.strip_prefix('=') {
            if format.starts_with("html") {
                written = code;
            }
        } else if inner.starts_with(['.', '#']) || inner.contains(" .") || inner.contains("=\"") && !inner.contains(',')
        {
            pandoc(inner, &code, &mut written);
        } else {
            cell(inner, &code, &mut written);
        }
        for line in written.split_inclusive('\n') {
            out.push_str(if line.trim().is_empty() { "" } else { space });
            out.push_str(line);
        }
    }

    fn block(&self, head: &str, body: &str, space: &str, out: &mut String) {
        let is_other = |formats: &str| {
            !formats
                .split(' ')
                .any(|format| format.starts_with("html") || format == "web")
        };
        let is_hidden = match (value(head, "when-format"), value(head, "unless-format")) {
            (Some(formats), _) => is_other(formats) != has_class(head, "content-hidden"),
            (_, Some(formats)) => is_other(formats) == has_class(head, "content-hidden"),
            _ => has_class(head, "content-hidden") && !head.contains("when-") && !head.contains("unless-"),
        };
        if is_hidden || has_class(head, "hidden") || named(head) == Some("refs") {
            out.push('\n');
            return;
        }
        let mut written = String::new();
        if let Some(name) = named(head) {
            written.push_str(&format!("<span id=\"{name}\"></span>\n\n"));
        }
        if head.contains(".callout-") {
            fenced(&format!(" {{{head}}}"), &self.inner(body), "", &mut written);
        } else if has_class(head, "panel-tabset") {
            self.tabs(body, &mut written);
        } else {
            written.push('\n');
            written.push_str(&self.inner(body));
        }
        written.push('\n');
        for line in written.split_inclusive('\n') {
            out.push_str(if line.trim().is_empty() { "" } else { space });
            out.push_str(line);
        }
    }

    /// Headings of the first level inside are the names of tabs.
    fn tabs(&self, body: &str, out: &mut String) {
        let mut tabs: Vec<(String, String)> = Vec::new();
        let mut depth = 0;
        let mut fence = None;
        for line in body.split_inclusive('\n') {
            let text = line.trim();
            if let Some((ch, len)) = fence {
                fence = fence.filter(|_| !closes_fence(text, ch, len));
            } else {
                fence = opens_fence(text);
                let own = text.bytes().take_while(|b| *b == b'#').count();
                if own > 0 && text[own..].starts_with(' ') && (depth == 0 || own <= depth) {
                    depth = own;
                    let name = text[own..].split(" {").next().unwrap_or_default();
                    tabs.push((name.trim().to_string(), String::new()));
                    continue;
                }
            }
            if let Some((_, text)) = tabs.last_mut() {
                text.push_str(line);
            } else if !text.is_empty() {
                out.push_str(line);
            }
        }
        let mut inner = String::new();
        for (name, text) in &tabs {
            fenced(&format!("tab[{}]", balanced(name)), &self.inner(text), "", &mut inner);
        }
        fenced("tabs", &inner, "", out);
    }

    /// `## Text {#sec-name .unnumbered}`, and `# (PART) Text {-}`.
    fn heading(&self, line: &str, out: &mut String) {
        let line = line.trim_end();
        let (text, own) = match line.strip_suffix('}').and_then(|line| line.rsplit_once('{')) {
            Some((text, own)) if text.ends_with(' ') => (text.trim_end(), own),
            _ => (line, ""),
        };
        let hashes = text.bytes().take_while(|b| *b == b'#').count();
        let name = text[hashes..].trim_start();
        let name = ["(PART) ", "(PART\\*) ", "(APPENDIX) "]
            .iter()
            .find_map(|mark| name.strip_prefix(mark))
            .unwrap_or(name);
        out.push_str(&text[..hashes]);
        out.push(' ');
        self.line(name, out);
        if let Some(id) = named(own) {
            out.push_str(&format!(" {{#{id}}}"));
        }
        out.push('\n');
    }

    /// `^[words]`, a footnote in the place where it belongs.
    fn note(&self, text: &str, out: &mut String) -> Option<usize> {
        let inner = text.strip_prefix("^[")?;
        let end = closing(inner)?;
        let mut words = String::new();
        self.line(&inner[..end], &mut words);
        let mut notes = self.notes.borrow_mut();
        notes.push(words);
        out.push_str(&format!("[^inline-{}]", notes.len()));
        Some(end + 3)
    }

    fn line(&self, line: &str, out: &mut String) {
        if !line.contains(['@', '{', '^', '~']) && !line.contains("(\\#") {
            out.push_str(line);
            return;
        }
        for (part, is_code) in code_spans(line) {
            if is_code {
                out.push_str(part);
                continue;
            }
            let mut rest = part;
            while let Some(at) = rest.find(['@', '!', '[', '\\', '(', '^', '~', '$']) {
                let before = rest[..at].chars().next_back();
                out.push_str(&rest[..at]);
                rest = &rest[at..];
                let is_free = !before.is_some_and(char::is_alphanumeric);
                let used = match rest.as_bytes()[0] {
                    b'!' => self.picture(rest, out),
                    b'[' => self.span(rest, out),
                    b'(' => number(rest),
                    b'^' => self.note(rest, out).or_else(|| raised(rest, '^', "sup", out)),
                    b'~' if rest.starts_with("~~") => {
                        out.push_str("~~");
                        Some(2)
                    }
                    b'~' => raised(rest, '~', "sub", out),
                    b'$' => copied_formula(rest, out),
                    _ if is_free => self.reference(rest, out),
                    _ => None,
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

    /// `@fig-map`, and `\@ref(fig:map)` in books made with bookdown.
    fn reference(&self, text: &str, out: &mut String) -> Option<usize> {
        let (name, len) = match text.strip_prefix("\\@ref(") {
            Some(rest) => {
                let name = rest.split(')').next()?;
                (name, 6 + name.len() + 1)
            }
            None => {
                let rest = text.strip_prefix('@')?;
                let is_part = |c: char| c.is_alphanumeric() || matches!(c, '-' | '_' | ':');
                let name = &rest[..rest.find(|c| !is_part(c)).unwrap_or(rest.len())];
                let name = name.trim_end_matches([':', '-']);
                (name, 1 + name.len())
            }
        };
        let kind = name.split(['-', ':']).next()?;
        let word = KINDS.iter().find(|(own, _)| *own == kind).map(|(_, word)| *word);
        if word.is_none() && !text.starts_with('\\') {
            return None;
        }
        let names = self.content.names();
        names.used_by(self.source);
        let plain = name.split_once(':').map_or(name, |(_, name)| name);
        let found = names
            .label(name, self.content)
            .or_else(|| names.label(plain, self.content));
        let Some(found) = found else {
            out.push_str(word.unwrap_or("this part"));
            return Some(len);
        };
        let page = if found.file == self.source {
            String::new()
        } else {
            relative(self.source, &found.file)
        };
        let id = if names.label(name, self.content).is_some() {
            name
        } else {
            plain
        };
        let title = found.title.as_deref().or(word).unwrap_or(plain);
        out.push_str(&format!("[{}]({page}#{id})", balanced(title)));
        Some(len)
    }

    /// `![Caption](map.png){#fig-map fig-alt="A map" width=50%}`.
    fn picture(&self, text: &str, out: &mut String) -> Option<usize> {
        let inner = text.strip_prefix("![")?;
        let middle = closing(inner)?;
        let address = inner[middle + 1..].strip_prefix('(')?;
        let end = address.find(')')?;
        let after = &address[end + 1..];
        let close = after.strip_prefix('{')?.find('}')?;
        let own = &after[1..close + 1];
        if !own.contains(['#', '.', '=']) || own.starts_with("width=") && !own.contains([' ', '%', '"']) {
            return None;
        }
        let caption = &inner[..middle];
        let is_plain = !caption.contains(['[', '`', '*', '"', '@', '$']);
        let alt = value(own, "fig-alt")
            .or_else(|| value(own, "alt"))
            .unwrap_or(if is_plain { caption } else { "" });
        let title = match is_plain && !caption.is_empty() && !address[..end].contains('"') {
            true => format!(" \"{caption}\""),
            false => String::new(),
        };
        let width = value(own, "width").map(|width| width.trim_end_matches("px"));
        let width = width.filter(|width| !width.is_empty() && width.bytes().all(|b| b.is_ascii_digit()));
        if let Some(name) = named(own) {
            out.push_str(&format!("<span id=\"{name}\"></span>\n\n"));
        }
        out.push_str(&format!("![{}]({}{title})", balanced(alt), &address[..end]));
        out.push_str(&width.map_or(String::new(), |width| format!("{{width={width}}}")));
        if !is_plain {
            out.push_str("\n\n");
            self.line(caption, out);
        }
        Some(text.len() - after.len() + close + 2)
    }

    /// `[text]{.class}`, of which only the text stays.
    fn span(&self, text: &str, out: &mut String) -> Option<usize> {
        let inner = text.strip_prefix('[')?;
        let middle = closing(inner)?;
        let own = inner[middle + 1..].strip_prefix('{')?;
        let end = own.find('}')?;
        let (words, own) = (&inner[..middle], &own[..end]);
        if !own.trim_start().starts_with(['.', '#']) && !own.contains('=') {
            return None;
        }
        let (open, close) = match own {
            _ if has_class(own, "mark") => ("==", "=="),
            _ if has_class(own, "underline") => ("<u>", "</u>"),
            _ if has_class(own, "hidden") => return Some(middle + end + 4),
            _ => ("", ""),
        };
        out.push_str(open);
        self.line(words, out);
        out.push_str(close);
        Some(middle + end + 4)
    }
}

/// `^2^` stands above the line, and `~2~` below it.
fn raised(text: &str, sign: char, tag: &str, out: &mut String) -> Option<usize> {
    let words = text[1..].split(sign).next()?;
    let is_words = !words.is_empty() && words.len() + 1 < text.len() && !words.contains([' ', '[', ']', '$', '\n']);
    is_words.then(|| {
        out.push_str(&format!("<{tag}>{words}</{tag}>"));
        words.len() + 2
    })
}

/// Copies `$x^2$` as it is.
fn copied_formula(text: &str, out: &mut String) -> Option<usize> {
    let signs = if text.starts_with("$$") { "$$" } else { "$" };
    let len = text[signs.len()..].find(signs)? + signs.len() * 2;
    out.push_str(&without_numbers(&text[..len]));
    Some(len)
}

/// A formula of LaTeX that starts with `\begin{equation}`, without signs around it.
fn formula(first: &str, after: &str) -> Option<(String, usize)> {
    let name = first.strip_prefix("\\begin{")?.split('}').next()?;
    let known = ["equation", "align", "gather", "eqnarray", "multline", "displaymath"];
    if !known.contains(&name.trim_end_matches('*')) {
        return None;
    }
    let last = format!("\\end{{{name}}}");
    let end = after.find(&last)? + last.len();
    let used = end + split_line(&after[end..]).0.len();
    let text = without_numbers(&format!("{first}\n{}", &after[..end]));
    Some((text.replace("{split}", "{aligned}"), used))
}

fn without_numbers(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find("(\\#") {
        out.push_str(&rest[..at]);
        let len = number(&rest[at..]).unwrap_or(1);
        out.push_str(if len == 1 { "(" } else { "" });
        rest = &rest[at + len..];
    }
    out.push_str(rest);
    out
}

/// How long `(\#eq:name)` is, which gives an equation its number.
fn number(text: &str) -> Option<usize> {
    let name = text.strip_prefix("(\\#")?.split(')').next()?;
    name.contains(':').then_some(4 + name.len())
}

/// Where the bracket closes that is open at the start.
fn closing(text: &str) -> Option<usize> {
    let mut depth = 0;
    for (at, c) in text.char_indices() {
        match c {
            '[' => depth += 1,
            ']' if depth == 0 => return Some(at),
            ']' => depth -= 1,
            _ => {}
        }
    }
    None
}

/// `{.yaml filename="a.yml"}`.
fn pandoc(own: &str, code: &str, out: &mut String) {
    let lang = own
        .split_whitespace()
        .find_map(|word| word.strip_prefix('.'))
        .unwrap_or("txt");
    let lang = if lang == "default" { "txt" } else { lang };
    let title = value(own, "filename").map_or(String::new(), |name| format!(" title=\"{name}\""));
    fence(&format!("{lang}{title}"), code, out);
}

/// The picture that a cell shows when that is all it does.
fn picture_in(code: &str) -> Option<&str> {
    let call = code
        .trim()
        .trim_start_matches("knitr::")
        .strip_prefix("include_graphics(")?;
    let quote = call.chars().next().filter(|c| matches!(c, '"' | '\''))?;
    let (address, rest) = call[1..].split_once(quote)?;
    (!rest.trim_end_matches(')').contains('\n')).then_some(address)
}

/// A cell of code. What it gives is not there, because the code is not run, so the code is shown when its author hides
/// it. A cell that should leave nothing behind is left out.
fn cell(own: &str, code: &str, out: &mut String) {
    let lang = own.split([' ', ',']).next().unwrap_or(own);
    let is_option = |line: &&str| {
        ["#|", "//|", "%%|", "--|"]
            .iter()
            .any(|mark| line.trim_start().starts_with(mark))
    };
    let options: Vec<&str> = code.lines().take_while(is_option).collect();
    let option = |name: &str| {
        let mark = format!("{name}:");
        options
            .iter()
            .find_map(|line| line.split_once("| ")?.1.strip_prefix(mark.as_str()))
            .map(str::trim)
    };
    let is_off = |found: Option<&str>| found.is_some_and(|found| matches!(found, "false" | "FALSE" | "F"));
    if is_off(option("include")) || is_off(value(own, "include")) {
        out.push('\n');
        return;
    }
    let written = own[lang.len()..]
        .trim_start_matches([' ', ','])
        .split([',', ' '])
        .next();
    let written = written.filter(|name| !name.is_empty() && !name.contains('='));
    if let Some(name) = option("label").or(written) {
        out.push_str(&format!("<span id=\"{}\"></span>\n\n", name.trim_matches('"')));
    }
    let title = option("filename").map_or(String::new(), |name| format!(" title={name:?}").replace("\\\"", ""));
    let text: Vec<&str> = code.lines().skip(options.len()).collect();
    let text = text.join("\n");
    if text.trim().is_empty() {
        return;
    }
    if let Some(address) = picture_in(&text) {
        let caption = option("fig-cap")
            .or(value(own, "fig.cap"))
            .unwrap_or_default()
            .trim_matches('"');
        let caption = if caption.contains(['"', '|', '[']) { "" } else { caption };
        let alt = option("fig-alt")
            .unwrap_or(caption)
            .trim_matches('"')
            .trim_start_matches('|');
        let title = if caption.is_empty() {
            String::new()
        } else {
            format!(" \"{caption}\"")
        };
        out.push_str(&format!("![{}](<{address}>{title})\n", balanced(alt)));
        return;
    }
    let lang = match lang {
        "ojs" => "js",
        "stan" | "dot" => "txt",
        lang => lang,
    };
    fence(&format!("{lang}{title}"), &text, out);
}
