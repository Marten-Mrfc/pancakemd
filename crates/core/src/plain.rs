//! Turns the source of a page into Markdown that reads well on its own, for the `.md` copies and `llms-full.txt`.

use std::borrow::Cow;

use memchr::memchr2;
use serde_json::{Map, Value};

use crate::code::{files, inline_lang};
use crate::directive::{
    DEMO, Directive, closes_fence, closing_colons, module_statement, opens_fence, parse_block_open, source_block,
};
use crate::inline::{Variables, directive_at, mark_end};
use crate::jsx::{self, Token, parse_tag};
use crate::{foreign, frontmatter, route};

const ASIDES: [&str; 14] = [
    "info",
    "note",
    "tip",
    "important",
    "success",
    "warning",
    "caution",
    "danger",
    "example",
    "experimental",
    "important",
    "deprecated",
    "bug",
    "performance",
];
const HIDDEN_ANGLE: char = '\u{E001}';

/// What the rest of the site knows, needed to write a page as plain Markdown.
pub trait Host {
    /// The address that a link or image should have in the copy.
    fn link(&self, source: &str, url: &str) -> String;
    /// Title and description of the page that a link goes to.
    fn page(&self, source: &str, url: &str) -> Option<(&str, Option<&str>)>;
    /// The text of a file in the content folder.
    fn read(&self, path: &str) -> Option<String>;
    /// The same for a page that another one includes.
    fn part(&self, path: &str) -> Option<String> {
        self.read(path)
    }
    /// The list that `::options` stands for.
    fn options(&self, _source: &str, _props: &Map<String, Value>) -> Option<String> {
        None
    }
    /// The list that `::pages` stands for.
    fn pages(&self, _source: &str, _props: &Map<String, Value>) -> Option<String> {
        None
    }
    /// The terms that `<Glossary />` shows.
    fn glossary(&self, _source: &str) -> Option<String> {
        None
    }
    /// The list that `::posts` stands for.
    fn posts(&self, _source: &str, _props: &Map<String, Value>) -> Option<String> {
        None
    }
}

pub struct Plain<'p> {
    pub source: &'p str,
    pub vars: Cow<'p, Variables>,
    pub host: &'p dyn Host,
    /// The files around an included file, so that a loop ends.
    pub included: Vec<String>,
}

#[derive(Debug)]
enum Node {
    Text(String),
    Code(String),
    Block(Block),
}

#[derive(Debug, Default)]
struct Block {
    indent: String,
    name: String,
    props: Map<String, Value>,
    /// The tag as written, for a component that has nothing else to show.
    raw: String,
    children: Vec<Node>,
    is_directive: bool,
    is_inline: bool,
}

/// Marks a group of blocks that say the same in several languages. The Markdown copy and search take only the first.
pub const ALTERNATIVES: &str = "alternatives";

pub fn to_markdown(body: &str, options: &Plain) -> String {
    let nodes = Reader::read(
        &strip_comments(body, options.source.ends_with(".mdx")),
        options.source.ends_with(".mdx"),
    );
    let mut out = options.nodes(&nodes);
    out.truncate(out.trim_end().len());
    out.trim_start_matches('\n').to_string()
}

struct Reader {
    stack: Vec<Block>,
    colons: Vec<usize>,
    text: String,
}

impl Reader {
    fn read(body: &str, mdx: bool) -> Vec<Node> {
        let mut reader = Reader {
            stack: vec![Block::default()],
            colons: Vec::new(),
            text: String::new(),
        };
        let mut fence: Option<(u8, usize)> = None;
        let mut code = String::new();
        let mut demo: Option<usize> = None;
        let mut rest = body;
        while !rest.is_empty() {
            if mdx
                && fence.is_none()
                && let Some(end) = module_statement(rest)
            {
                rest = &rest[end..];
                continue;
            }
            let (line, after) = rest.split_at(rest.find('\n').map_or(rest.len(), |i| i + 1));
            rest = after;
            let trimmed = line.trim_start();
            if let Some(colons) = demo {
                if fence.is_none() && closing_colons(trimmed).is_some_and(|count| count >= colons) {
                    demo = None;
                    reader.push(Node::Code(source_block(&std::mem::take(&mut code))));
                    continue;
                }
                code.push_str(line);
                fence = match fence {
                    Some((ch, len)) => (!closes_fence(trimmed, ch, len)).then_some((ch, len)),
                    None => opens_fence(trimmed),
                };
                continue;
            }
            if let Some((ch, len)) = fence {
                code.push_str(line);
                if closes_fence(trimmed, ch, len) {
                    fence = None;
                    reader.push(Node::Code(std::mem::take(&mut code)));
                }
                continue;
            }
            demo = parse_block_open(trimmed)
                .filter(|(colons, directive)| *colons > 2 && directive.name == DEMO)
                .map(|(colons, _)| colons);
            if demo.is_some() {
                reader.flush();
                continue;
            }
            if let Some(opened) = opens_fence(trimmed) {
                reader.flush();
                fence = Some(opened);
                code.push_str(line);
                continue;
            }
            reader.line(line, trimmed);
        }
        reader.flush();
        if !code.is_empty() {
            reader.push(Node::Code(code));
        }
        while reader.stack.len() > 1 {
            reader.close_top();
        }
        reader.stack.pop().map(|root| root.children).unwrap_or_default()
    }

    fn line(&mut self, line: &str, trimmed: &str) {
        let indent = &line[..line.len() - trimmed.len()];
        if let Some(colons) = closing_colons(trimmed)
            && self.colons.last().is_some_and(|top| colons >= *top)
        {
            self.flush();
            self.colons.pop();
            self.close(|block| block.is_directive);
            return;
        }
        if let Some((colons, Directive { name, label, attrs, .. })) = parse_block_open(trimmed) {
            self.flush();
            let mut props = attrs;
            if let Some(label) = label {
                props.insert("label".into(), Value::String(label));
            }
            let block = Block {
                indent: indent.to_string(),
                name,
                props,
                raw: trimmed.trim_end().to_string(),
                is_directive: true,
                ..Block::default()
            };
            if colons == 2 {
                self.push(Node::Block(block));
                return;
            }
            self.colons.push(colons);
            self.stack.push(block);
            return;
        }
        self.text.push_str(line);
    }

    fn push(&mut self, node: Node) {
        if let Some(top) = self.stack.last_mut() {
            top.children.push(node);
        }
    }

    fn close(&mut self, matches: impl Fn(&Block) -> bool) {
        let Some(index) = self.stack.iter().skip(1).rposition(matches) else {
            return;
        };
        while self.stack.len() > index + 1 {
            self.close_top();
        }
    }

    fn close_top(&mut self) {
        if let Some(block) = self.stack.pop() {
            self.push(Node::Block(block));
        }
    }

    /// Splits the text read so far on component tags. Tags in inline code are text.
    fn flush(&mut self) {
        let text = std::mem::take(&mut self.text);
        if text.is_empty() {
            return;
        }
        if !text.contains('<') {
            self.push(Node::Text(text));
            return;
        }
        let hidden: String = code_spans(&text)
            .map(|(part, is_code)| {
                if is_code {
                    part.replace('<', "\u{E001}")
                } else {
                    part.to_string()
                }
            })
            .collect();
        let shown = |text: &str| text.replace(HIDDEN_ANGLE, "<");
        let mut errors = Vec::new();
        let mut done = 0;
        let mut at = 0;
        while let Some(found) = hidden[at..].find('<').map(|i| at + i) {
            let Some((token, end)) = parse_tag(&hidden, found, &mut errors) else {
                at = found + 1;
                continue;
            };
            if done < found {
                self.push(Node::Text(shown(&hidden[done..found])));
            }
            self.token(token, &hidden[..found], shown(&hidden[found..end]));
            done = end;
            at = end;
        }
        if done < hidden.len() {
            self.push(Node::Text(shown(&hidden[done..])));
        }
    }

    fn token(&mut self, token: Token, before: &str, raw: String) {
        match token {
            Token::Raw(_) => {}
            Token::Close { name } => self.close(|block| !block.is_directive && block.name == name),
            Token::Open {
                name,
                props,
                self_closing,
            } => {
                let line = before.rsplit('\n').next().unwrap_or_default();
                let block = Block {
                    indent: line.chars().take_while(|c| c.is_whitespace()).collect(),
                    name,
                    props,
                    raw,
                    is_inline: !line.trim().is_empty() && !line.trim_end().ends_with('>'),
                    ..Block::default()
                };
                if self_closing {
                    self.push(Node::Block(block));
                } else {
                    self.stack.push(block);
                }
            }
        }
    }
}

impl Plain<'_> {
    fn nodes(&self, nodes: &[Node]) -> String {
        let mut out = String::new();
        for node in nodes {
            match node {
                Node::Text(text) => push_text(&mut out, &self.text(text)),
                Node::Code(code) => {
                    let filled = files::expand(code, self.source, |path| self.host.read(path));
                    let fence = filled.as_deref().unwrap_or(code);
                    out.push_str(crate::code::without_hidden(fence).as_deref().unwrap_or(fence));
                }
                Node::Block(block) if block.is_inline => out.push_str(self.block(block).trim()),
                Node::Block(block) => push_block(&mut out, &block.indent, &self.block(block)),
            }
        }
        out
    }

    fn block(&self, block: &Block) -> String {
        let is_code = |node: &&Node| matches!(node, Node::Code(_));
        let first = block.children.iter().find(is_code);
        let body = match first.filter(|_| block.props.contains_key(ALTERNATIVES)) {
            Some(code) => dedent(&self.nodes(std::slice::from_ref(code))),
            None => dedent(&self.nodes(&block.children)),
        };
        let text_of =
            |value| Value::as_str(value).or_else(|| jsx::element_source(value).filter(|v| !v.starts_with('<')));
        let prop = |name: &str| block.props.get(name).and_then(text_of).filter(|v| !v.is_empty());
        let label = ["label", "title", "name", "summary"]
            .into_iter()
            .find_map(prop)
            .map(|l| self.text(l));
        if block.is_directive && block.name == "include" {
            return prop("file")
                .or(prop("label"))
                .and_then(|file| self.include(file, &block.props))
                .unwrap_or_default();
        }
        let name: String = block.name.to_ascii_lowercase().replace(['-', '_'], "");
        if name == "options"
            && let Some(list) = self.host.options(self.source, &block.props)
        {
            return list;
        }
        if name == "pages"
            && let Some(list) = self.host.pages(self.source, &block.props)
        {
            return list;
        }
        if name == "glossary"
            && let Some(list) = self.host.glossary(self.source)
        {
            return list;
        }
        if name == "posts"
            && let Some(list) = self.host.posts(self.source, &block.props)
        {
            return list;
        }
        if let Some(out) = self.worded(&name, block, label.as_deref(), &body) {
            return out;
        }
        if ASIDES.contains(&name.as_str()) {
            let kind = format!("{}{}", name[..1].to_ascii_uppercase(), &name[1..]);
            let title = label.map_or_else(|| format!("**{kind}**"), |label| format!("**{kind}:** {label}"));
            return quote(&join(&title, &body));
        }
        if name == "endpoint" {
            return endpoint(&block.props, |to| {
                (self.url(to), self.host.page(self.source, to).map(|(title, _)| title))
            });
        }
        let source = ["src", "img", "image"]
            .into_iter()
            .find_map(prop)
            .map(|src| self.url(src));
        let alt = prop("alt")
            .map(str::to_string)
            .or_else(|| label.clone())
            .unwrap_or_default();
        match (name.as_str(), &source) {
            ("icon" | "searchfield", _) => return String::new(),
            ("kbd" | "cmd", _) if body.is_empty() => {
                return label.map(|label| format!("`{label}`")).unwrap_or_default();
            }
            ("hotspots", _) => return heading(label, &without_positions(&body)),
            ("image" | "img" | "zoom", Some(src)) => return join(&format!("![{alt}]({src})"), &body),
            (_, Some(src)) if block.children.is_empty() => {
                let text = if alt.is_empty() { src } else { &alt };
                return format!("[{text}]({src})");
            }
            _ => {}
        }
        let has_target = ["href", "to", "link"].into_iter().any(|name| prop(name).is_some());
        if block.children.is_empty() && label.is_none() && !has_target {
            return if block.is_directive {
                String::new()
            } else {
                block.raw.clone()
            };
        }
        let target = ["href", "to", "link"].into_iter().find_map(prop);
        let page = target.and_then(|target| self.host.page(self.source, target));
        let label = label.or_else(|| page.map(|(title, _)| title.to_string()));
        let title = match (label, target) {
            (Some(label), Some(href)) => Some(format!("[{label}]({})", self.url(href))),
            (label, _) => label,
        };
        let detail = ["description", "reason"]
            .into_iter()
            .find_map(prop)
            .map(|text| self.text(text));
        let detail = detail.or_else(|| page.filter(|_| body.is_empty())?.1.map(str::to_string));
        let date = prop("date").map(|date| format!(" ({date})")).unwrap_or_default();
        let title = title.map(|title| format!("{title}{date}"));
        heading(title, &detail.map_or(body.clone(), |detail| join(&detail, &body)))
    }

    /// Blocks whose look says something that their text does not, such as who it is for or that an answer is right.
    fn worded(&self, name: &str, block: &Block, label: Option<&str>, body: &str) -> Option<String> {
        let text = |key: &str| block.props.get(key).and_then(Value::as_str).filter(|v| !v.is_empty());
        let choice = || block.props.iter().find(|(key, _)| *key != "label");
        let bold = |title: &str| format!("**{}**", title.replace("**", ""));
        let out = match name {
            "only" => {
                let title = label.map(str::to_string).or_else(|| {
                    let (key, value) = choice()?;
                    Some(format!("Only for {key}: {}", listed_values(value.as_str()?)))
                })?;
                join(&bold(&title), body)
            }
            "choose" => {
                let (_, value) = choice()?;
                let title = label.unwrap_or("Choose");
                format!("**{title}:** {}", listed_values(value.as_str()?))
            }
            "since" => format!("(since {})", label?),
            "requires" => join(&format!("**Requires:** {}", label?), body),
            "update" => {
                let date = text("date").map(|date| format!(" ({date})")).unwrap_or_default();
                let tags = text("tags").map(|tags| format!("Tags: {}", listed_values(tags)));
                let body = tags.map_or_else(|| body.to_string(), |tags| join(&tags, body));
                join(&format!("## {}{date}", label.unwrap_or("Update")), &body)
            }
            "quote" => {
                let who: Vec<String> = [label.map(str::to_string), text("role").map(|role| self.text(role))]
                    .into_iter()
                    .flatten()
                    .collect();
                if who.is_empty() {
                    return Some(quote(body));
                }
                quote(&format!("{body}\n\n— {}", who.join(", ")))
            }
            "quiz" => {
                let title = label.map_or_else(|| "Quiz".to_string(), |label| format!("Quiz: {label}"));
                join(
                    &format!("{} (the ticked answers are the right ones)", bold(&title)),
                    body,
                )
            }
            "compare" => join(&bold(&format!("Compare: {}", label?.replace('|', " / "))), body),
            "videoplayer" => {
                let src = self.url(text("src")?);
                let title = text("alt").map(str::to_string).or_else(|| label.map(str::to_string));
                let title = title.map_or_else(|| "Video".to_string(), |title| format!("Video: {title}"));
                let captions = text("captions").map(|file| format!(" ([captions]({}))", self.url(file)));
                format!("[{title}]({src}){}", captions.unwrap_or_default())
            }
            "tour" => heading(label.map(str::to_string), &with_lines(body)),
            _ => return None,
        };
        Some(out)
    }

    fn include(&self, file: &str, props: &Map<String, Value>) -> Option<String> {
        let path = match file.strip_prefix('/') {
            Some(rooted) => files::resolve("", rooted),
            None => files::resolve(route::parent_dir(self.source), file),
        };
        if path == self.source || self.included.contains(&path) {
            return None;
        }
        let text = self.host.part(&path)?;
        let mut vars = self.vars.as_ref().clone();
        for (key, value) in props {
            vars.insert(
                key.clone(),
                value.as_str().map_or_else(|| value.to_string(), str::to_string),
            );
        }
        let mut included = self.included.clone();
        included.push(self.source.to_string());
        let options = Plain {
            source: &path,
            vars: Cow::Owned(vars),
            host: self.host,
            included,
        };
        let body = frontmatter::body(&text);
        let part = match props.get("section").and_then(Value::as_str) {
            Some(name) => &body[foreign::section(body, name)?],
            None => body,
        };
        let markdown = to_markdown(part, &options);
        Some(own_footnotes(markdown, &path))
    }

    fn url(&self, url: &str) -> String {
        self.host.link(self.source, &self.filled(url))
    }

    fn text(&self, text: &str) -> String {
        let mut after_code = false;
        code_spans(text)
            .map(|(part, is_code)| {
                let follows = std::mem::replace(&mut after_code, is_code);
                if is_code {
                    return part.to_string();
                }
                let option = inline_lang(part).filter(|_| follows).map_or(0, |(_, length)| length);
                self.links(&self.inline(&part[option..]))
            })
            .collect()
    }

    fn inline(&self, text: &str) -> String {
        if !text.contains([':', '=']) {
            return text.to_string();
        }
        let mut out = String::with_capacity(text.len());
        let mut drop_space = false;
        let mut mark_close = None;
        let mut i = 0;
        while let Some(c) = text[i..].chars().next() {
            if !drop_space && mark_close.is_none() && !matches!(c, ':' | '=') {
                let end = memchr2(b':', b'=', &text.as_bytes()[i..]).map_or(text.len(), |at| i + at);
                out.push_str(&text[i..end]);
                i = end;
                continue;
            }
            if std::mem::take(&mut drop_space) && c == ' ' {
                i += 1;
                continue;
            }
            if mark_close == Some(i) {
                out.push_str("**");
                mark_close = None;
                i += 2;
                continue;
            }
            if c == '='
                && mark_close.is_none()
                && let Some(close) = mark_end(text, i)
            {
                out.push_str("**");
                mark_close = Some(close);
                i += 2;
                continue;
            }
            if c == ':'
                && let Some((directive, end)) = directive_at(text, i)
            {
                let shown = self.inline_directive(&directive);
                drop_space = shown.is_empty() && (out.is_empty() || out.ends_with([' ', '\n']));
                out.push_str(&shown);
                i = end;
                continue;
            }
            out.push(c);
            i += c.len_utf8();
        }
        out
    }

    fn inline_directive(&self, directive: &Directive) -> String {
        let label = directive.label.as_deref().unwrap_or_default();
        let attr = |name: &str| directive.attrs.get(name).and_then(Value::as_str);
        match directive.name.as_str() {
            "var" => self
                .vars
                .get(label.trim())
                .cloned()
                .unwrap_or_else(|| label.to_string()),
            "icon" => attr("alt").or_else(|| attr("label")).unwrap_or_default().to_string(),
            "badge" => format!("({})", self.inline(label)),
            "since" if !label.is_empty() => format!("(since {label})"),
            "requires" if !label.is_empty() => format!("Requires: {}", self.inline(label)),
            "kbd" | "cmd" => format!("`{label}`"),
            name => {
                let target = match (name, attr("repo")) {
                    ("download", Some(repo)) => Some(newest_release(repo, attr("file"))),
                    _ => attr("href").map(str::to_string),
                };
                let text = self.inline(label);
                match target {
                    Some(target) if !text.is_empty() => link(&text, &target),
                    _ => text,
                }
            }
        }
    }

    /// Only variables, for addresses.
    fn filled(&self, url: &str) -> String {
        if url.contains(":var[") {
            self.inline(url)
        } else {
            url.to_string()
        }
    }

    /// Rewrites `](target)`, `[name]: target` and the `src` and `href` of HTML tags.
    fn links(&self, text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while let Some((start, end)) = next_target(rest) {
            let is_image = is_image(&rest[..start]);
            out.push_str(&rest[..start]);
            out.push_str(&self.host.link(self.source, &rest[start..end]));
            rest = &rest[end..];
            if is_image && let Some((closed, after)) = image_options(rest) {
                out.push_str(closed);
                rest = after;
            }
        }
        out.push_str(rest);
        out
    }
}

/// Whether the text up to a target ends with the `![...](` of an image.
fn is_image(before: &str) -> bool {
    let Some(label) = before.strip_suffix("](<").or_else(|| before.strip_suffix("](")) else {
        return false;
    };
    let line = label.rsplit('\n').next().unwrap_or_default();
    let mut depth = 0usize;
    for (i, c) in line.char_indices().rev() {
        match c {
            ']' => depth += 1,
            '[' if depth > 0 => depth -= 1,
            '[' => return line[..i].ends_with('!'),
            _ => {}
        }
    }
    false
}

/// The end of an image and what is after its `{width=400 frame}`, which only says how the site draws it.
fn image_options(after_target: &str) -> Option<(&str, &str)> {
    let close = after_target.find(')')?;
    let (closed, rest) = after_target.split_at(close + 1);
    let inside = rest.strip_prefix('{')?;
    let end = inside.find(['}', '\n']).filter(|i| inside[*i..].starts_with('}'))?;
    Some((closed, &inside[end + 1..]))
}

fn listed_values(value: &str) -> String {
    let values: Vec<&str> = value.split(',').map(str::trim).filter(|v| !v.is_empty()).collect();
    values.join(", ")
}

/// "1. [4-5] Text" in a tour names lines of its code.
fn with_lines(body: &str) -> String {
    let mut fence: Option<(u8, usize)> = None;
    let lines = body.lines().map(|line| {
        if let Some((ch, len)) = fence {
            fence = (!closes_fence(line.trim_start(), ch, len)).then_some((ch, len));
            return line.to_string();
        }
        fence = opens_fence(line.trim_start());
        let named = line.split_once(". [").and_then(|(number, rest)| {
            let (range, text) = rest.split_once(']')?;
            let is_number = |text: &str| !text.is_empty() && text.chars().all(|c| c.is_ascii_digit());
            let is_range = range.starts_with(|c: char| c.is_ascii_digit())
                && range.chars().all(|c| c.is_ascii_digit() || " ,-".contains(c));
            let word = if range.contains(['-', ',']) { "Lines" } else { "Line" };
            (is_number(number) && is_range).then(|| format!("{number}. {word} {range}:{text}"))
        });
        named.unwrap_or_else(|| line.to_string())
    });
    lines.collect::<Vec<_>>().join("\n")
}

fn next_target(text: &str) -> Option<(usize, usize)> {
    let bytes = text.as_bytes();
    let mut from = 0;
    let mut at = 0;
    while let Some(mark) = memchr2(b']', b'=', bytes.get(at..)?).map(|found| at + found) {
        at = mark + 1;
        let name = [4, 3].into_iter().filter(|_| bytes[mark] == b'=');
        let name = name
            .filter_map(|length| mark.checked_sub(length))
            .find(|start| *start >= from && matches!(&bytes[*start..mark], b"href" | b"src"));
        let i = name.unwrap_or(mark);
        let after = &bytes[i..];
        let (skip, stop): (usize, &[char]) = if after.starts_with(b"](<") {
            (3, &['>'])
        } else if after.starts_with(b"](") {
            (2, &[')', ' ', '\n', '"'])
        } else if after.starts_with(b"]: ") && is_definition(&text[..i]) {
            (3, &[' ', '\n'])
        } else if after.starts_with(b"src=\"") {
            (5, &['"'])
        } else if after.starts_with(b"href=\"") {
            (6, &['"'])
        } else {
            continue;
        };
        let start = i + skip;
        let end = target_end(&text[start..], stop) + start;
        if end > start {
            return Some((start, end));
        }
        from = start;
        at = start;
    }
    None
}

fn target_end(text: &str, stop: &[char]) -> usize {
    let mut depth = 0usize;
    for (i, c) in text.char_indices() {
        match c {
            '(' => depth += 1,
            ')' if depth > 0 => depth -= 1,
            c if stop.contains(&c) => return i,
            _ => {}
        }
    }
    text.len()
}

/// Puts the name of the file in the names of its footnotes, because the page around it can use the same names.
fn own_footnotes(text: String, file: &str) -> String {
    let names: Vec<String> = text
        .lines()
        .filter_map(|line| Some(line.strip_prefix("[^")?.split_once("]:")?.0.to_string()))
        .collect();
    let stem = file
        .rsplit('/')
        .next()
        .unwrap_or(file)
        .split('.')
        .next()
        .unwrap_or_default();
    names.iter().fold(text, |text, name| {
        text.replace(&format!("[^{name}]"), &format!("[^{stem}-{name}]"))
    })
}

fn link(text: &str, target: &str) -> String {
    if target.contains([' ', '(', ')']) {
        return format!("[{text}](<{target}>)");
    }
    format!("[{text}]({target})")
}

/// The same address as `Download.tsx` in the theme.
fn newest_release(repo: &str, file: Option<&str>) -> String {
    let repo = repo.trim_start_matches("https://github.com/").trim_end_matches('/');
    let latest = format!("https://github.com/{repo}/releases/latest");
    match file {
        Some(file) => format!("{latest}/download/{}", file.replace(' ', "%20")),
        None => latest,
    }
}

fn is_definition(before: &str) -> bool {
    let line = before.rsplit('\n').next().unwrap_or_default();
    line.trim_start().starts_with('[')
        && !line.trim_start().starts_with("[^")
        && !line.trim_start()[1..].contains(['[', ']'])
}

/// The address of an API call as code, after the name of its page when it links to one.
fn endpoint<'t>(props: &Map<String, Value>, page: impl Fn(&str) -> (String, Option<&'t str>)) -> String {
    let text = |name: &str| props.get(name).and_then(Value::as_str);
    let call = text("label")
        .unwrap_or_default()
        .replace("\\[", "[")
        .replace("\\]", "]");
    if let Some(to) = text("to") {
        let (url, title) = page(to);
        return format!("- [{}]({url}): `{call}`", title.unwrap_or(&call));
    }
    let (method, path) = call.split_once(' ').unwrap_or(("", &call));
    let server = text("server").unwrap_or_default().trim_end_matches('/');
    format!("`{}`", format!("{method} {server}{path}").trim())
}

fn heading(title: Option<String>, body: &str) -> String {
    title.map_or_else(
        || body.to_string(),
        |title| join(&format!("**{}**", title.replace("**", "")), body),
    )
}

fn join(title: &str, body: &str) -> String {
    if body.trim().is_empty() {
        return title.to_string();
    }
    format!("{title}\n\n{body}")
}

fn quote(text: &str) -> String {
    text.lines()
        .map(|line| {
            if line.is_empty() {
                ">".to_string()
            } else {
                format!("> {line}")
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn without_positions(list: &str) -> String {
    list.lines()
        .map(|line| {
            let Some(open) = line
                .find('[')
                .filter(|i| line[..*i].trim_end().ends_with(['.', ')', '-', '*']))
            else {
                return line.to_string();
            };
            let is_position =
                |inner: &str| inner.contains(',') && inner.chars().all(|c| c.is_ascii_digit() || " .,%-".contains(c));
            match line[open + 1..].split_once(']') {
                Some((inner, after)) if is_position(inner) => format!("{}{}", &line[..open], after.trim_start()),
                _ => line.to_string(),
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn push_text(out: &mut String, text: &str) {
    if !out.ends_with("\n\n") {
        out.push_str(text);
        return;
    }
    let body = text.trim_start_matches([' ', '\n', '\r']);
    let start = text[..text.len() - body.len()].rfind('\n').map_or(0, |i| i + 1);
    out.push_str(&text[start..]);
}

fn push_block(out: &mut String, indent: &str, block: &str) {
    let block = block.trim_end();
    out.truncate(out.trim_end().len());
    if !out.is_empty() {
        out.push_str("\n\n");
    }
    for line in block.trim_start_matches('\n').lines() {
        if !line.is_empty() {
            out.push_str(indent);
            out.push_str(line);
        }
        out.push('\n');
    }
    if !block.is_empty() {
        out.push('\n');
    }
}

fn dedent(text: &str) -> String {
    let lines: Vec<&str> = text.lines().map(str::trim_end).collect();
    let shared = lines
        .iter()
        .filter(|line| !line.is_empty())
        .map(|line| line.bytes().take_while(|b| *b == b' ').count())
        .min()
        .unwrap_or(0);
    let mut out = String::with_capacity(text.len());
    for line in lines.iter().skip_while(|line| line.is_empty()) {
        out.push_str(line.get(shared..).unwrap_or_default());
        out.push('\n');
    }
    out.truncate(out.trim_end_matches('\n').len());
    out
}

fn strip_comments(body: &str, mdx: bool) -> String {
    if !body.contains("<!--") && !(mdx && body.contains("{/*")) {
        return body.to_string();
    }
    let mut out = String::with_capacity(body.len());
    let mut fence: Option<(u8, usize)> = None;
    let mut comment_end: Option<&str> = None;
    for line in body.split_inclusive('\n') {
        let trimmed = line.trim_start();
        if comment_end.is_none() {
            if let Some((ch, len)) = fence {
                fence = (!closes_fence(trimmed, ch, len)).then_some((ch, len));
                out.push_str(line);
                continue;
            }
            fence = opens_fence(trimmed);
        }
        for (part, is_code) in code_spans(line) {
            if is_code && comment_end.is_none() {
                out.push_str(part);
                continue;
            }
            let mut rest = part;
            while !rest.is_empty() {
                if let Some(mark) = comment_end {
                    let Some(end) = rest.find(mark) else { break };
                    rest = &rest[end + mark.len()..];
                    comment_end = None;
                    continue;
                }
                let jsx = mdx.then(|| rest.find("{/*")).flatten().map(|at| (at, 3, "*/}"));
                let html = rest.find("<!--").map(|at| (at, 4, "-->"));
                let Some((at, length, mark)) = html.into_iter().chain(jsx).min() else {
                    out.push_str(rest);
                    break;
                };
                out.push_str(&rest[..at]);
                rest = &rest[at + length..];
                comment_end = Some(mark);
            }
        }
    }
    out
}

/// Splits text into pieces that are inline code (with their backticks) and pieces that are not.
pub fn code_spans(text: &str) -> impl Iterator<Item = (&str, bool)> {
    let mut rest = text;
    std::iter::from_fn(move || {
        if rest.is_empty() {
            return None;
        }
        let ticks = |s: &str| s.bytes().take_while(|b| *b == b'`').count();
        let mut from = 0;
        while let Some(open) = rest[from..].find('`').map(|i| from + i) {
            let count = ticks(&rest[open..]);
            let Some(close) = closing_ticks(&rest[open + count..], count) else {
                from = open + count;
                continue;
            };
            if open > 0 {
                let (before, after) = rest.split_at(open);
                rest = after;
                return Some((before, false));
            }
            let (span, after) = rest.split_at(count + close + count);
            rest = after;
            return Some((span, true));
        }
        Some((std::mem::take(&mut rest), false))
    })
}

/// Looks no further than the paragraph, because the rest of a long page would be read again for every backtick.
fn closing_ticks(text: &str, count: usize) -> Option<usize> {
    let bytes = text.as_bytes();
    let mut at = 0;
    while let Some(found) = memchr::memchr2(b'`', b'\n', &bytes[at..]).map(|i| at + i) {
        if bytes[found] == b'\n' {
            if bytes.get(found + 1) == Some(&b'\n') {
                return None;
            }
            at = found + 1;
            continue;
        }
        let run = bytes[found..].iter().take_while(|b| **b == b'`').count();
        if run == count {
            return Some(found);
        }
        at = found + run;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Lamps;

    impl Host for Lamps {
        fn link(&self, _source: &str, url: &str) -> String {
            if url.contains("://") || url.starts_with('#') {
                return url.to_string();
            }
            format!("/x/{}", url.trim_start_matches("./"))
        }

        fn page(&self, _source: &str, url: &str) -> Option<(&str, Option<&str>)> {
            (url == "./lamp.md").then_some(("Lamp", Some("It shines.")))
        }

        fn read(&self, path: &str) -> Option<String> {
            if path == "docs/note.md" {
                return Some("B[^1]\n\n[^1]: Theirs\n".to_string());
            }
            (path == "docs/_part.md").then(|| "Part for :var[os].\n\n::include{file=\"_part.md\"}\n".to_string())
        }
    }

    fn plain(body: &str) -> String {
        let options = Plain {
            source: "docs/page.mdx",
            vars: Cow::Owned(Variables::from([("version".to_string(), "2.4".to_string())])),
            host: &Lamps,
            included: Vec::new(),
        };
        to_markdown(body, &options)
    }

    #[test]
    fn includes_are_filled_in_and_loops_end() {
        assert_eq!(
            plain("A\n\n::include{file=\"./_part.md\" os=Linux}\n\nB"),
            "A\n\nPart for Linux.\n\nB"
        );
    }

    #[test]
    fn footnotes_keep_their_text_and_stay_apart() {
        assert_eq!(
            plain("A[^1]\n\n::include{file=\"./note.md\"}\n\n[^1]: Mine is here"),
            "A[^1]\n\nB[^note-1]\n\n[^note-1]: Theirs\n\n[^1]: Mine is here"
        );
    }

    #[test]
    fn cards_take_the_title_of_their_page() {
        assert_eq!(
            plain("<Card to=\"./lamp.md\" />"),
            "**[Lamp](/x/lamp.md)**\n\nIt shines."
        );
    }

    #[test]
    fn asides_become_quotes() {
        assert_eq!(
            plain("Before\n:::warning[Back up :kbd[Ctrl+S]]\nOne.\n\n- a\n:::\nAfter"),
            "Before\n\n> **Warning:** Back up `Ctrl+S`\n>\n> One.\n>\n> - a\n\nAfter"
        );
    }

    #[test]
    fn asides_in_a_list_stay_in_the_list() {
        assert_eq!(
            plain("1. One\n\n   :::tip\n   Yes.\n   :::\n\n2. Two"),
            "1. One\n\n   > **Tip**\n   >\n   > Yes.\n\n2. Two"
        );
    }

    #[test]
    fn tabs_become_titled_parts_and_imports_go() {
        let source = "import { Tabs } from \"x\";\n\n<Tabs syncKey=\"os\">\n  <Tab label=\"Linux\">Run `a <b>`.</Tab>\n  <Tab label=\"Mac\">\n\n```sh\nls :var[version]\n```\n\n  </Tab>\n</Tabs>\n\nEnd";
        assert_eq!(
            plain(source),
            "**Linux**\n\nRun `a <b>`.\n\n**Mac**\n\n```sh\nls :var[version]\n```\n\nEnd"
        );
    }

    #[test]
    fn blocks_say_in_words_what_their_look_says() {
        assert_eq!(
            plain("::choose[System]{os=\"Windows, Linux\"}\n\n:::only{os=windows}\nRun it.\n:::"),
            "**System:** Windows, Linux\n\n**Only for os: windows**\n\nRun it."
        );
        assert_eq!(
            plain(":::update[2.0]{date=2026-01-02 tags=\"fix, breaking\"}\nNew.\n:::"),
            "## 2.0 (2026-01-02)\n\nTags: fix, breaking\n\nNew."
        );
        assert_eq!(
            plain(":::quote[Ada]{role=\"Runs lamps\"}\nYes.\n:::"),
            "> Yes.\n>\n> — Ada, Runs lamps"
        );
        assert_eq!(
            plain(":::quiz[Which?]\n- [x] A\n:::"),
            "**Quiz: Which?** (the ticked answers are the right ones)\n\n- [x] A"
        );
        assert_eq!(
            plain("Works :since[2.4].\n\n:::requires[Java 21]\nOn.\n:::\n\n:requires[A lamp]"),
            "Works (since 2.4).\n\n**Requires:** Java 21\n\nOn.\n\nRequires: A lamp"
        );
        assert_eq!(
            plain(":::tour\n```js\na\n```\n\n1. [1] One.\n2. [2-3] Two.\n:::"),
            "```js\na\n```\n\n1. Line 1: One.\n2. Lines 2-3: Two."
        );
    }

    #[test]
    fn what_only_draws_goes() {
        assert_eq!(
            plain("- :icon[rocket] [Go](./b.md) and :icon[x] more\n\n![A](./a.png){width=20 dark=./b.png} and {width}"),
            "- [Go](/x/b.md) and more\n\n![A](/x/a.png) and {width}"
        );
    }

    #[test]
    fn variables_links_and_marks() {
        assert_eq!(
            plain(
                "Get :var[version] ==now== at [a](./b.md#c \"T\") or [x](https://x/:var[version]) and ![i](<a b.png>).\n\n[ref]: ./d.md"
            ),
            "Get 2.4 **now** at [a](/x/b.md#c \"T\") or [x](https://x/2.4) and ![i](</x/a b.png>).\n\n[ref]: /x/d.md"
        );
    }

    #[test]
    fn buttons_keep_their_link() {
        assert_eq!(
            plain(
                ":button[Start]{href=./b.md quiet} :download[Get it]{repo=a/b file=\"x y.exe\"} :icon[check]{alt=\"Yes\"}"
            ),
            "[Start](/x/b.md) [Get it](https://github.com/a/b/releases/latest/download/x%20y.exe) Yes"
        );
    }

    #[test]
    fn inline_code_loses_its_language() {
        assert_eq!(
            plain("Use `a`{lang=ts} and `b`{:ts}, not {:ts}."),
            "Use `a` and `b`, not {:ts}."
        );
    }

    #[test]
    fn code_is_left_alone() {
        let source = "```md\n:::tip\n<Tabs>\n<!-- kept -->\n```\n\nUse `:::tip` and `<Tab>` and `:var[x]`.";
        assert_eq!(plain(source), source);
    }

    #[test]
    fn a_demo_is_its_source() {
        assert_eq!(
            plain("Before\n\n::::demo\n:::tip\n[a](b.md)\n:::\n::::\n\nAfter"),
            "Before\n\n```md\n:::tip\n[a](b.md)\n:::\n```\n\nAfter"
        );
    }

    #[test]
    fn components_without_text() {
        assert_eq!(
            plain("<VideoPlayer src=\"./a.webm\" alt=\"A lamp\" />"),
            "[Video: A lamp](/x/a.webm)"
        );
        assert_eq!(
            plain("<Image img={require(\"./a.png\")} alt=\"A\" />"),
            "![A](/x/a.png)"
        );
        assert_eq!(plain("<PriceTable plan=\"pro\" />"), "<PriceTable plan=\"pro\" />");
        assert_eq!(plain("Press <Kbd label=\"A\" /> now"), "Press `A` now");
    }

    #[test]
    fn comments_and_positions_go() {
        assert_eq!(plain("é → ⌘ <!-- x\ny --> b"), "é → ⌘  b");
        assert_eq!(
            plain(":::hotspots[Panel]\n![P](p.png)\n\n1. [12%, 3%] **Level**: x\n:::"),
            "**Panel**\n\n![P](/x/p.png)\n\n1. **Level**: x"
        );
    }

    #[test]
    fn module_code_goes() {
        assert_eq!(plain("import {\n  A,\n} from \"x\";\n\nA {/* no */}b"), "A b");
    }

    #[test]
    fn unclosed_blocks_do_not_lose_text() {
        assert_eq!(
            plain(":::tip\n<Tab label=\"A\">\nText"),
            "> **Tip**\n>\n> **A**\n>\n> Text"
        );
    }
}
