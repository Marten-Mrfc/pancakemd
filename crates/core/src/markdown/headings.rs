//! Headings with their anchors, and the text that becomes the excerpt.

use std::ops::Range;

use pulldown_cmark::{CowStr, Event, Tag, TagEnd, html};

use super::{Converter, Fragment, Heading, HeadingState};
use crate::diagnostic::Diagnostic;
use crate::images::escape;
use crate::inline::count_words;

const PASSIVE: [&str; 6] = ["kbd", "badge", "icon", "since", "Badge", "Icon"];
const EXCERPT_CHARS: usize = 200;

impl<'a> Converter<'a, '_> {
    /// Records text the reader sees, for headings, labels, the excerpt and the word count.
    pub(super) fn note(&mut self, text: &str) {
        self.note_as(text, text, text);
    }

    /// `shown` and `slug` are what a heading makes of the text.
    pub(super) fn note_as(&mut self, text: &str, shown: &str, slug: &str) {
        self.plain.push_str(text);
        self.found.words += count_words(text);
        if let Some(heading) = &mut self.heading {
            heading.text.push_str(shown);
            heading.slug.push_str(slug);
        }
        if self.excerpt_open && self.found.excerpt.len() < EXCERPT_CHARS * 4 {
            self.found.excerpt.push_str(text);
        }
    }

    pub(super) fn start_heading(&mut self, depth: u8, tag: Tag<'a>, range: Range<usize>) {
        let line = self.text[range.clone()].trim_end().trim_end_matches('#').trim_end();
        let explicit = explicit_id(line);
        if let Some((id, start)) = &explicit {
            self.clip = range.start + start;
            self.found.anchors.insert(id.clone());
        }
        self.heading = Some(HeadingState {
            index: self.top().events.len(),
            slots: self.top().slots.len(),
            frames: self.stack.len(),
            depth,
            text: String::new(),
            slug: String::new(),
            id: explicit.map(|(id, _)| id),
        });
        self.open(tag);
    }

    /// Returns true when the heading became the page title and left the body.
    pub(super) fn finish_heading(&mut self) -> bool {
        self.clip = usize::MAX;
        let Some(state) = self.heading.take() else { return false };
        if state.frames != self.stack.len() {
            return false;
        }
        let text = state.text.split_whitespace().collect::<Vec<_>>().join(" ");
        let slug = match state.id {
            Some(id) => {
                if !self.found.slugger.reserve(&id) {
                    self.report(Diagnostic::warning(
                        "heading/duplicate-id",
                        format!("the id #{id} is used twice"),
                    ));
                }
                id
            }
            None => self
                .found
                .slugger
                .slug(&state.slug.split_whitespace().collect::<Vec<_>>().join(" ")),
        };
        self.found.anchors.insert(slug.clone());
        if state.depth == 1 && self.level == 0 && self.stack.len() == 1 && self.found.headings.is_empty() {
            let is_title = self.ctx.title.is_none_or(|t| t.trim().eq_ignore_ascii_case(&text));
            if is_title && self.found.title.is_none() && !text.is_empty() {
                let frame = self.top();
                frame.events.truncate(state.index);
                frame.slots.truncate(state.slots);
                self.found.title = Some(text);
                return true;
            }
        }
        if let Some(Event::Start(Tag::Heading { id, .. })) = self.top().events.get_mut(state.index) {
            *id = Some(CowStr::from(slug.clone()));
        }
        let label = self.heading_label(state.index + 1, state.slots);
        if state.depth > 1 && self.can_be_anchor(state.index + 1, state.slots) {
            let open = Event::InlineHtml(format!("<a class=\"pc-anchor\" href=\"#{}\">", escape(&slug)).into());
            self.top().events.insert(state.index + 1, open);
            self.push_html("</a>");
        }
        self.found.headings.push(Heading {
            depth: state.depth,
            slug,
            text,
            label,
        });
        false
    }

    /// A heading links to itself, unless that would put a link or a button inside a link.
    fn can_be_anchor(&mut self, from: usize, slots: usize) -> bool {
        let frame = self.top();
        let events = frame.events.get(from..).unwrap_or_default();
        let slots = frame.slots.get(slots..).unwrap_or_default();
        !events.is_empty()
            && events.iter().all(|event| match event {
                Event::Start(Tag::Link { .. }) => false,
                Event::Html(html) | Event::InlineHtml(html) => !html.contains("<a ") && !html.contains("<button"),
                _ => true,
            })
            && slots.iter().all(|slot| PASSIVE.contains(&slot.name.as_str()))
    }

    fn heading_label(&mut self, from: usize, slots: usize) -> Option<Fragment> {
        let frame = self.top();
        let events = frame.events.get(from..)?;
        if events.iter().all(|e| matches!(e, Event::Text(_))) {
            return None;
        }
        let shown = events
            .iter()
            .filter(|e| !matches!(e, Event::Start(Tag::Link { .. }) | Event::End(TagEnd::Link)))
            .filter(|e| !matches!(e, Event::InlineHtml(html) if html.starts_with("<sup><a ")));
        let mut out = String::new();
        html::push_html(&mut out, shown.cloned());
        Some(Fragment {
            html: out,
            slots: frame.slots.get(slots..).unwrap_or_default().to_vec(),
        })
    }
}

/// Finds the id at the end of a heading and where it starts: `{#id}`, `{ #id .class }` or `{/*id*/}`.
fn explicit_id(line: &str) -> Option<(String, usize)> {
    let inner = line.strip_suffix('}')?;
    let start = inner.rfind('{')?;
    let before = &line[..start];
    let inner = inner[start + 1..].trim();
    let id = match inner.strip_prefix("/*").and_then(|text| text.strip_suffix("*/")) {
        Some(id) => id.trim(),
        None => inner
            .split_whitespace()
            .map_while(|word| word.starts_with(['#', '.']).then_some(word))
            .find_map(|word| word.strip_prefix('#'))?,
    };
    if id.is_empty() || id.contains(|c: char| c.is_whitespace() || matches!(c, '"' | '<' | '>' | '&' | '{')) {
        return None;
    }
    before
        .ends_with(char::is_whitespace)
        .then(|| (id.to_string(), before.trim_end().len()))
}
