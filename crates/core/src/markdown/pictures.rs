//! Images and figures.

use std::ops::Range;

use pulldown_cmark::{CowStr, Event};
use serde_json::{Map, Value};

use super::{Converter, ImageState};
use crate::directive::{matching, parse_attrs};
use crate::images::{self, Image, Width};
use crate::links::Target;

impl<'a> Converter<'a, '_> {
    pub(super) fn handle_image(&mut self, event: Event<'a>, range: Range<usize>) {
        let Some(image) = &mut self.image else { return };
        match event {
            Event::Text(t) | Event::Code(t) => image.alt.push_str(&t),
            Event::SoftBreak | Event::HardBreak => image.alt.push(' '),
            Event::Start(_) => image.nested += 1,
            Event::End(_) if image.nested > 0 => image.nested -= 1,
            Event::End(_) => {
                self.dropped.pop();
                let Some(image) = self.image.take() else { return };
                let attrs = self.attributes_after(range.end);
                self.finish_image(&image, &attrs);
            }
            _ => {}
        }
    }

    /// Reads `{width=400}` right after an image.
    fn attributes_after(&mut self, end: usize) -> Map<String, Value> {
        let source = self.text;
        let leaf = &source[..self.leaf_end.min(self.clip).min(source.len()).max(end)];
        if !leaf[end..].starts_with('{') {
            return Map::new();
        }
        let Some(close) = matching(leaf, end, b'{', b'}') else {
            return Map::new();
        };
        self.skip_to = self.skip_to.max(close + 1);
        parse_attrs(&leaf[end + 1..close])
    }

    fn finish_image(&mut self, image: &ImageState, attrs: &Map<String, Value>) {
        let text = |key: &str| match attrs.get(key) {
            Some(Value::String(text)) => Some(text.clone()),
            Some(Value::Number(number)) => Some(number.to_string()),
            _ => None,
        };
        let width = text("width").and_then(|w| Width::parse(&w));
        let frame = if attrs.contains_key("frame") { "pc-frame" } else { "" };
        let dark = text("dark");
        let index = self.top().events.len();
        let class = if dark.is_some() { "pc-only-light" } else { "" };
        let mut html = self.image_html(&image.raw, image, format!("{frame} {class}").trim(), width);
        if let Some(dark) = dark {
            html.push_str(&self.image_html(&dark, image, format!("{frame} pc-only-dark").trim(), width));
        }
        self.push_html(html);
        let caption = text("caption").unwrap_or_else(|| image.title.clone());
        if !caption.is_empty() && self.paragraph.is_some_and(|start| start + 1 == index) {
            self.caption = Some(caption);
        }
    }

    fn image_html(&mut self, url: &str, image: &ImageState, class: &str, width: Option<Width>) -> String {
        let (src, target) = self.reference(url);
        let local = match target {
            Some(Target::Asset(path)) => Some(path),
            _ => None,
        };
        let file = local.as_deref().map(|source| self.ctx.content.asset(source));
        let size = file.as_deref().and_then(images::measure);
        let tag = images::Tag {
            src: &src,
            alt: &image.alt,
            title: &image.title,
            size,
            class,
            width,
        };
        let optimized = match (local, size) {
            (Some(source), Some(_)) if self.ctx.images => Image::read(self.ctx.content, &source),
            _ => None,
        };
        let Some(optimized) = optimized else {
            return images::img_html(&tag);
        };
        let html = images::picture_html(
            &tag,
            &optimized,
            self.ctx.content.base_of(&optimized.source, self.ctx.base),
        );
        self.found.images.push(optimized);
        html
    }

    /// A paragraph with nothing but a captioned image becomes a figure.
    pub(super) fn finish_figure(&mut self) {
        let (Some(start), Some(caption)) = (self.paragraph.take(), self.caption.take()) else {
            return;
        };
        let events = &mut self.top().events;
        if events.len() != start + 3 {
            return;
        }
        events[start] = Event::Html(CowStr::Borrowed("<figure class=\"pc-figure\">"));
        let end = format!("<figcaption>{}</figcaption></figure>\n", images::escape(&caption));
        events[start + 2] = Event::Html(CowStr::from(end));
    }
}
