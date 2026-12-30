use serde_json::{Map, Value};

use crate::directive::{MARKER_TAG, STASH_TAG};
use crate::literal;

const MAX_TAG: usize = 1024 * 1024;
const MAX_LEVEL: usize = 32;

/// Key of an attribute value that is an element, such as `icon={<Icon name="star" />}`. It holds the source.
pub const ELEMENT: &str = "$jsx";

/// HTML elements that hold blocks of text, so Markdown inside them is Markdown.
const CONTAINERS: [&str; 13] = [
    "div",
    "section",
    "article",
    "aside",
    "header",
    "footer",
    "main",
    "nav",
    "details",
    "figure",
    "center",
    "blockquote",
    "hgroup",
];
/// HTML elements that hold one run of text.
const TEXT_ELEMENTS: [&str; 9] = ["p", "summary", "figcaption", "h1", "h2", "h3", "h4", "h5", "h6"];
/// Elements without content. Others written as `<span />` need a closing tag in HTML.
const VOID: [&str; 13] = [
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr",
];
const UNITLESS: [&str; 12] = [
    "opacity",
    "zIndex",
    "fontWeight",
    "lineHeight",
    "flex",
    "flexGrow",
    "flexShrink",
    "order",
    "columnCount",
    "gridRow",
    "gridColumn",
    "zoom",
];

#[derive(Debug, PartialEq)]
pub enum Token<'a> {
    Raw(&'a str),
    Open {
        name: String,
        props: Map<String, Value>,
        self_closing: bool,
    },
    Close {
        name: String,
    },
}

pub fn is_component_name(name: &str) -> bool {
    name.starts_with(|c: char| c.is_ascii_uppercase()) || name == MARKER_TAG || name == STASH_TAG
}

pub struct TagSpan {
    pub name: String,
    pub closing: bool,
    pub self_closing: bool,
    pub end: usize,
}

/// The component tag that starts exactly at `start`. The values of its attributes are only skipped.
pub fn tag_at(src: &str, start: usize) -> Option<TagSpan> {
    if !src[start..].starts_with('<') {
        return None;
    }
    let mut limit = src.len().min(start + MAX_TAG);
    while !src.is_char_boundary(limit) {
        limit -= 1;
    }
    let src = &src[..limit];
    let (name, closing, after) = component_name(src, start)?;
    let (self_closing, end) = if closing {
        (false, src[after..].find('>')? + after + 1)
    } else {
        attributes(src, after, |_, _| {})?
    };
    Some(TagSpan {
        name: name.to_string(),
        closing,
        self_closing,
        end,
    })
}

/// Name of the HTML element that a tag at the start of the text belongs to, or nothing.
pub fn html_name(tag: &str) -> &str {
    let Some(name) = tag.strip_prefix('<') else { return "" };
    let name = name.strip_prefix('/').unwrap_or(name);
    if !name.starts_with(|c: char| c.is_ascii_lowercase()) {
        return "";
    }
    let end = name
        .find(|c: char| !(c.is_ascii_alphanumeric() || c == '-'))
        .unwrap_or(name.len());
    &name[..end]
}

pub fn is_void(name: &str) -> bool {
    VOID.contains(&name)
}

pub fn is_text_element(name: &str) -> bool {
    TEXT_ELEMENTS.contains(&name)
}

/// The tag of an HTML element with Markdown inside, exactly at `start`.
pub fn container_at(src: &str, start: usize) -> Option<TagSpan> {
    let name = html_name(&src[start..]);
    if !CONTAINERS.contains(&name) && !is_text_element(name) {
        return None;
    }
    let (end, self_closing) = tag_end(src, start, 0)?;
    Some(TagSpan {
        name: name.to_string(),
        closing: src[start..].starts_with("</"),
        self_closing,
        end,
    })
}

/// End of the element opened at `start`, if it closes before the next blank line.
pub fn element_end(src: &str, start: usize, tag_at: fn(&str, usize) -> Option<TagSpan>) -> Option<usize> {
    let opening = tag_at(src, start)?;
    let mut depth = 1;
    let mut i = opening.end;
    let bytes = src.as_bytes();
    while i < bytes.len() {
        if bytes[i] == b'\n' && src[i + 1..].lines().next().is_none_or(|l| l.trim().is_empty()) {
            return None;
        }
        if bytes[i] == b'`' {
            let ticks = bytes[i..].iter().take_while(|b| **b == b'`').count();
            let fence = "`".repeat(ticks);
            i += ticks + src[i + ticks..].find(&fence).map_or(0, |end| end + ticks);
            continue;
        }
        let Some(tag) = (bytes[i] == b'<').then(|| tag_at(src, i)).flatten() else {
            i += 1;
            continue;
        };
        i = tag.end;
        if tag.self_closing || tag.name != opening.name {
            continue;
        }
        depth = if tag.closing { depth - 1 } else { depth + 1 };
        if depth == 0 {
            return Some(i);
        }
    }
    None
}

pub fn tokenize<'a>(src: &'a str, errors: &mut Vec<String>) -> Vec<(usize, Token<'a>)> {
    let mut tokens = Vec::new();
    let mut raw_start = 0;
    let mut i = 0;
    let bytes = src.as_bytes();
    while i < bytes.len() {
        if bytes[i] != b'<' {
            i += 1;
            continue;
        }
        if src[i..].starts_with("<!--") {
            if raw_start < i {
                tokens.push((raw_start, Token::Raw(&src[raw_start..i])));
            }
            i = src[i + 4..].find("-->").map_or(src.len(), |end| i + 4 + end + 3);
            raw_start = i;
            continue;
        }
        let Some((token, end)) = parse_tag(src, i, errors) else {
            i += 1;
            continue;
        };
        if raw_start < i {
            tokens.push((raw_start, Token::Raw(&src[raw_start..i])));
        }
        tokens.push((i, token));
        i = end;
        raw_start = end;
    }
    if raw_start < src.len() {
        tokens.push((raw_start, Token::Raw(&src[raw_start..])));
    }
    tokens
}

/// The name in a component tag, whether the tag closes an element, and the place behind the name.
fn component_name(src: &str, start: usize) -> Option<(&str, bool, usize)> {
    let bytes = src.as_bytes();
    let closing = bytes.get(start + 1) == Some(&b'/');
    let from = start + 1 + usize::from(closing);
    let is_name = |byte: &&u8| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-' | b'_');
    let end = from + bytes.get(from..)?.iter().take_while(is_name).count();
    let name = &src[from..end];
    is_component_name(name).then_some((name, closing, end))
}

pub fn parse_tag(src: &str, start: usize, errors: &mut Vec<String>) -> Option<(Token<'static>, usize)> {
    let (name, closing, after) = component_name(src, start)?;
    let name = name.to_string();
    if closing {
        let end = src[after..].find('>')? + after + 1;
        return Some((Token::Close { name }, end));
    }
    let mut props = Map::new();
    let (self_closing, end) = attributes(src, after, |key, value| insert(&mut props, key, value, errors))?;
    let tag = Token::Open {
        name,
        props,
        self_closing,
    };
    Some((tag, end))
}

/// The value of an attribute as it is written.
enum Written<'s> {
    /// Only the name of the attribute.
    Nothing,
    Text(&'s str),
    Code(&'s str),
    /// `{...props}`, which has no name.
    Spread(&'s str),
}

/// Adds an attribute. An expression that cannot be used goes to the errors.
fn insert(props: &mut Map<String, Value>, key: &str, value: Written, errors: &mut Vec<String>) {
    let value = match value {
        Written::Nothing => Some(Value::Bool(true)),
        Written::Text(text) => Some(Value::String(text.to_string())),
        Written::Code(code) => evaluate(code, errors),
        Written::Spread(code) => {
            errors.push(code.to_string());
            None
        }
    };
    if let Some(value) = value {
        props.insert(key.to_string(), value);
    }
}

/// Passes every attribute on up to the end of the tag. Returns whether the tag closes itself, and where it ends.
fn attributes<'s>(src: &'s str, start: usize, mut take: impl FnMut(&'s str, Written<'s>)) -> Option<(bool, usize)> {
    let bytes = src.as_bytes();
    let mut i = start;
    loop {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        match bytes.get(i)? {
            b'>' => return Some((false, i + 1)),
            b'/' if bytes.get(i + 1) == Some(&b'>') => return Some((true, i + 2)),
            _ => {}
        }
        if src[i..].starts_with("{/*") {
            i += src[i..].find("*/}")? + 3;
            continue;
        }
        if src[i..].starts_with("{...") {
            let end = expression_end(src, i, 0)?;
            take("", Written::Spread(src[i + 1..end].trim()));
            i = end + 1;
            continue;
        }
        let key_start = i;
        while i < bytes.len() && !bytes[i].is_ascii_whitespace() && !matches!(bytes[i], b'=' | b'>' | b'/') {
            i += 1;
        }
        let key = &src[key_start..i];
        if key.is_empty() {
            return None;
        }
        if bytes.get(i) != Some(&b'=') {
            take(key, Written::Nothing);
            continue;
        }
        let (value, next) = written(src, i + 1)?;
        take(key, value);
        i = next;
    }
}

/// The value that starts at a place, and where it ends.
fn written(src: &str, start: usize) -> Option<(Written<'_>, usize)> {
    match *src.as_bytes().get(start)? {
        quote @ (b'"' | b'\'') => {
            let end = src[start + 1..].find(char::from(quote))? + start + 1;
            Some((Written::Text(&src[start + 1..end]), end + 1))
        }
        b'{' => {
            let end = expression_end(src, start, 0)?;
            Some((Written::Code(src[start + 1..end].trim()), end + 1))
        }
        _ => None,
    }
}

/// End of the expression between braces that starts at `start`. Elements inside it are skipped as a whole, because an
/// apostrophe in their text does not open a string.
fn expression_end(src: &str, start: usize, level: usize) -> Option<usize> {
    if level > MAX_LEVEL {
        return None;
    }
    let bytes = src.as_bytes();
    let mut depth = 0usize;
    let mut before = b'{';
    let mut i = start;
    while i < bytes.len() {
        let b = bytes[i];
        match b {
            b'"' | b'\'' | b'`' => i = string_end(bytes, i)?,
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(i);
                }
            }
            b'<' if starts_element(bytes, i, before) => i = jsx_end(src, i, level + 1)? - 1,
            _ => {}
        }
        if !b.is_ascii_whitespace() {
            before = b;
        }
        i += 1;
    }
    None
}

fn string_end(bytes: &[u8], start: usize) -> Option<usize> {
    let quote = bytes[start];
    let mut i = start + 1;
    while *bytes.get(i)? != quote || bytes[i - 1] == b'\\' {
        i += 1;
    }
    Some(i)
}

fn starts_element(bytes: &[u8], at: usize, before: u8) -> bool {
    let is_value = matches!(
        before,
        b'{' | b'(' | b'[' | b',' | b':' | b'?' | b'&' | b'|' | b'=' | b'>'
    );
    is_value && bytes.get(at + 1).is_some_and(|b| b.is_ascii_alphabetic() || *b == b'>')
}

/// End of the element or fragment that starts at `start`, with everything inside it.
pub fn jsx_end(src: &str, start: usize, level: usize) -> Option<usize> {
    if level > MAX_LEVEL {
        return None;
    }
    let bytes = src.as_bytes();
    let mut open = 0usize;
    let mut i = start;
    loop {
        match *bytes.get(i)? {
            b'{' => i = expression_end(src, i, level + 1)? + 1,
            b'<' => {
                let (end, self_closing) = tag_end(src, i, level)?;
                if bytes.get(i + 1) == Some(&b'/') {
                    open = open.checked_sub(1)?;
                } else if !self_closing {
                    open += 1;
                }
                i = end;
                if open == 0 {
                    return Some(i);
                }
            }
            _ => i += 1,
        }
    }
}

/// End of the tag at `start`, and whether it closes itself.
pub fn tag_end(src: &str, start: usize, level: usize) -> Option<(usize, bool)> {
    let bytes = src.as_bytes();
    let mut i = start + 1;
    loop {
        match *bytes.get(i)? {
            quote @ (b'"' | b'\'') => i += 1 + src[i + 1..].find(quote as char)?,
            b'{' => i = expression_end(src, i, level + 1)?,
            b'>' => return Some((i + 1, bytes[i - 1] == b'/')),
            _ => {}
        }
        i += 1;
    }
}

/// Turns a plain HTML tag written the React way, such as `<div className="a" style={{ color: "red" }}>`, into HTML.
/// Returns nothing for a tag that is HTML already.
pub fn html_tag(src: &str, start: usize, errors: &mut Vec<String>) -> Option<(String, usize)> {
    let name = html_name(&src[start..]);
    if name.is_empty() || src[start..].starts_with("</") {
        return None;
    }
    let (end, self_closing) = tag_end(src, start, 0)?;
    let tag = &src[start..end];
    let empty = self_closing && (name == "span" || name == "iframe" || CONTAINERS.contains(&name));
    let is_react = tag.contains("={") || tag.contains("className=") || tag.contains("{/*") || tag.contains("{...");
    if !is_react && !empty {
        return None;
    }
    let mut props = Map::new();
    attributes(tag, 1 + name.len(), |key, value| insert(&mut props, key, value, errors))?;
    let mut html = format!("<{name}");
    for (key, value) in &props {
        if matches!(value, Value::Null | Value::Bool(false)) {
            continue;
        }
        html.push(' ');
        html.push_str(&attribute_name(key));
        let text = match value {
            Value::Bool(_) => continue,
            Value::String(text) => text.clone(),
            Value::Object(style) if key == "style" => css(style),
            other => other.to_string(),
        };
        html.push_str("=\"");
        html.push_str(&text.replace('"', "&quot;"));
        html.push('"');
    }
    let keeps_slash = self_closing && !empty && !VOID.contains(&name);
    html.push_str(if keeps_slash { " />" } else { ">" });
    if empty {
        html.push_str(&format!("</{name}>"));
    }
    Some((html, end))
}

fn attribute_name(name: &str) -> String {
    match name {
        "className" => "class".to_string(),
        "htmlFor" => "for".to_string(),
        "clipPath" | "clipRule" => kebab(name),
        _ if ["stroke", "fill", "stop", "text", "font"]
            .iter()
            .any(|p| name.starts_with(p))
            && name != "textLength" =>
        {
            kebab(name)
        }
        _ => name.to_string(),
    }
}

fn kebab(name: &str) -> String {
    let mut out = String::with_capacity(name.len() + 2);
    for c in name.chars() {
        if c.is_ascii_uppercase() {
            out.push('-');
        }
        out.push(c.to_ascii_lowercase());
    }
    out
}

fn css(style: &Map<String, Value>) -> String {
    let rules = style.iter().filter_map(|(key, value)| {
        let value = match value {
            Value::String(text) => text.clone(),
            Value::Number(n) if n.as_f64() == Some(0.0) || key.starts_with("--") => n.to_string(),
            Value::Number(n) if UNITLESS.contains(&key.as_str()) => n.to_string(),
            Value::Number(n) => format!("{n}px"),
            _ => return None,
        };
        let name = if key.starts_with("--") { key.clone() } else { kebab(key) };
        Some(format!("{name}: {value}"))
    });
    rules.collect::<Vec<_>>().join("; ")
}

/// The source of an element used as a value, without the tags of a fragment around it.
pub fn element_source(value: &Value) -> Option<&str> {
    let object = value.as_object().filter(|o| o.len() == 1)?;
    let source = object.get(ELEMENT)?.as_str()?;
    let inner = source.strip_prefix("<>").and_then(|s| s.strip_suffix("</>"));
    Some(inner.unwrap_or(source))
}

fn evaluate(expr: &str, errors: &mut Vec<String>) -> Option<Value> {
    if let Some(value) = literal::parse(expr) {
        return Some(value);
    }
    if let Some(path) = require_path(expr) {
        return Some(Value::String(path));
    }
    errors.push(expr.to_string());
    None
}

fn require_path(expr: &str) -> Option<String> {
    let inner = expr
        .strip_prefix("require(")
        .or_else(|| expr.strip_prefix("useBaseUrl("))?;
    let close = inner.find(')')?;
    let arg = inner[..close].trim();
    let rest = inner[close + 1..].trim();
    if !(rest.is_empty() || rest == ".default") {
        return None;
    }
    let unquoted = arg.trim_matches(|c| c == '"' || c == '\'');
    Some(unquoted.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_component_tags() {
        let mut errors = Vec::new();
        let tokens = tokenize(
            r#"<Image img={require("./a.png")} alt="A" width={400} open /><div>x</div></Tabs>"#,
            &mut errors,
        );
        assert!(errors.is_empty());
        let Token::Open {
            name,
            props,
            self_closing,
        } = &tokens[0].1
        else {
            panic!()
        };
        assert_eq!(name, "Image");
        assert!(self_closing);
        assert_eq!(props["img"], "./a.png");
        assert_eq!(props["width"], 400);
        assert_eq!(props["open"], true);
        assert_eq!(tokens[1].1, Token::Raw("<div>x</div>"));
        assert_eq!(tokens[2].1, Token::Close { name: "Tabs".into() });
    }

    #[test]
    fn json_and_single_quoted_props() {
        let mut errors = Vec::new();
        let tokens = tokenize("<A items={['a', 'b']} n={{\"x\": 1}}>", &mut errors);
        let Token::Open { props, .. } = &tokens[0].1 else {
            panic!()
        };
        assert_eq!(props["items"], serde_json::json!(["a", "b"]));
        assert_eq!(props["n"]["x"], 1);
    }

    #[test]
    fn finds_whole_elements() {
        let src = "<Tab>a <Tab>b</Tab> `</Tab>` c</Tab> rest";
        assert_eq!(element_end(src, 0, tag_at), Some(src.len() - 5));
        assert_eq!(element_end("<Tab>a\n\n</Tab>", 0, tag_at), None);
    }

    #[test]
    fn elements_as_values() {
        let mut errors = Vec::new();
        let src = r#"<Card icon={<Star size={2} />} title={<>Don't <b title="}">stop</b></>} {/* it's */} list={[{ a: (<i>x</i>) }]} n={1} />"#;
        let tokens = tokenize(src, &mut errors);
        let Token::Open { props, .. } = &tokens[0].1 else {
            panic!()
        };
        assert!(errors.is_empty(), "{errors:?}");
        assert_eq!(tokens.len(), 1);
        assert_eq!(element_source(&props["icon"]), Some("<Star size={2} />"));
        assert_eq!(element_source(&props["title"]), Some("Don't <b title=\"}\">stop</b>"));
        assert_eq!(element_source(&props["list"][0]["a"]), Some("<i>x</i>"));
        assert_eq!(props["n"], 1);
    }

    #[test]
    fn unsupported_expressions_are_reported() {
        let mut errors = Vec::new();
        tokenize("<A {...props} b={x < y} c={() => <p>it's</p>} />", &mut errors);
        assert_eq!(errors, ["...props", "x < y", "() => <p>it's</p>"]);
    }

    #[test]
    fn react_attributes_become_html() {
        let html = |src: &str| html_tag(src, 0, &mut Vec::new()).map(|(html, _)| html);
        assert_eq!(
            html(r#"<div className="a" style={{ marginTop: 4, opacity: 0.5, color: 'red' }} hidden onClick={() => go()}>"#)
                .as_deref(),
            Some(r#"<div class="a" style="margin-top: 4px; opacity: 0.5; color: red" hidden>"#)
        );
        assert_eq!(
            html("<img src={require('./a.png').default} />").as_deref(),
            Some(r#"<img src="./a.png">"#)
        );
        assert_eq!(
            html("<path strokeWidth={2} />").as_deref(),
            Some(r#"<path stroke-width="2" />"#)
        );
        assert_eq!(html("<div />").as_deref(), Some("<div></div>"));
        assert_eq!(html("<div class=\"a\">"), None);
    }
}
