use serde_json::{Map, Value};

use crate::diagnostic::Diagnostic;
use crate::jsx;
use crate::lines::Lines;
use crate::literal;

#[derive(Debug, Clone)]
pub struct Directive {
    pub name: String,
    pub label: Option<String>,
    pub attrs: Map<String, Value>,
    /// The text it was made from. Not for a directive with content, which is shown when the name is unknown.
    pub written: Option<String>,
}

pub const MARKER_TAG: &str = "pc-dir";
pub const STASH_TAG: &str = "pc-raw";

/// HTML elements that the Markdown parser reads up to their closing tag.
const VERBATIM: [&str; 4] = ["pre", "script", "style", "textarea"];
/// HTML elements that start a block of plain HTML, which ends at a blank line.
const HTML_BLOCKS: [&str; 24] = [
    "address", "body", "caption", "col", "colgroup", "dd", "dialog", "dl", "dt", "fieldset", "form", "iframe",
    "legend", "li", "menu", "ol", "optgroup", "option", "table", "tbody", "td", "th", "tr", "ul",
];

#[derive(Debug)]
pub enum Stash {
    /// Only tags: an opening, closing or self-closing component on lines of its own.
    Tags(String),
    /// A whole component with inline content, such as `<Tab label="A">text</Tab>`.
    Element(String),
}

pub struct Prepassed {
    pub text: String,
    pub lines: Lines,
    pub directives: Vec<Directive>,
    pub stashes: Vec<Stash>,
    pub diagnostics: Vec<Diagnostic>,
}

/// A block that shows its content and the Markdown it was written in.
pub const DEMO: &str = "demo";

struct Container {
    colons: usize,
    name: String,
    line: u32,
    /// Where its content starts.
    start: usize,
}

struct Level {
    name: String,
    is_html: bool,
    indent: usize,
    shift: Option<usize>,
    outer_shift: usize,
}

/// Lines of plain HTML, which stay as they are.
struct RawHtml {
    /// Closing tag that ends the block. Without one it ends at a blank line.
    until: Option<String>,
    /// Elements inside with the name of the innermost open level.
    depth: usize,
}

struct Prepass<'b> {
    body: &'b str,
    pos: usize,
    line: u32,
    mdx: bool,
    fence: Option<(u8, usize, u32)>,
    open: Vec<Container>,
    levels: Vec<Level>,
    /// Where the content of the open list items starts.
    items: Vec<usize>,
    after_text: bool,
    last_closed: Option<(String, u32, u32)>,
    raw: Option<RawHtml>,
    out: Prepassed,
}

/// Put before a colon that starts a line of text. The Markdown parser takes `:badge[New]` below a paragraph for a
/// definition, although definitions have a space after the colon.
pub const TEXT_COLON: char = '\u{E002}';

/// Isolates block directives and component tags as markers, so that CommonMark keeps them as HTML blocks.
pub fn prepass(body: &str, mdx: bool, first_line: u32) -> Prepassed {
    let mut pass = Prepass {
        body,
        pos: 0,
        line: first_line,
        mdx,
        fence: None,
        open: Vec::new(),
        levels: Vec::new(),
        items: Vec::new(),
        after_text: false,
        last_closed: None,
        raw: None,
        out: Prepassed {
            text: String::with_capacity(body.len() + 256),
            lines: Lines::default(),
            directives: Vec::new(),
            stashes: Vec::new(),
            diagnostics: Vec::new(),
        },
    };
    while pass.pos < body.len() {
        pass.step();
    }
    pass.finish()
}

impl Prepass<'_> {
    fn step(&mut self) {
        let rest = &self.body[self.pos..];
        let line = &rest[..rest.find('\n').map_or(rest.len(), |i| i + 1)];
        let trimmed = line.trim_start_matches([' ', '\t']);
        let raw_indent = line.len() - trimmed.len();

        if let Some((ch, len, _)) = self.fence {
            if closes_fence(trimmed, ch, len) {
                self.fence = None;
            }
            self.copy(line, raw_indent);
            return;
        }
        if trimmed.trim_end().is_empty() {
            self.emit("\n");
            self.after_text = false;
            self.raw = self.raw.take().filter(|raw| raw.until.is_some());
            self.advance(line.len());
            return;
        }
        if let Some(level) = self.levels.last_mut()
            && !trimmed.starts_with("</")
        {
            let shift = raw_indent.saturating_sub(level.indent);
            level.shift = Some(level.shift.map_or(shift, |least| least.min(shift)));
        }
        let column = raw_indent.saturating_sub(self.shift());
        self.items.retain(|start| *start <= column);
        if let Some(width) = item_width(trimmed) {
            self.items.push(column + width);
        }
        if let Some((ch, len)) = opens_fence(trimmed) {
            self.fence = Some((ch, len, self.line));
            self.copy(line, raw_indent);
            return;
        }
        let first = trimmed.as_bytes()[0];
        let handled = match first {
            b'<' | b'{' if self.comment(raw_indent) => true,
            b'<' => self.component(raw_indent) || self.html_element(raw_indent),
            b':' => self.directive(line, trimmed, raw_indent),
            b'i' | b'e' if self.mdx && raw_indent == 0 => self.module_syntax(rest),
            _ => false,
        };
        if handled {
            return;
        }
        self.track_raw_html(trimmed);
        if self.raw.is_none() && self.trailing_close(line, raw_indent) {
            return;
        }
        if first == b':' && starts_text(trimmed) && raw_indent < self.shift() + 4 {
            let indent = raw_indent.saturating_sub(self.shift());
            self.emit(&format!("{}{TEXT_COLON}{trimmed}", " ".repeat(indent)));
            self.advance(line.len());
        } else {
            self.copy(line, raw_indent);
        }
        self.after_text = true;
    }

    fn shift(&self) -> usize {
        self.levels.last().map_or(0, |l| l.shift.unwrap_or(l.outer_shift))
    }

    fn emit(&mut self, text: &str) {
        self.out.lines.push(self.out.text.len(), self.line);
        self.out.text.push_str(text);
    }

    fn copy(&mut self, line: &str, raw_indent: usize) {
        let least = level_indent(&self.levels);
        let cut = self.shift().min(raw_indent.saturating_sub(least));
        self.emit(&line[cut..]);
        self.advance(line.len());
    }

    fn advance(&mut self, bytes: usize) {
        let passed = &self.body.as_bytes()[self.pos..self.pos + bytes];
        self.line += u32::try_from(passed.iter().filter(|b| **b == b'\n').count()).unwrap_or(0);
        self.pos += bytes;
    }

    /// Knows which lines the Markdown parser keeps as HTML, and which of them close the element around the block.
    fn track_raw_html(&mut self, line: &str) {
        if self.raw.is_none() {
            let name = jsx::html_name(line);
            let until = VERBATIM.contains(&name).then(|| format!("</{name}>"));
            let starts = !line.starts_with("</") && (until.is_some() || HTML_BLOCKS.contains(&name));
            if !starts && (self.after_text || name.is_empty() || !line.trim_end().ends_with('>')) {
                return;
            }
            self.raw = Some(RawHtml { until, depth: 0 });
        }
        let Some(raw) = &mut self.raw else { return };
        if let Some(until) = &raw.until {
            if line.contains(until.as_str()) {
                self.raw = None;
            }
            return;
        }
        let Some(level) = self.levels.last().filter(|l| l.is_html) else {
            return;
        };
        let opened = line.matches(&format!("<{}", level.name)).count();
        let closed = line.matches(&format!("</{}", level.name)).count();
        if closed > raw.depth + opened {
            self.levels.pop();
            self.raw = None;
            return;
        }
        raw.depth = raw.depth + opened - closed;
    }

    /// Takes the tags of an element such as `<div>` apart from its content, so that the content is read as Markdown.
    fn html_element(&mut self, raw_indent: usize) -> bool {
        let start = self.pos + raw_indent;
        let indent = raw_indent.saturating_sub(self.shift());
        let item = self.items.last().copied().unwrap_or(0);
        if self.raw.is_some() || indent.saturating_sub(item) > 3 {
            return false;
        }
        let Some(tag) = jsx::container_at(self.body, start) else {
            return false;
        };
        if tag.closing {
            let is_open = self.levels.iter().any(|l| l.is_html && l.name == tag.name);
            return is_open && self.closing_tags(start, raw_indent);
        }
        if tag.self_closing {
            return false;
        }
        let line_end = |at: usize| self.body[at..].find('\n').map_or(self.body.len(), |i| at + i + 1);
        let alone = self.body[tag.end..line_end(tag.end)].trim().is_empty();
        let is_text = jsx::is_text_element(&tag.name);
        if !alone || is_text {
            if let Some(end) = jsx::element_end(self.body, start, jsx::container_at) {
                let next = line_end(end);
                if !self.body[end..next].trim().is_empty() {
                    return false;
                }
                self.stash(indent, Stash::Element(self.body[start..end].to_string()));
                self.advance(next - self.pos);
                return true;
            }
            if is_text {
                return false;
            }
        }
        let next = if alone { line_end(tag.end) } else { tag.end };
        self.stash(indent, Stash::Tags(self.body[start..tag.end].to_string()));
        self.advance(next - self.pos);
        self.enter(tag.name, indent);
        true
    }

    fn marker(&mut self, indent: usize, marker: &str) {
        if !self.out.text.is_empty() && !self.out.text.ends_with('\n') {
            self.emit("\n");
        }
        self.emit("\n");
        self.emit(&format!("{}{marker}\n", " ".repeat(indent)));
        self.emit("\n");
        self.after_text = false;
    }

    fn stash(&mut self, indent: usize, stash: Stash) {
        let index = self.out.stashes.len();
        self.out.stashes.push(stash);
        self.marker(indent, &format!("<{STASH_TAG} n=\"{index}\" />"));
    }

    fn comment(&mut self, raw_indent: usize) -> bool {
        let rest = &self.body[self.pos + raw_indent..];
        let (open, close) = if rest.starts_with("<!--") {
            ("<!--", "-->")
        } else if rest.starts_with("{/*") {
            ("{/*", "*/}")
        } else {
            return false;
        };
        let Some(end) = rest[open.len()..].find(close).map(|i| i + open.len() + close.len()) else {
            let problem = Diagnostic::warning(
                "html/unclosed-comment",
                format!("this comment is never closed with {close}"),
            );
            self.out.diagnostics.push(problem.at(self.line));
            self.advance(raw_indent + rest.len());
            return true;
        };
        let tail = &rest[end..];
        let line_end = tail.find('\n').map_or(tail.len(), |i| i + 1);
        let blank = tail[..line_end].trim().is_empty();
        self.advance(raw_indent + end + if blank { line_end } else { 0 });
        true
    }

    fn component(&mut self, raw_indent: usize) -> bool {
        let start = self.pos + raw_indent;
        let indent = raw_indent.saturating_sub(self.shift());
        let Some(tag) = jsx::tag_at(self.body, start) else {
            return false;
        };
        let line_end = self.body[tag.end..]
            .find('\n')
            .map_or(self.body.len(), |i| tag.end + i + 1);
        let alone = self.body[tag.end..line_end].trim().is_empty();
        if tag.closing {
            return self.closing_tags(start, raw_indent);
        }
        if alone && !(tag.self_closing && self.after_text) {
            self.stash(indent, Stash::Tags(self.body[start..tag.end].to_string()));
            self.advance(line_end - self.pos);
            if !tag.self_closing {
                self.enter(tag.name, indent);
            }
            return true;
        }
        if self.after_text || tag.self_closing {
            return false;
        }
        if let Some(end) = jsx::element_end(self.body, start, jsx::tag_at) {
            let line_end = self.body[end..].find('\n').map_or(self.body.len(), |i| end + i + 1);
            if !self.body[end..line_end].trim().is_empty() {
                return false;
            }
            self.stash(indent, Stash::Element(self.body[start..end].to_string()));
            self.advance(line_end - self.pos);
            return true;
        }
        self.stash(indent, Stash::Tags(self.body[start..tag.end].to_string()));
        self.advance(tag.end - self.pos);
        self.enter(tag.name, indent);
        true
    }

    fn enter(&mut self, name: String, indent: usize) {
        let outer_shift = self.shift();
        self.levels.push(Level {
            is_html: name.starts_with(|c: char| c.is_ascii_lowercase()),
            name,
            indent,
            shift: None,
            outer_shift,
        });
    }

    fn closing_tags(&mut self, start: usize, raw_indent: usize) -> bool {
        let line_end = self.body[start..].find('\n').map_or(self.body.len(), |i| start + i + 1);
        let mut end = start;
        let mut names = Vec::new();
        let tag_at = |at| jsx::tag_at(self.body, at).or_else(|| jsx::container_at(self.body, at));
        while let Some(tag) = tag_at(end).filter(|t| t.closing && t.end <= line_end) {
            end = tag.end;
            names.push(tag.name);
        }
        if !self.body[end..line_end].trim().is_empty() {
            return false;
        }
        let mut indent = raw_indent.saturating_sub(self.shift());
        for name in &names {
            indent = self.leave(name).unwrap_or(indent);
        }
        self.stash(indent, Stash::Tags(self.body[start..end].to_string()));
        self.advance(line_end - self.pos);
        true
    }

    fn leave(&mut self, name: &str) -> Option<usize> {
        let index = self.levels.iter().rposition(|l| l.name == name)?;
        let indent = self.levels[index].indent;
        self.levels.truncate(index);
        Some(indent)
    }

    fn trailing_close(&mut self, line: &str, raw_indent: usize) -> bool {
        let Some(level) = self.levels.last() else { return false };
        let content = line.trim_end();
        if !content.ends_with('>') {
            return false;
        }
        let close = format!("</{}>", level.name);
        let Some(content) = content.strip_suffix(close.as_str()) else {
            return false;
        };
        if content.contains(&format!("<{}", level.name)) || content.matches('`').count() % 2 == 1 {
            return false;
        }
        let cut = raw_indent.min(self.shift());
        self.emit(&content[cut.min(content.len())..]);
        let indent = level_indent(&self.levels);
        self.levels.pop();
        self.stash(indent, Stash::Tags(close));
        self.advance(line.len());
        true
    }

    fn directive(&mut self, line: &str, trimmed: &str, raw_indent: usize) -> bool {
        let indent = raw_indent.saturating_sub(self.shift());
        if let Some(colons) = closing_colons(trimmed) {
            self.close_directive(colons, indent);
            self.advance(line.len());
            return true;
        }
        let Some((colons, mut directive)) = parse_block_open(trimmed) else {
            return false;
        };
        let index = self.out.directives.len();
        if colons == 2 {
            directive.written = Some(trimmed.trim_end().to_string());
            self.out.directives.push(directive);
            self.marker(indent, &format!("<{MARKER_TAG} n=\"{index}\" />"));
            self.advance(line.len());
            return true;
        }
        self.open.push(Container {
            colons,
            name: directive.name.clone(),
            line: self.line,
            start: self.pos + line.len(),
        });
        self.out.directives.push(directive);
        self.marker(indent, &format!("<{MARKER_TAG} n=\"{index}\">"));
        self.advance(line.len());
        true
    }

    fn close_directive(&mut self, colons: usize, indent: usize) {
        let exact = self.open.iter().rposition(|c| c.colons == colons);
        let target = exact.or_else(|| self.open.iter().rposition(|c| c.colons <= colons));
        let Some(target) = target else {
            self.stray_close(colons);
            return;
        };
        while self.open.len() > target + 1 {
            let Some(inner) = self.open.pop() else { break };
            let message = format!(
                "`{}{}` opened on line {} is still open when `{}` closes the block around it",
                ":".repeat(inner.colons),
                inner.name,
                inner.line,
                ":".repeat(colons)
            );
            let problem = Diagnostic::warning("directive/unclosed", message).hint(format!(
                "Close it with `{}` on its own line first.",
                ":".repeat(inner.colons)
            ));
            self.out.diagnostics.push(problem.at(self.line));
            self.marker(indent, &format!("</{MARKER_TAG}>"));
        }
        if let Some(closed) = self.open.pop() {
            if closed.name == DEMO {
                self.source_of_demo(closed.start, indent);
            }
            self.last_closed = Some((closed.name, closed.line, self.line));
        }
        self.marker(indent, &format!("</{MARKER_TAG}>"));
    }

    /// Puts the source of a demo below its result, as a code block.
    fn source_of_demo(&mut self, start: usize, indent: usize) {
        let block = source_block(&self.body[start..self.pos]);
        self.emit("\n");
        for line in block.split_inclusive('\n') {
            self.emit(&format!("{}{line}", " ".repeat(indent)));
        }
    }

    fn stray_close(&mut self, colons: usize) {
        let mut problem = Diagnostic::warning(
            "directive/stray-close",
            format!("there is no open block for this `{}` to close", ":".repeat(colons)),
        );
        if let Some((name, opened, closed)) = &self.last_closed {
            problem = problem.hint(format!(
                "`{name}` from line {opened} already ended on line {closed}. An outer block needs more colons than the blocks inside it."
            ));
        }
        self.out.diagnostics.push(problem.at(self.line));
    }

    fn module_syntax(&mut self, rest: &str) -> bool {
        let Some(end) = module_statement(rest) else {
            return false;
        };
        self.emit("\n");
        self.advance(end);
        true
    }

    fn finish(mut self) -> Prepassed {
        if let Some((ch, len, line)) = self.fence {
            let fence = char::from(ch).to_string().repeat(len);
            let problem = Diagnostic::warning(
                "code/unclosed",
                format!("the code block opened with {fence} is never closed"),
            );
            self.out.diagnostics.push(problem.at(line));
        }
        while let Some(container) = self.open.pop() {
            let fence = ":".repeat(container.colons);
            let problem = Diagnostic::warning(
                "directive/unclosed",
                format!("`{fence}{}` is never closed", container.name),
            );
            self.out.diagnostics.push(
                problem
                    .at(container.line)
                    .hint(format!("Add `{fence}` on its own line where the block ends.")),
            );
            self.marker(0, &format!("</{MARKER_TAG}>"));
        }
        self.out
    }
}

/// The width of the mark of a list item, with the space after it.
fn item_width(line: &str) -> Option<usize> {
    let digits = line.bytes().take_while(u8::is_ascii_digit).count();
    let mark = match line.as_bytes().get(digits)? {
        b'-' | b'*' | b'+' if digits == 0 => 1,
        b'.' | b')' if (1..=9).contains(&digits) => digits + 1,
        _ => return None,
    };
    let rest = &line[mark..];
    let spaces = rest.len() - rest.trim_start_matches(' ').len();
    match spaces {
        0 => None,
        1..=4 => Some(mark + spaces),
        _ => Some(mark + 1),
    }
}

fn level_indent(levels: &[Level]) -> usize {
    levels.last().map_or(0, |l| l.indent)
}

/// Length of an `import` or `export` statement at the start of the text, including its line break.
pub fn module_statement(text: &str) -> Option<usize> {
    let first = text.lines().next()?;
    let is_import = first.strip_prefix("import ").is_some_and(|rest| {
        let rest = rest.trim_start();
        rest.starts_with(['"', '\'', '{', '*']) || rest.contains(" from ") && rest.contains(['"', '\''])
    });
    let is_export = first.strip_prefix("export ").is_some_and(|rest| {
        [
            "const ",
            "let ",
            "var ",
            "function",
            "default ",
            "async ",
            "class ",
            "type ",
            "interface ",
            "{",
            "*",
        ]
        .iter()
        .any(|keyword| rest.starts_with(keyword))
    });
    if !is_import && !is_export {
        return None;
    }
    let mut depth = 0i32;
    let mut used = 0;
    for line in text.split_inclusive('\n') {
        depth += line.matches(['{', '(', '[']).count() as i32 - line.matches(['}', ')', ']']).count() as i32;
        used += line.len();
        if depth <= 0 {
            return Some(used);
        }
    }
    text.find('\n').map(|i| i + 1).or(Some(text.len()))
}

/// Markdown as a code block, between backticks that do not occur in it.
pub fn source_block(source: &str) -> String {
    let ticks = |line: &str| line.trim_start().bytes().take_while(|&b| b == b'`').count();
    let fence = "`".repeat(source.lines().map(ticks).max().unwrap_or(0).max(2) + 1);
    let lines = || source.trim_matches('\n').lines();
    let depth = |line: &str| line.len() - line.trim_start_matches(' ').len();
    let indent = lines()
        .filter(|line| !line.trim().is_empty())
        .map(depth)
        .min()
        .unwrap_or(0);
    let text: String = lines()
        .map(|line| format!("{}\n", &line[indent.min(depth(line))..]))
        .collect();
    format!("{fence}md\n{text}{fence}\n")
}

/// Also finds a fence that is the first thing in an item of a list, such as "- ```js".
pub fn opens_fence(line: &str) -> Option<(u8, usize)> {
    let line = match line.strip_prefix("- ").or_else(|| line.strip_prefix("* ")) {
        Some(item) => item.trim_start(),
        None => line,
    };
    let ch = *line.as_bytes().first()?;
    if ch != b'`' && ch != b'~' {
        return None;
    }
    let len = line.bytes().take_while(|&b| b == ch).count();
    if len < 3 {
        return None;
    }
    if ch == b'`' && line[len..].contains('`') {
        return None;
    }
    Some((ch, len))
}

pub fn closes_fence(line: &str, ch: u8, len: usize) -> bool {
    let count = line.bytes().take_while(|&b| b == ch).count();
    count >= len && line[count..].trim().is_empty()
}

/// A line with a colon in front is text, unless it is a definition or the line under the head of a table.
fn starts_text(line: &str) -> bool {
    let is_definition = line[1..].starts_with([' ', '\t', '\n', '\r']);
    let is_delimiter_row = line
        .bytes()
        .all(|byte| matches!(byte, b':' | b'-' | b'|' | b' ' | b'\t' | b'\r' | b'\n'));
    !is_definition && !is_delimiter_row
}

pub fn closing_colons(line: &str) -> Option<usize> {
    let count = line.bytes().take_while(|&b| b == b':').count();
    if count < 3 || !line[count..].trim().is_empty() {
        return None;
    }
    Some(count)
}

pub fn parse_block_open(line: &str) -> Option<(usize, Directive)> {
    let colons = line.bytes().take_while(|&b| b == b':').count();
    if colons < 2 {
        return None;
    }
    let after = &line[colons..];
    let name = if colons > 2 {
        after.trim_start_matches(' ')
    } else {
        after
    };
    let (mut directive, used) = parse_directive(name)?;
    let rest = name[used..].trim();
    if rest.is_empty() {
        return Some((colons, directive));
    }
    if colons == 2 || directive.label.is_some() || !name[used..].starts_with(' ') {
        return None;
    }
    let (label, attrs) = split_trailing_attrs(rest);
    directive.attrs.extend(attrs);
    directive.label = Some(label.to_string()).filter(|l| !l.is_empty());
    Some((colons, directive))
}

fn split_trailing_attrs(text: &str) -> (&str, Map<String, Value>) {
    let start = text.ends_with('}').then(|| text.rfind('{')).flatten();
    match start {
        Some(start) => (text[..start].trim_end(), parse_attrs(&text[start + 1..text.len() - 1])),
        None => (text, Map::new()),
    }
}

pub fn parse_directive(src: &str) -> Option<(Directive, usize)> {
    let bytes = src.as_bytes();
    if !bytes.first()?.is_ascii_alphabetic() {
        return None;
    }
    let name_len = bytes
        .iter()
        .take_while(|b| b.is_ascii_alphanumeric() || **b == b'-' || **b == b'_')
        .count();
    let name = src[..name_len].to_string();
    let mut pos = name_len;
    let mut label = None;
    if bytes.get(pos) == Some(&b'[') {
        let end = matching(src, pos, b'[', b']')?;
        label = Some(src[pos + 1..end].to_string());
        pos = end + 1;
    }
    let mut attrs = Map::new();
    if bytes.get(pos) == Some(&b'{') {
        let end = matching(src, pos, b'{', b'}')?;
        attrs = parse_attrs(&src[pos + 1..end]);
        pos = end + 1;
    }
    let directive = Directive {
        name,
        label,
        attrs,
        written: None,
    };
    Some((directive, pos))
}

pub fn matching(src: &str, start: usize, open: u8, close: u8) -> Option<usize> {
    let bytes = src.as_bytes();
    let mut depth = 0usize;
    let mut quote: Option<u8> = None;
    let mut i = start;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'\\' {
            i += 2;
            continue;
        }
        if let Some(q) = quote {
            if b == q {
                quote = None;
            }
            i += 1;
            continue;
        }
        if open == b'[' && b == b'`' {
            let ticks = bytes[i..].iter().take_while(|b| **b == b'`').count();
            let fence = "`".repeat(ticks);
            i += ticks + src[i + ticks..].find(&fence).map_or(0, |end| end + ticks);
            continue;
        }
        if open == b'{' && (b == b'"' || b == b'\'') {
            quote = Some(b);
        } else if b == open {
            depth += 1;
        } else if b == close {
            depth -= 1;
            if depth == 0 {
                return Some(i);
            }
        }
        i += 1;
    }
    None
}

pub fn parse_attrs(src: &str) -> Map<String, Value> {
    let mut attrs = Map::new();
    let bytes = src.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i].is_ascii_whitespace() {
            i += 1;
            continue;
        }
        let start = i;
        while i < bytes.len() && !bytes[i].is_ascii_whitespace() && bytes[i] != b'=' {
            i += 1;
        }
        let key = &src[start..i];
        if bytes.get(i) != Some(&b'=') {
            insert_flag(&mut attrs, key);
            continue;
        }
        i += 1;
        let (value, next) = read_value(src, i);
        attrs.insert(key.to_string(), value);
        i = next;
    }
    attrs
}

fn insert_flag(attrs: &mut Map<String, Value>, key: &str) {
    if let Some(id) = key.strip_prefix('#') {
        attrs.insert("id".into(), Value::String(id.into()));
        return;
    }
    if let Some(class) = key.strip_prefix('.') {
        let joined = match attrs.get("class") {
            Some(Value::String(existing)) => format!("{existing} {class}"),
            _ => class.to_string(),
        };
        attrs.insert("class".into(), Value::String(joined));
        return;
    }
    attrs.insert(key.to_string(), Value::Bool(true));
}

fn read_value(src: &str, start: usize) -> (Value, usize) {
    let bytes = src.as_bytes();
    let Some(&q) = bytes.get(start) else {
        return (Value::String(String::new()), start);
    };
    if q == b'"' || q == b'\'' {
        let end = src[start + 1..].find(q as char).map_or(src.len(), |e| start + 1 + e);
        let text = src[start + 1..end].to_string();
        return (Value::String(text), (end + 1).min(src.len()));
    }
    let end = src[start..]
        .find(|c: char| c.is_ascii_whitespace())
        .map_or(src.len(), |e| start + e);
    (literal::scalar(&src[start..end]), end)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pass(body: &str) -> Prepassed {
        prepass(body, true, 1)
    }

    fn problems(body: &str) -> Vec<(Option<u32>, String)> {
        pass(body).diagnostics.iter().map(|d| (d.line, d.text())).collect()
    }

    #[test]
    fn container_markers_respect_code_fences() {
        let p = pass(":::info[Title]{open}\nHi\n:::\n```md\n:::warning\n```\n");
        assert_eq!(p.directives.len(), 1);
        assert_eq!(p.directives[0].name, "info");
        assert_eq!(p.directives[0].label.as_deref(), Some("Title"));
        assert!(p.text.contains("<pc-dir n=\"0\">"));
        assert!(p.text.contains("</pc-dir>"));
        assert!(p.text.contains(":::warning"));
    }

    #[test]
    fn a_demo_ends_with_its_own_source() {
        let p = pass("::::demo\n:::tip\nHi\n:::\n\n```js\na();\n```\n::::\nafter\n");
        let source = "````md\n:::tip\nHi\n:::\n\n```js\na();\n```\n````\n";
        assert!(p.text.contains(source), "{}", p.text);
        assert_eq!(p.directives.len(), 2);
        let after = p.text.find("after").unwrap_or_default();
        assert_eq!(p.lines.at(after), 10);
        assert_eq!(source_block("  - a\n    - b\n"), "```md\n- a\n  - b\n```\n");
    }

    #[test]
    fn nested_with_more_colons() {
        let p = pass("::::details[A]\n:::info\nx\n:::\n::::\n");
        assert_eq!(p.directives.len(), 2);
        assert_eq!(p.text.matches("</pc-dir>").count(), 2);
        assert!(p.diagnostics.is_empty());
    }

    #[test]
    fn titles_as_written_for_other_tools() {
        let p = pass("::: tip Use this {open}\nx\n:::\n:::note Heads up\nx\n:::\n");
        assert_eq!(p.directives[0].label.as_deref(), Some("Use this"));
        assert_eq!(p.directives[0].attrs["open"], true);
        assert_eq!(p.directives[1].label.as_deref(), Some("Heads up"));
    }

    #[test]
    fn unclosed_blocks_name_their_line() {
        assert_eq!(
            problems("a\n\n:::tip\ntext\n"),
            [(
                Some(3),
                "`:::tip` is never closed. Add `:::` on its own line where the block ends.".into()
            )]
        );
        let inner = problems("::::details\n:::tip\ntext\n::::\n");
        assert_eq!(inner.len(), 1);
        assert!(inner[0].1.starts_with("`:::tip` opened on line 2 is still open"));
        let stray = problems(":::tip\ntext\n:::\n\n:::\n");
        assert_eq!(stray[0].0, Some(5));
        assert!(stray[0].1.contains("`tip` from line 1 already ended on line 3"));
    }

    #[test]
    fn attrs() {
        let a = parse_attrs("#x .a .b open reason=\"why not\" start=50 loop=false v=1.20 q=\"5\"");
        assert_eq!(a["id"], "x");
        assert_eq!(a["class"], "a b");
        assert_eq!(a["open"], true);
        assert_eq!(a["reason"], "why not");
        assert_eq!(a["start"], 50);
        assert_eq!(a["loop"], false);
        assert_eq!(a["v"], "1.20");
        assert_eq!(a["q"], "5");
    }

    #[test]
    fn strips_modules_but_not_prose() {
        let p =
            pass("import {\n  A,\n} from 'a';\nexport const x = {\n  y: 1,\n};\n\nexport your data from the menu\n");
        assert!(!p.text.contains("import"));
        assert!(!p.text.contains("y: 1"));
        assert!(p.text.contains("export your data"));
        assert_eq!(p.lines.at(p.text.find("export your").unwrap()), 8);
    }

    #[test]
    fn comments_disappear_with_everything_inside() {
        let p = pass("a\n<!--\n:::tip\n<Tabs>\n-->\nb\n{/* c */}\nd\n");
        assert_eq!(p.text, "a\nb\nd\n");
        assert_eq!(p.lines.at(p.text.find('b').unwrap()), 6);
        assert!(p.directives.is_empty() && p.stashes.is_empty());
    }

    #[test]
    fn component_content_loses_its_indentation() {
        let p = pass("<Tabs>\n  <Tab label=\"A\">\n\n    - one\n      - two\n\n  </Tab>\n</Tabs>\n");
        assert_eq!(p.stashes.len(), 4);
        assert!(p.text.contains("\n- one\n  - two\n"), "{}", p.text);
    }

    #[test]
    fn code_that_stands_left_of_its_fence_stays_in_the_list() {
        let p = pass(
            "1. a\n\n    <Tabs>\n      <Tab label=\"A\">\n      ```sh\n    npm\n      ```\n      </Tab>\n    </Tabs>\n",
        );
        assert!(p.text.contains("\n    ```sh\n    npm\n    ```\n"), "{}", p.text);
    }

    #[test]
    fn elements_in_a_list_inside_components() {
        let p = pass(
            "<Steps>\n      1. Use:\n\n          <details>\n          ```astro\n          <A></A>\n          ```\n          </details>\n</Steps>\n",
        );
        assert_eq!(p.stashes.len(), 4, "{}", p.text);
        assert_eq!(pass("text\n\n    <details>\n    </details>\n").stashes.len(), 0);
    }

    #[test]
    fn lines_survive_inserted_markers() {
        let p = pass("one\n:::tip\nthree\n:::\nfive\n");
        assert_eq!(p.lines.at(p.text.find("three").unwrap()), 3);
        assert_eq!(p.lines.at(p.text.find("five").unwrap()), 5);
    }
}
