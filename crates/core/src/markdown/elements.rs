//! HTML and component tags.

use pulldown_cmark::{CowStr, Event, TagEnd};
use serde_json::{Map, Value};

use super::frames::unwrap_paragraph;
use super::{Converter, TRUNCATE, marker_index};
use crate::directive::{MARKER_TAG, STASH_TAG, Stash, TEXT_COLON};
use crate::jsx::{self, Token, tokenize};
use crate::links;
use crate::reference::markup;

/// HTML elements that cannot hold a link.
const WITHOUT_LINKS: [&str; 3] = ["a", "button", "label"];
/// HTML elements whose text is literal.
const VERBATIM: [&str; 9] = ["code", "kbd", "samp", "pre", "var", "tt", "script", "style", "textarea"];

impl<'a> Converter<'a, '_> {
    pub(super) fn handle_html_block(&mut self, event: Event<'a>) {
        match event {
            Event::Html(t) | Event::Text(t) => {
                if let Some((block, _)) = &mut self.html_block {
                    block.push_str(t.strip_prefix(TEXT_COLON).unwrap_or(&t));
                }
            }
            Event::End(TagEnd::HtmlBlock) => {
                self.dropped.pop();
                let (block, start) = self.html_block.take().unwrap_or_default();
                self.at = start;
                if self.level == 0 && block.trim() == TRUNCATE {
                    self.found.lead.get_or_insert_with(|| self.plain.clone());
                }
                self.process_html(&block, true, self.lines.at(start));
            }
            _ => {}
        }
    }

    pub(super) fn process_html(&mut self, text: &str, block: bool, first_line: u32) {
        let mut unsupported = Vec::new();
        for (offset, token) in tokenize(text, &mut unsupported) {
            let breaks = text[..offset].bytes().filter(|b| *b == b'\n').count();
            let line = first_line + u32::try_from(breaks).unwrap_or(0);
            self.report_expressions(&mut unsupported, line);
            match token {
                Token::Raw(raw) => self.raw_html(raw, block, line),
                Token::Open { name, props, .. } if name == STASH_TAG => self.open_stash(&props),
                Token::Open { name, .. } if self.ctx.only_formatting && name != MARKER_TAG => {
                    self.push(Event::Text(format!("<{name}>").into()));
                }
                Token::Open {
                    name,
                    props,
                    self_closing,
                } => self.open_tag(name, props, self_closing, block, line),
                Token::Close { name } => self.close_tag(&name, line),
            }
        }
    }

    fn open_stash(&mut self, props: &Map<String, Value>) {
        let index = marker_index(props);
        let Some(stash) = index
            .and_then(|i| self.stashes.get_mut(i))
            .map(|s| std::mem::replace(s, Stash::Tags(String::new())))
        else {
            return;
        };
        let line = self.line();
        match stash {
            Stash::Tags(text) => {
                if text.starts_with("</") {
                    self.containers = self.containers.saturating_sub(text.matches("</").count());
                } else if !jsx::html_name(&text).is_empty() {
                    self.containers += 1;
                }
                self.process_html(&text, true, line);
            }
            Stash::Element(text) => self.element(&text, line),
        }
    }

    /// An HTML element with a run of Markdown inside.
    fn html_element(&mut self, text: &str, line: u32) {
        let (Some(tag), Some(close)) = (jsx::container_at(text, 0), text.rfind("</")) else {
            return;
        };
        self.process_html(&text[..tag.end], true, line);
        let content = text[tag.end..close].trim();
        if !content.is_empty() {
            let fragment = self.nested(content, line, self.ctx, self.chain);
            self.push_fragment(unwrap_paragraph(fragment));
        }
        self.process_html(&text[close..], true, line);
        self.push_html("\n");
    }

    fn element(&mut self, text: &str, line: u32) {
        if !jsx::html_name(text).is_empty() {
            self.html_element(text, line);
            return;
        }
        let mut unsupported = Vec::new();
        let tokens = tokenize(text, &mut unsupported);
        let (Some((_, Token::Open { .. })), Some((close, _))) = (tokens.first(), tokens.last()) else {
            return;
        };
        let inner = tokens.get(1).map_or(*close, |(start, _)| *start);
        self.process_html(&text[..inner], true, line);
        let content = text[inner..*close].trim();
        if !content.is_empty() {
            let fragment = self.nested(content, line, self.ctx, self.chain);
            self.push_fragment(unwrap_paragraph(fragment));
        }
        self.process_html(&text[*close..], true, line);
    }

    fn raw_html(&mut self, raw: &str, block: bool, line: u32) {
        let in_component = self.stack.len() > 1 && self.top().from_html;
        if block && in_component && !raw.trim().is_empty() && !raw.trim_start().starts_with('<') {
            let fragment = self.nested(raw.trim(), line, self.ctx, self.chain);
            self.push_fragment(unwrap_paragraph(fragment));
            return;
        }
        self.found.has_html |= raw.contains('<');
        if WITHOUT_LINKS.contains(&tag_name(raw)) {
            self.link_depth = if raw.starts_with("</") {
                self.link_depth.saturating_sub(1)
            } else {
                self.link_depth + 1
            };
        }
        if VERBATIM.contains(&tag_name(raw)) {
            self.verbatim = if raw.starts_with("</") {
                self.verbatim.saturating_sub(1)
            } else {
                self.verbatim + 1
            };
        }
        let html = match self.react_attributes(raw, line) {
            Some(html) => self.html_attributes(&html),
            None => self.html_attributes(raw),
        };
        let html = if self.ctx.only_formatting {
            markup::formatting(&html)
        } else {
            html
        };
        self.push(Event::Html(CowStr::from(html)));
    }

    /// Rewrites tags with attributes the way React has them, such as `className`, to HTML.
    fn react_attributes(&mut self, raw: &str, line: u32) -> Option<String> {
        if !raw.contains("={") && !raw.contains("className=") && !raw.contains("/>") && !raw.contains("{...") {
            return None;
        }
        let mut unsupported = Vec::new();
        let mut out = String::new();
        let mut done = 0;
        let mut at = 0;
        while let Some(start) = raw[at..].find('<').map(|i| at + i) {
            at = start + 1;
            if let Some((html, end)) = jsx::html_tag(raw, start, &mut unsupported) {
                out.push_str(&raw[done..start]);
                out.push_str(&html);
                done = end;
                at = end;
            }
        }
        self.report_expressions(&mut unsupported, line);
        out.push_str(&raw[done..]);
        (done > 0).then_some(out)
    }

    /// Resolves `href` and `src` in plain HTML and remembers ids as link targets.
    fn html_attributes(&mut self, raw: &str) -> String {
        let mut out = String::with_capacity(raw.len());
        let mut rest = raw;
        while let Some(start) = rest.find('<') {
            let (before, tag) = rest.split_at(start);
            out.push_str(before);
            let end = tag.find('>').map_or(tag.len(), |i| i + 1);
            self.html_tag(&tag[..end], &mut out);
            rest = &tag[end..];
        }
        out.push_str(rest);
        out
    }

    pub(super) fn html_tag(&mut self, tag: &str, out: &mut String) {
        let mut rest = tag;
        let is_link = tag.starts_with("<a ") || tag.starts_with("<area ");
        while let Some(equals) = rest.find('=') {
            let name = rest[..equals].rsplit(char::is_whitespace).next().unwrap_or_default();
            let after = &rest[equals + 1..];
            let quote = after.chars().next().filter(|c| matches!(c, '"' | '\''));
            let Some((quote, length)) = quote.and_then(|q| after[1..].find(q).map(|l| (q, l))) else {
                out.push_str(&rest[..=equals]);
                rest = after;
                continue;
            };
            let value = &after[1..=length];
            out.push_str(&rest[..=equals]);
            out.push(quote);
            match name {
                "href" if is_link && !links::is_script(value) => {
                    out.push_str(&self.link(&value.replace("&amp;", "&")).replace('&', "&amp;"))
                }
                "src" | "poster" if !value.is_empty() => out.push_str(&self.link(value)),
                "id" | "name" => {
                    self.found.anchors.insert(value.to_string());
                    out.push_str(value);
                }
                _ => out.push_str(value),
            }
            out.push(quote);
            rest = &after[length + 2..];
        }
        out.push_str(rest);
    }
}

/// Name of the HTML tag that the text starts with, or nothing.
fn tag_name(html: &str) -> &str {
    let name = html.trim_start_matches('<').trim_start_matches('/');
    let end = name.find(|c: char| !c.is_ascii_alphanumeric()).unwrap_or(name.len());
    if html.starts_with('<') { &name[..end] } else { "" }
}

/// How many elements a piece of HTML opens, less how many it closes.
pub(super) fn element_depth(html: &str) -> i32 {
    let mut depth = 0;
    for (at, _) in html.match_indices('<') {
        let tag = &html[at..];
        let name = jsx::html_name(tag);
        let end = tag.find('>').unwrap_or(tag.len());
        if name.is_empty() || jsx::is_void(name) || tag[..end].ends_with('/') {
            continue;
        }
        depth += if tag.starts_with("</") { -1 } else { 1 };
    }
    depth
}
