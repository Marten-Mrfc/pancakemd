//! What MyST adds to Markdown for Sphinx and Jupyter Book: blocks such as ```` ```{note} ````, words such as
//! `` {ref}`name` ``, and names for headings such as `(name)=`.

use super::callout::{balanced, capitalized, fenced, kind_of};
use super::labels::{self, title_of};
use super::names::{Found, relative};
use super::{book, split_line};
use crate::code::files;
use crate::content::Content;
use crate::directive::{closes_fence, closing_colons, opens_fence};
use crate::frontmatter;
use crate::route;

const ASIDES: [&str; 10] = [
    "note",
    "tip",
    "hint",
    "important",
    "warning",
    "caution",
    "attention",
    "danger",
    "error",
    "todo",
];
/// Languages between braces are cells of Quarto and R Markdown, not blocks of MyST.
pub(super) const CELLS: [&str; 14] = [
    "r", "python", "ojs", "julia", "bash", "sh", "sql", "dot", "stan", "js", "css", "rcpp", "cpp", "perl",
];

pub(super) fn is_used(body: &str) -> bool {
    let has_block = |mark: &str| {
        body.match_indices(mark).any(|(at, _)| {
            let rest = &body[at + mark.len()..];
            let name = rest.split(['}', '\n', ' ', ',']).next().unwrap_or_default();
            name.starts_with(|c: char| c.is_ascii_alphabetic()) && !CELLS.contains(&name)
        })
    };
    has_block("```{") || has_block(":::{") || has_block("~~~{") || body.contains("}`") && has_role(body) || {
        body.contains(")=\n") && body.lines().any(|line| labels::target(line).is_some())
    }
}

fn has_role(body: &str) -> bool {
    body.match_indices("}`").any(|(at, _)| {
        let name = body[..at].rfind('{').map_or("", |start| &body[start + 1..at]);
        let is_after_code = body[..at].rfind('{').is_some_and(|start| body[..start].ends_with('`'));
        let inside = body[at + 2..].chars().next();
        is_role(name) && !is_after_code && inside.is_some_and(|c| !c.is_whitespace() && !matches!(c, '.' | ',' | ')'))
    })
}

fn is_role(name: &str) -> bool {
    let is_part = |b: u8| b.is_ascii_alphanumeric() || matches!(b, b':' | b'-' | b'_' | b'+' | b'.');
    name.starts_with(|c: char| c.is_ascii_lowercase()) && name.bytes().all(is_part)
}

struct Block<'b> {
    name: &'b str,
    argument: &'b str,
    options: Vec<(&'b str, &'b str)>,
    body: String,
    has_colons: bool,
}

impl Block<'_> {
    fn option(&self, name: &str) -> Option<&str> {
        let found = self.options.iter().find(|(own, _)| *own == name);
        found.map(|(_, value)| *value)
    }

    fn has_class(&self, name: &str) -> bool {
        self.option("class")
            .is_some_and(|all| all.split([' ', ',']).any(|own| own == name))
    }
}

pub(super) struct Page<'p> {
    pub source: &'p str,
    pub content: &'p Content,
}

pub(super) fn plain(body: &str, source: &str, content: &Content) -> String {
    let mut out = String::with_capacity(body.len() + 256);
    Page { source, content }.write(body, &mut out);
    out
}

/// The text up to the line that closes a block, and how much it was with that line.
fn body_of(text: &str, ch: u8, len: usize) -> (&str, usize) {
    let mut at = 0;
    let mut fence: Option<(u8, usize)> = None;
    let mut depth = 0;
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim();
        if ch != b':' {
            if closes_fence(trimmed, ch, len) {
                return (&text[..at], at + line.len());
            }
        } else if let Some((ch, len)) = fence {
            fence = fence.filter(|_| !closes_fence(trimmed, ch, len));
        } else if let Some(opened) = opens_fence(trimmed) {
            fence = Some(opened);
        } else if closing_colons(trimmed).is_some_and(|own| own >= len) {
            if depth == 0 {
                return (&text[..at], at + line.len());
            }
            depth -= 1;
        } else if trimmed.bytes().take_while(|b| *b == b':').count() == len && trimmed.len() > len {
            depth += 1;
        }
        at += line.len();
    }
    (text, text.len())
}

/// The options at the start of a block, `:name: value` or YAML between `---`, and the text below them.
fn options(text: &str) -> (Vec<(&str, &str)>, &str) {
    let mut found = Vec::new();
    let mut rest = text;
    let is_yaml = split_line(rest).0.trim() == "---";
    if is_yaml {
        rest = split_line(rest).1;
    }
    loop {
        let (line, after) = split_line(rest);
        let trimmed = line.trim();
        if is_yaml && trimmed == "---" {
            return (found, after);
        }
        let pair = match is_yaml {
            true => trimmed.split_once(':'),
            false => trimmed.strip_prefix(':').and_then(|rest| rest.split_once(':')),
        };
        let is_name = |name: &str| !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
        match pair.filter(|(name, _)| is_name(name)) {
            Some((name, value)) => found.push((name, value.trim().trim_matches('"'))),
            None if is_yaml && !after.is_empty() => {}
            None => return (found, rest),
        }
        rest = after;
    }
}

impl Page<'_> {
    pub(super) fn write(&self, body: &str, out: &mut String) {
        let mut rest = body;
        while !rest.is_empty() {
            let (line, after) = split_line(rest);
            let text = line.trim();
            let space = &line[..line.len() - line.trim_start().len()];
            rest = after;
            if let Some((ch, len)) = mark(text) {
                let head = text[len..].trim();
                if let Some((name, argument)) = named(head) {
                    let (inside, used) = body_of(after, ch, len);
                    rest = &after[used..];
                    let inside = files::dedent(&inside.lines().collect::<Vec<_>>());
                    let (options, inside) = options(&inside);
                    let block = Block {
                        name,
                        argument,
                        options,
                        body: inside.to_string(),
                        has_colons: ch == b':',
                    };
                    let mut written = String::new();
                    self.block(&block, &mut written);
                    indent(&written, space, out);
                    continue;
                }
                if ch != b':' {
                    let (_, used) = body_of(after, ch, len);
                    out.push_str(line);
                    out.push_str(&after[..used]);
                    rest = &after[used..];
                    continue;
                }
            }
            if let Some(name) = labels::target(line) {
                out.push_str(&format!("{space}<span id=\"{}\"></span>\n\n", id(name)));
                continue;
            }
            if line.starts_with("% ") || text == "%" || text == "+++" || text.starts_with("+++ {") {
                out.push('\n');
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

    fn block(&self, block: &Block, out: &mut String) {
        if let Some(name) = block.option("name").or_else(|| block.option("label")) {
            out.push_str(&format!("<span id=\"{}\"></span>\n\n", id(name)));
        }
        let argument = block.argument;
        let name = block.name.rsplit(':').next().unwrap_or(block.name);
        match name {
            _ if ASIDES.contains(&name) => self.aside(name, None, argument, block, out),
            "seealso" => self.aside("info", Some("See also"), argument, block, out),
            "admonition" => {
                let kind = block.option("class").and_then(|all| {
                    let mut all = all.split([' ', ',']);
                    all.find(|class| ASIDES.contains(class))
                });
                self.aside(kind.unwrap_or("note"), Some(argument), "", block, out);
            }
            "versionadded" | "versionchanged" | "deprecated" | "versionremoved" | "version-added" => {
                let (version, text) = argument.split_once(' ').unwrap_or((argument, ""));
                let what = match name {
                    "versionchanged" => "Changed in",
                    "deprecated" => "Deprecated since",
                    "versionremoved" => "Removed in",
                    _ => "New in",
                };
                let kind = if name == "deprecated" { "deprecated" } else { "note" };
                self.aside(kind, Some(&format!("{what} version {version}")), text, block, out);
            }
            "exercise" | "solution" | "proof" | "theorem" | "definition" | "example" | "lemma" | "topic" => {
                let title = if argument.is_empty() {
                    capitalized(name)
                } else {
                    argument.to_string()
                };
                self.aside("note", Some(&title), "", block, out);
            }
            "dropdown" | "toggle" | "details" => {
                let title = if argument.is_empty() { "Details" } else { argument };
                let title = balanced(&self.words(title));
                fenced(&format!("details[{title}]"), &self.inner(&block.body), "", out);
            }
            "code" | "code-block" | "sourcecode" | "code-cell" | "parsed-literal" | "prompt" | "ipython"
            | "ipython3" => code(block, name, out),
            "eval-rst" => fence("rst", &block.body, out),
            "mermaid" => fence("mermaid", &block.body, out),
            "literalinclude" => self.file(block, out),
            "include" => self.include(block, out),
            "figure" | "image" => self.picture(block, out),
            "math" => out.push_str(&format!("$$\n{argument}\n{}\n$$\n", block.body.trim())),
            "toctree" => self.list(block, out),
            "contents" | "tableofcontents" | "toc" | "bibliography" | "index" | "meta" | "raw-latex"
            | "currentmodule" | "module" | "highlight" | "autosummary" | "automodule" | "autoclass" => {}
            "raw" if argument.starts_with("html") => out.push_str(&block.body),
            "raw" => {}
            "tab-set" | "tabs" | "tab-set-code" => {
                let inner = self.inner(&block.body);
                match inner.contains(":::tab[") {
                    true => fenced("tabs", &inner, "", out),
                    false => out.push_str(&inner),
                }
            }
            "tab-item" | "tab" | "group-tab" => {
                fenced(
                    &format!("tab[{}]", balanced(argument)),
                    &self.inner(&block.body),
                    "",
                    out,
                );
            }
            "grid" => {
                let inner = self.inner(&block.body);
                let cols = argument
                    .split_whitespace()
                    .last()
                    .filter(|_| inner.contains(":::card["));
                match cols.map(|cols| cols.parse::<usize>().unwrap_or(2).clamp(1, 4)) {
                    Some(cols) => fenced(&format!("cards{{cols={cols}}}"), &inner, "", out),
                    None => out.push_str(&inner),
                }
            }
            "card" | "grid-item-card" => self.card(block, out),
            "button-ref" | "button-link" => {
                let shown = block.body.trim();
                let address = match self.link(argument, "") {
                    Some((address, _)) => address,
                    None => argument.to_string(),
                };
                let shown = if shown.is_empty() { argument } else { shown };
                out.push_str(&format!("[{}]({address})\n", balanced(shown)));
            }
            "list-table" => self.list_table(block, out),
            "table" | "figure-md" | "subfigure" => {
                if name == "table" && !argument.is_empty() {
                    out.push_str(&format!("**{}**\n\n", self.words(argument)));
                }
                out.push_str(&self.inner(&block.body));
            }
            "rubric" | "centered" => out.push_str(&format!("**{}**\n", self.words(argument))),
            "epigraph" | "pull-quote" | "blockquote" | "highlights" => {
                for line in self.inner(&block.body).lines() {
                    out.push_str(&format!("> {line}\n"));
                }
            }
            _ if block.has_colons
                || matches!(
                    name,
                    "glossary" | "margin" | "sidebar" | "aside" | "container" | "div" | "grid-item" | "only"
                ) =>
            {
                let title = argument.trim();
                if matches!(name, "sidebar" | "margin") && !title.is_empty() {
                    out.push_str(&format!("**{}**\n\n", self.words(title)));
                }
                out.push_str(&self.inner(&block.body));
            }
            _ if block.body.trim().is_empty() => {
                if !argument.is_empty() {
                    out.push_str(&format!("`{argument}`\n"));
                }
            }
            _ => fence("txt", &block.body, out),
        }
    }

    fn aside(&self, kind: &str, title: Option<&str>, first: &str, block: &Block, out: &mut String) {
        let (known, own) = kind_of(kind);
        let title = title
            .map(|title| self.words(title))
            .or_else(|| own.map(|own| if own.is_empty() { capitalized(kind) } else { own.into() }));
        let label = title
            .filter(|title| !title.trim().is_empty())
            .map_or(String::new(), |title| format!("[{}]", balanced(title.trim())));
        let options = if block.has_class("dropdown") {
            "{collapsible}"
        } else {
            ""
        };
        let body = format!("{first}\n{}", block.body);
        fenced(&format!("{known}{label}{options}"), &self.inner(&body), "", out);
    }

    fn address(&self, file: &str) -> String {
        book::from_here(file.trim())
    }

    fn read(&self, file: &str) -> Option<String> {
        let file = self.address(file);
        let folder = if file.starts_with('/') {
            ""
        } else {
            route::parent_dir(self.source)
        };
        files::read(self.content, &files::resolve(folder, file.trim_start_matches('/')))
    }

    /// Code from a file, whole or some of its lines.
    fn file(&self, block: &Block, out: &mut String) {
        let file = self.address(block.argument);
        let name = file.rsplit('/').next().unwrap_or(&file);
        let lang = block
            .option("language")
            .or_else(|| name.rsplit_once('.').map(|(_, end)| end));
        let lang = lang.unwrap_or("txt");
        let Some(text) = self.read(block.argument) else {
            out.push_str(&format!("`{name}`\n"));
            return;
        };
        if let Some(part) = cut(&text, block) {
            fence(&format!("{lang}{}", code_options(block)), part, out);
            return;
        }
        let part = block.option("lines").map_or(String::new(), |lines| {
            let first = lines.split(['-', ',']).next().unwrap_or(lines).trim();
            let last = lines.rsplit(['-', ',']).next().unwrap_or(lines).trim();
            format!("#{first}-{}", if last.is_empty() { "end" } else { last })
        });
        out.push_str(&format!(
            "```{lang} file=\"{file}{part}\"{}\n```\n",
            code_options(block)
        ));
    }

    fn include(&self, block: &Block, out: &mut String) {
        let file = self.address(block.argument);
        let text = self.read(block.argument);
        let part = text.as_deref().and_then(|text| cut(text, block));
        match (part, text.as_deref()) {
            (Some(part), _) => out.push_str(&self.inner(part)),
            (None, _) if route::is_markdown(&file) => out.push_str(&format!("::include{{file=\"{file}\"}}\n")),
            (None, Some(text)) => out.push_str(&self.inner(frontmatter::body(text))),
            _ => {}
        }
    }

    fn picture(&self, block: &Block, out: &mut String) {
        let inner = self.inner(&block.body);
        let (caption, more) = inner.trim().split_once("\n\n").unwrap_or((inner.trim(), ""));
        let is_plain = !caption.contains(['[', '`', '*', '<', '$', '|', '"']);
        let caption = caption.split_whitespace().collect::<Vec<_>>().join(" ");
        let title = if is_plain && !caption.is_empty() {
            format!(" \"{caption}\"")
        } else {
            String::new()
        };
        let alt = block.option("alt").unwrap_or(if is_plain { &caption } else { "" });
        let digits = |value: &str| value.bytes().take_while(u8::is_ascii_digit).count();
        let width = block
            .option("width")
            .filter(|value| !value.ends_with('%') && digits(value) > 0)
            .map_or(String::new(), |value| format!("{{width={}}}", &value[..digits(value)]));
        let address = self.address(block.argument);
        let address = if block.argument.contains("://") {
            block.argument
        } else {
            &address
        };
        let picture = format!("![{}](<{address}>{title}){width}", balanced(alt));
        match block.option("target").filter(|target| target.contains("://")) {
            Some(target) => out.push_str(&format!("[{picture}]({target})\n")),
            None => out.push_str(&format!("{picture}\n")),
        }
        if !is_plain {
            out.push_str(&format!("\n{caption}\n"));
        }
        if !more.is_empty() {
            out.push_str(&format!("\n{more}\n"));
        }
    }

    /// The pages of a table of contents that the page itself shows.
    fn list(&self, block: &Block, out: &mut String) {
        if block.option("hidden").is_some() {
            return;
        }
        if let Some(caption) = block.option("caption") {
            out.push_str(&format!("**{caption}**\n\n"));
        }
        for line in block.body.lines().map(str::trim).filter(|line| !line.is_empty()) {
            let (title, target) = match line.strip_suffix('>').and_then(|line| line.rsplit_once('<')) {
                Some((title, target)) => (Some(title.trim()), target.trim()),
                None => (None, line),
            };
            if target.contains("://") {
                out.push_str(&format!("- [{}]({target})\n", balanced(title.unwrap_or(target))));
            } else if let Some(file) = self.page(target) {
                let title = title.map_or_else(|| title_of(&file, self.content), balanced);
                out.push_str(&format!("- [{title}]({})\n", relative(self.source, &file)));
            }
        }
    }

    fn card(&self, block: &Block, out: &mut String) {
        let (head, text) = block.body.split_once("^^^\n").unwrap_or(("", &block.body));
        let text = text.split("\n+++").next().unwrap_or(text);
        let title = match block.argument.trim() {
            "" => head.trim(),
            title => title,
        };
        let target = block.option("link").or_else(|| block.option("url"));
        let address = target.map(|target| match self.link(target, "") {
            Some((address, _)) => address,
            None => target.to_string(),
        });
        let options = address.map_or(String::new(), |address| format!("{{href=\"{address}\"}}"));
        let title = balanced(self.words(title).trim());
        fenced(&format!("card[{title}]{options}"), &self.inner(text), "", out);
    }

    /// Rows that start with `* -`, with a `-` for every other cell.
    fn list_table(&self, block: &Block, out: &mut String) {
        let mut rows: Vec<Vec<String>> = Vec::new();
        for line in block.body.lines() {
            let start = line
                .strip_prefix("* -")
                .or_else(|| line.strip_prefix("- -").or_else(|| line.strip_prefix("- *")));
            if let Some(cell) = start {
                rows.push(vec![cell.trim().to_string()]);
                continue;
            }
            let Some(row) = rows.last_mut() else { continue };
            match line.strip_prefix("  -").or_else(|| line.strip_prefix("  *")) {
                Some(cell) => row.push(cell.trim().to_string()),
                None => {
                    if let Some(cell) = row.last_mut().filter(|_| !line.trim().is_empty()) {
                        cell.push_str(if cell.is_empty() { "" } else { "<br>" });
                        cell.push_str(line.trim());
                    }
                }
            }
        }
        let width = rows.iter().map(Vec::len).max().unwrap_or(0);
        if width == 0 {
            return;
        }
        if !block.argument.is_empty() {
            out.push_str(&format!("**{}**\n\n", self.words(block.argument)));
        }
        let has_head = block.option("header-rows").is_some_and(|count| count != "0");
        if !has_head {
            out.push_str(&format!("{}|\n{}|\n", "| ".repeat(width), "|---".repeat(width)));
        }
        for (i, row) in rows.iter().enumerate() {
            for cell in row.iter().map(String::as_str).chain(std::iter::repeat("")).take(width) {
                out.push_str(&format!("| {} ", self.words(cell).replace('|', "\\|")));
            }
            out.push_str("|\n");
            if i == 0 && has_head {
                out.push_str(&format!("{}|\n", "|---".repeat(width)));
            }
        }
    }

    fn words(&self, text: &str) -> String {
        let mut out = String::new();
        self.line(text, &mut out);
        out
    }

    /// Writes a line, with the words between braces and backticks as what they stand for.
    fn line(&self, line: &str, out: &mut String) {
        let mut rest = line;
        while let Some(at) = rest.find(['{', '`', ']', '<']) {
            out.push_str(&rest[..at]);
            rest = &rest[at..];
            let used = match rest.as_bytes()[0] {
                b'`' => Some(span(rest)).inspect(|len| out.push_str(&rest[..*len])),
                b'{' => self.role(rest, out),
                b']' => self.named_link(rest, out),
                _ => self.project_link(rest, out),
            };
            let len = used.unwrap_or_else(|| {
                out.push_str(&rest[..1]);
                1
            });
            rest = &rest[len..];
        }
        out.push_str(rest);
    }

    /// `` {ref}`text <name>` ``. Returns how much of the text it was.
    fn role(&self, text: &str, out: &mut String) -> Option<usize> {
        let (name, rest) = text[1..].split_once('}')?;
        if !rest.starts_with('`') || !is_role(name) {
            return None;
        }
        let ticks = rest.bytes().take_while(|b| *b == b'`').count();
        let len = span(rest);
        if len < ticks * 2 {
            return None;
        }
        let inner = rest[ticks..len - ticks].trim();
        let used = name.len() + 2 + len;
        let (shown, target) = match inner.strip_suffix('>').and_then(|inner| inner.rsplit_once('<')) {
            Some((shown, target)) => (shown.trim(), target.trim()),
            None => ("", inner),
        };
        match name {
            "ref" | "numref" | "doc" | "any" | "std:ref" | "std:doc" | "hoverxref" => match self.link(target, shown) {
                Some((address, title)) => out.push_str(&format!("[{title}]({address})")),
                None => out.push_str(if shown.is_empty() { target } else { shown }),
            },
            "term" => out.push_str(if shown.is_empty() { target } else { shown }),
            "math" => out.push_str(&format!("${inner}$")),
            "eq" => out.push_str(&format!("[({inner})](#{})", id(inner))),
            "kbd" => out.push_str(&format!("<kbd>{inner}</kbd>")),
            "sub" | "sup" | "subscript" | "superscript" => {
                let tag = &name[..3];
                out.push_str(&format!("<{tag}>{inner}</{tag}>"));
            }
            "abbr" => match inner.strip_suffix(')').and_then(|inner| inner.split_once('(')) {
                Some((short, long)) => {
                    out.push_str(&format!("<abbr title=\"{}\">{}</abbr>", long.trim(), short.trim()));
                }
                None => out.push_str(inner),
            },
            "strong" | "guilabel" | "menuselection" => out.push_str(&format!("**{}**", inner.replace("-->", "→"))),
            "emphasis" | "dfn" => out.push_str(&format!("*{inner}*")),
            "del" | "delete" | "strike" => out.push_str(&format!("~~{inner}~~")),
            "underline" | "u" => out.push_str(&format!("<u>{inner}</u>")),
            "octicon" | "material-regular" | "material-outlined" | "fa" | "fas" | "fab" | "far" | "icon" => {}
            "download" | "button" => {
                let shown = if shown.is_empty() { target } else { shown };
                out.push_str(&format!("[{}]({target})", balanced(shown)));
            }
            "bdg" => out.push_str(inner),
            _ if name.starts_with("bdg-") => out.push_str(inner),
            _ if name.starts_with("cite") => out.push_str(&format!("[{inner}]")),
            _ => {
                let short = target
                    .strip_prefix('~')
                    .map(|name| name.rsplit('.').next().unwrap_or(name));
                let name = short.unwrap_or(target.trim_start_matches('!'));
                out.push_str(&format!("`{}`", if shown.is_empty() { name } else { shown }));
            }
        }
        Some(used)
    }

    /// `[text](name)`, where the name is not a file but one from `(name)=`.
    fn named_link(&self, text: &str, out: &mut String) -> Option<usize> {
        let target = text.strip_prefix("](")?;
        let end = target.find([')', ' '])?;
        let target = &target[..end];
        let is_name = !target.is_empty() && !target.contains("://") && !route::is_markdown(target);
        let label = target.trim_start_matches('#');
        let found = self.names().label(label, self.content).filter(|_| is_name)?;
        self.names().used_by(self.source);
        let is_empty = out.ends_with('[');
        if is_empty {
            out.push_str(found.title.as_deref().unwrap_or(label));
        }
        out.push_str(&format!("]({}", self.address_of(found, label)));
        Some(2 + end)
    }

    /// `<project:#name>` and `<doc:page>`.
    fn project_link(&self, text: &str, out: &mut String) -> Option<usize> {
        let (target, _) = text.strip_prefix("<project:")?.split_once('>')?;
        let (address, title) = self.link(target.trim_start_matches('#'), "")?;
        out.push_str(&format!("[{title}]({address})"));
        Some("<project:".len() + target.len() + 1)
    }

    /// The address behind a name or the path of a page, and the text for a link to it.
    fn link(&self, target: &str, shown: &str) -> Option<(String, String)> {
        self.names().used_by(self.source);
        if let Some(found) = self.names().label(target, self.content) {
            let title = match (shown, &found.title) {
                ("", Some(title)) => title.clone(),
                ("", None) => target.to_string(),
                (shown, _) => shown.to_string(),
            };
            return Some((self.address_of(found, target), balanced(&title)));
        }
        if target.contains("://") {
            return None;
        }
        let file = self.page(target)?;
        let title = if shown.is_empty() {
            title_of(&file, self.content)
        } else {
            balanced(shown)
        };
        Some((relative(self.source, &file), title))
    }

    fn address_of(&self, found: &labels::Label, name: &str) -> String {
        let page = if found.file == self.source {
            String::new()
        } else {
            relative(self.source, &found.file)
        };
        match found.is_page && !page.is_empty() {
            true => page,
            false => format!("{page}#{}", id(name)),
        }
    }

    fn page(&self, target: &str) -> Option<String> {
        let folder = if target.starts_with('/') {
            ""
        } else {
            route::parent_dir(self.source)
        };
        let path = files::resolve(folder, target.trim_start_matches('/'));
        let Found::File(file) = self.names().exact(&path)? else {
            return None;
        };
        route::is_page(&file).then_some(file)
    }

    fn names(&self) -> &super::names::Names {
        self.content.names()
    }
}

/// How a name is written as the id of an element.
fn id(name: &str) -> String {
    name.trim().replace([' ', '"', '<', '>'], "-")
}

/// The signs that open a block, and how many there are.
fn mark(text: &str) -> Option<(u8, usize)> {
    let ch = *text.as_bytes().first()?;
    let len = text.bytes().take_while(|b| *b == ch).count();
    (len >= 3 && matches!(ch, b':' | b'`' | b'~')).then_some((ch, len))
}

/// `{name} argument`.
fn named(head: &str) -> Option<(&str, &str)> {
    let (name, argument) = head.strip_prefix('{')?.split_once('}')?;
    let is_name = name.starts_with(|c: char| c.is_ascii_alphabetic())
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b':' | b'.'));
    is_name.then(|| (name, argument.trim()))
}

/// How long the code is that the text starts with, with its backticks.
fn span(text: &str) -> usize {
    let ticks = text.bytes().take_while(|b| *b == b'`').count();
    let mut at = ticks;
    while let Some(found) = text[at..].find('`').map(|i| at + i) {
        let own = text[found..].bytes().take_while(|b| *b == b'`').count();
        at = found + own;
        if own == ticks {
            return at;
        }
    }
    ticks
}

fn indent(text: &str, space: &str, out: &mut String) {
    for line in text.split_inclusive('\n') {
        if !line.trim().is_empty() {
            out.push_str(space);
        }
        out.push_str(line);
    }
    if !text.is_empty() && !text.ends_with('\n') {
        out.push('\n');
    }
}

/// The part of a text between the words that the options name.
fn cut<'t>(text: &'t str, block: &Block) -> Option<&'t str> {
    let after = block.option("start-after").or_else(|| block.option("start-at"));
    let before = block.option("end-before");
    if after.is_none() && before.is_none() {
        return None;
    }
    let from = after.map_or(Some(0), |mark| text.find(mark).map(|at| at + mark.len()))?;
    let from = if after.is_some() {
        from + text[from..].find('\n').map_or(0, |i| i + 1)
    } else {
        from
    };
    let to = before
        .and_then(|mark| text[from..].find(mark))
        .map_or(text.len(), |at| from + at);
    let to = text[from..to].rfind('\n').map_or(to, |i| from + i + 1);
    Some(&text[from..to])
}

fn code_options(block: &Block) -> String {
    let marked = block
        .option("emphasize-lines")
        .map(|lines| format!(" {{{}}}", lines.replace(' ', "")));
    let title = block
        .option("caption")
        .map(|title| format!(" title=\"{}\"", title.replace('"', "'").replace('`', "")));
    let numbers = block
        .option("linenos")
        .or_else(|| block.option("lineno-start"))
        .map(|_| " showLineNumbers");
    format!(
        "{}{}{}",
        title.unwrap_or_default(),
        marked.unwrap_or_default(),
        numbers.unwrap_or_default()
    )
}

fn code(block: &Block, name: &str, out: &mut String) {
    let lang = match block.argument.split_whitespace().next() {
        Some("none") | None if name == "code-cell" => "python",
        Some("none") | None => "txt",
        Some(lang) => lang,
    };
    let lang = if name == "parsed-literal" { "txt" } else { lang };
    fence(&format!("{lang}{}", code_options(block)), &block.body, out);
}

pub(super) fn fence(info: &str, body: &str, out: &mut String) {
    let runs = body
        .lines()
        .map(|line| line.trim_start().bytes().take_while(|b| *b == b'`').count());
    let ticks = "`".repeat(runs.max().unwrap_or(0).max(2) + 1);
    out.push_str(&format!("{ticks}{info}\n{}\n{ticks}\n", body.trim_matches('\n')));
}
