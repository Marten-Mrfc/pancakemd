//! Text in a paragraph, with glossary terms, printed quotes and marks.

use std::borrow::Cow;
use std::ops::Range;

use pulldown_cmark::{CowStr, Event, Tag};
use serde_json::{Map, Value};

use super::{Component, Converter, Kind, Mark, Note, reference_id};
use crate::directive::TEXT_COLON;
use crate::glossary;
use crate::images::escape;
use crate::inline::{directive_at, email_at, mark_end, url_end};
use crate::jsx::{self, tag_at};
use crate::typography;

/// Components that show their text as it is and always in view. Only in these are glossary terms marked.
const PROSE: [&str; 19] = [
    "info",
    "note",
    "tip",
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
    "aside",
    "Aside",
    "steps",
    "Steps",
    "columns",
    "Columns",
];

impl<'a> Converter<'a, '_> {
    pub(super) fn footnote_reference(&mut self, name: &str) {
        let index = self.note_index(name);
        let line = self.line();
        let first_use = self.found.notes[index].references == 0;
        let used = self.found.notes.iter().filter(|n| n.references > 0).count();
        if first_use && index != used {
            let note = self.found.notes.remove(index);
            self.found.notes.insert(used, note);
        }
        let index = if first_use { used } else { index };
        let note = &mut self.found.notes[index];
        note.references += 1;
        note.line = line;
        let number = index + 1;
        let id = reference_id(number, note.references);
        self.push_html(format!(
            "<sup><a class=\"pc-footnote-ref\" id=\"{id}\" href=\"#fn-{number}\" role=\"doc-noteref\" aria-label=\"Footnote {number}\">{number}</a></sup>"
        ));
    }

    pub(super) fn note_index(&mut self, name: &str) -> usize {
        if let Some(index) = self
            .found
            .notes
            .iter()
            .position(|n| n.name == name && n.file == self.ctx.source)
        {
            return index;
        }
        let line = self.line();
        self.found.notes.push(Note {
            name: name.to_string(),
            file: self.ctx.source.to_string(),
            references: 0,
            body: None,
            line,
        });
        self.found.notes.len() - 1
    }

    pub(super) fn task_marker(&mut self, done: bool) {
        let item = self
            .top()
            .events
            .iter()
            .rposition(|e| matches!(e, Event::Start(Tag::Item)));
        if let Some(index) = item {
            self.top().events[index] = Event::Html(CowStr::Borrowed("<li class=\"pc-task\">"));
        }
        self.push_html(if done {
            "<input type=\"checkbox\" disabled checked aria-label=\"Done\"> "
        } else {
            "<input type=\"checkbox\" disabled aria-label=\"Not done\"> "
        });
    }

    pub(super) fn inline_text(&mut self, text: CowStr<'a>, range: Range<usize>) {
        if range.end <= self.skip_to.max(self.guard) || range.start >= self.clip {
            return;
        }
        let source = self.text;
        if source.get(range.clone()) != Some(&*text) {
            self.note(&text);
            self.push(Event::Text(text));
            return;
        }
        let start = range.start.max(self.skip_to).max(self.guard);
        let guarded = source[start..].starts_with(TEXT_COLON);
        let start = if guarded { start + TEXT_COLON.len_utf8() } else { start };
        let end = range.end.min(self.clip);
        let mut last = start;
        let mut i = start;
        let special = |b: &u8| matches!(b, b':' | b'=' | b'{' | b'<' | b'@');
        if source.as_bytes()[start..end].iter().any(special) || source[start..end].contains("www.") {
            while i < end {
                let Some(next) = self.inline_syntax(i, last, end) else {
                    i += 1;
                    continue;
                };
                i = next;
                last = next;
                self.skip_to = self.skip_to.max(next);
            }
        }
        if last < end {
            self.plain_text(last, end);
        }
    }

    fn plain_text(&mut self, start: usize, end: usize) {
        if start >= end {
            return;
        }
        if self.can_mark_terms() {
            let glossary = self.ctx.glossary;
            let own = glossary::is_entry(self.ctx.source).then(|| glossary::id_of(self.ctx.source));
            let is_new = |id: &str| !self.found.terms.contains(id) && own.as_deref() != Some(id);
            if let Some(found) = glossary.mention(&self.text[..end], start, is_new) {
                let after = found.range.end;
                self.polished_text(start, found.range.start);
                self.mention(found);
                self.plain_text(after, end);
                return;
            }
        }
        self.polished_text(start, end);
    }

    /// The first use of a term on the page becomes the same component that `:term[…]` makes.
    fn mention(&mut self, found: glossary::Mention) {
        let text = &self.text[found.range];
        self.note(text);
        self.found.uses_terms = true;
        self.found.terms.insert(found.id.to_string());
        let mut props = Map::new();
        props.insert("label".into(), Value::String(text.to_string()));
        props.insert("term".into(), Value::String(found.id.to_string()));
        self.push_slot(Component {
            name: "term".into(),
            kind: Kind::Directive,
            props,
            line: self.line(),
            ..Component::default()
        });
    }

    pub(super) fn can_mark_terms(&self) -> bool {
        self.ctx.marks_terms
            && self.found.without_terms == 0
            && self.verbatim == 0
            && self.containers == 0
            && self.link_depth == 0
            && !self.in_table
            && self.heading.is_none()
            && self
                .stack
                .iter()
                .all(|frame| frame.name.is_empty() || PROSE.contains(&frame.name.as_str()))
    }

    fn polished_text(&mut self, start: usize, end: usize) {
        if start >= end {
            return;
        }
        let source = self.text;
        let text = &source[start..end];
        let polished = match self.ctx.quotes {
            Some(quotes) if self.verbatim == 0 => typography::polish(source, start, end, quotes, &mut self.quotes),
            _ => Cow::Borrowed(text),
        };
        self.note_as(text, &polished, text);
        self.push(Event::Text(CowStr::from(polished)));
    }

    /// Handles syntax that starts at `i`, after writing the text since `last`. Returns where it ends.
    fn inline_syntax(&mut self, i: usize, last: usize, end: usize) -> Option<usize> {
        let source = self.text;
        let leaf_end = if self.leaf_end > i { self.leaf_end } else { end };
        let leaf = &source[..leaf_end.min(self.clip)];
        match source.as_bytes()[i] {
            b':' => {
                let (directive, end) = directive_at(leaf, i)?;
                if self.ctx.only_formatting && directive.name != "badge" {
                    return None;
                }
                self.at = i;
                self.plain_text(last, i);
                self.inline_directive(directive);
                Some(end)
            }
            b'=' if self.mark.as_ref().is_some_and(|m| m.close == i) => {
                self.plain_text(last, i);
                self.close_mark();
                Some(i + 2)
            }
            b'=' if self.mark.is_none() => {
                let close = mark_end(leaf, i)?;
                self.plain_text(last, i);
                self.mark = Some(Mark {
                    close,
                    frame: self.stack.len() - 1,
                    index: self.top().events.len(),
                    depth: self.depth,
                });
                self.push_html("<mark>");
                Some(i + 2)
            }
            b'{' if leaf[i..].starts_with("{/*") => {
                let end = leaf[i..].find("*/}")? + i + 3;
                self.plain_text(last, i);
                Some(end)
            }
            b'<' if !source[..i].ends_with('\\') => {
                let end = match tag_at(leaf, i) {
                    Some(tag) => tag.end,
                    None => jsx::html_tag(leaf, i, &mut Vec::new())?.1,
                };
                self.at = i;
                self.plain_text(last, i);
                self.process_html(&source[i..end], false, self.line());
                Some(end)
            }
            b'@' if self.link_depth == 0 => {
                let (start, end) = email_at(leaf, i, last)?;
                self.plain_text(last, start);
                let shown = escape(&source[start..end]);
                self.note(&source[start..end]);
                self.push_html(format!("<a href=\"mailto:{shown}\">{shown}</a>"));
                Some(end)
            }
            b'h' | b'H' | b'w' | b'W' if self.link_depth == 0 => {
                let end = url_end(leaf, i)?;
                self.plain_text(last, i);
                let url = &source[i..end];
                let scheme = if url.contains("://") { "" } else { "https://" };
                let shown = escape(url);
                self.note(url);
                self.push_html(format!("<a href=\"{scheme}{shown}\">{shown}</a>"));
                Some(end)
            }
            _ => None,
        }
    }

    fn close_mark(&mut self) {
        let Some(mark) = &self.mark else { return };
        if mark.frame + 1 == self.stack.len() && mark.depth == self.depth {
            self.mark = None;
            self.push_html("</mark>");
            return;
        }
        self.drop_mark();
        self.push(Event::Text(CowStr::Borrowed("==")));
    }

    /// Turns an opened highlight back into text when it cannot be closed at the same level.
    pub(super) fn drop_mark(&mut self) {
        let Some(mark) = self.mark.take() else { return };
        let event = self
            .stack
            .get_mut(mark.frame)
            .and_then(|f| f.events.get_mut(mark.index));
        if let Some(event) = event {
            *event = Event::Text(CowStr::Borrowed("=="));
        }
    }
}
