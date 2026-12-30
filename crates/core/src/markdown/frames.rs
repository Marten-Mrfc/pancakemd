//! Components and other parts that are open while the text goes on, and what becomes of them when they close.

use pulldown_cmark::{CowStr, Event, html};
use serde_json::{Map, Value};

use super::elements::element_depth;
use super::{Component, Converter, Fragment, Frame, Heading, Kind, MAX_DEPTH, Role, marker_index};
use crate::diagnostic::Diagnostic;
use crate::directive::MARKER_TAG;
use crate::posts;
use crate::reference::options::Options as TypeOptions;

impl<'a> Converter<'a, '_> {
    /// Inside an HTML element, a paragraph with nothing but elements is not a paragraph, so that `<a>` tags in a
    /// `<div class="grid">` stay direct children.
    pub(super) fn unwrap_elements(&mut self) -> bool {
        let Some(start) = self.paragraph else { return false };
        let Some(events) = self.top().events.get(start + 1..) else {
            return false;
        };
        let mut depth = 0i32;
        let mut elements = 0;
        for event in events {
            match event {
                Event::Text(text) if depth == 0 && !text.trim().is_empty() => return false,
                Event::Text(_) | Event::SoftBreak => {}
                Event::InlineHtml(html) | Event::Html(html) => {
                    elements += 1;
                    depth += element_depth(html);
                }
                _ if depth == 0 => return false,
                _ => {}
            }
        }
        if elements == 0 || depth != 0 {
            return false;
        }
        self.paragraph = None;
        self.caption = None;
        self.top().events.remove(start);
        self.push(Event::Html(CowStr::Borrowed("\n")));
        true
    }

    pub(super) fn close_through(&mut self, wanted: impl Fn(&Role) -> bool) {
        while self.stack.len() > 1 {
            if wanted(&self.top().role) {
                self.close_frame();
                return;
            }
            self.abandon_frame(None);
        }
    }

    pub(super) fn frame(&self, name: String, kind: Kind, role: Role) -> Frame<'a> {
        let mut frame = Frame::new(name, kind, role);
        frame.line = self.line();
        frame.depth = self.depth;
        frame
    }

    pub(super) fn open_tag(
        &mut self,
        name: String,
        mut props: Map<String, Value>,
        closed: bool,
        block: bool,
        line: u32,
    ) {
        let mut frame = self.frame(name, Kind::Component, Role::Component);
        frame.line = line;
        frame.from_html = block;
        if frame.name == MARKER_TAG {
            let Some(directive) = marker_index(&props).and_then(|i| self.directives.get(i)).cloned() else {
                return;
            };
            if directive.name == "include" {
                self.include(directive, !closed);
                return;
            }
            let component = self.directive_component(directive);
            frame.name = component.name;
            frame.kind = Kind::Directive;
            frame.label = component.label;
            frame.written = component.written;
            props = component.props;
        } else {
            self.resolve_props(&mut props);
            for value in props.values_mut() {
                frame.rich |= self.resolve_elements(value, line);
            }
        }
        if frame.name.eq_ignore_ascii_case("options")
            && let Some(options) = TypeOptions::read(&props, self.ctx.source)
        {
            self.options(&options);
            return;
        }
        if matches!(frame.name.as_str(), "Update" | "update") {
            self.list_update(&mut props, frame.label.as_ref());
        }
        frame.props = props;
        self.found.uses_glossary |= matches!(frame.name.as_str(), "Glossary" | "glossary");
        if matches!(frame.name.as_str(), "Posts" | "posts") {
            let is_part = ["from", "tag", "author", "limit"]
                .iter()
                .any(|name| frame.props.contains_key(*name));
            self.found.lists_all_posts |= !is_part;
            let from = frame.props.get("from").and_then(Value::as_str);
            let folder = posts::folder(from, self.ctx.source, self.ctx.base);
            frame.props.insert("from".into(), folder.into());
            self.found.uses_posts = true;
        }
        if matches!(frame.name.as_str(), "Pages" | "pages") {
            let from = frame.props.get("from").and_then(Value::as_str);
            let folder = posts::folder(from, self.ctx.source, self.ctx.base);
            frame.props.insert("from".into(), folder.clone().into());
            self.found.lists.insert(folder);
        }
        if self.nesting() >= MAX_DEPTH {
            self.too_deep();
            return;
        }
        let depth = self.depth;
        self.stack.push(frame);
        if closed {
            self.close_frame();
            if let Some(slot) = self.top().slots.last_mut() {
                slot.children = None;
            }
        }
        debug_assert_eq!(depth, self.depth);
    }

    /// An entry of a changelog has its version as its heading, so it belongs in the table of contents.
    fn list_update(&mut self, props: &mut Map<String, Value>, label: Option<&Fragment>) {
        let Some(text) = props.get("label").and_then(Value::as_str).map(str::to_string) else {
            return;
        };
        let slug = match props.get("id").and_then(Value::as_str) {
            Some(id) => {
                self.found.slugger.reserve(id);
                id.to_string()
            }
            None => self.found.slugger.slug(&text.replace('.', "-")),
        };
        self.found.anchors.insert(slug.clone());
        props.insert("id".into(), Value::String(slug.clone()));
        self.found.headings.push(Heading {
            depth: 2,
            slug,
            text,
            label: label.filter(|l| !l.html.contains("<a ")).cloned(),
        });
    }

    pub(super) fn close_tag(&mut self, name: &str, line: u32) {
        let wanted = |frame: &Frame| {
            matches!(frame.role, Role::Component)
                && !frame.pending
                && if name == MARKER_TAG {
                    frame.kind == Kind::Directive
                } else {
                    frame.kind == Kind::Component && frame.name == name
                }
        };
        let barrier = self
            .stack
            .iter()
            .rposition(|f| !matches!(f.role, Role::Component))
            .map_or(1, |i| i + 1);
        let found = self.stack.iter().rposition(wanted).filter(|i| *i >= barrier.max(1));
        let Some(index) = found else {
            if name != MARKER_TAG {
                let problem = Diagnostic::warning(
                    "component/stray-close",
                    format!("there is no open <{name}> for this </{name}> to close"),
                );
                self.report(problem.at(line));
            }
            return;
        };
        while self.stack.len() > index + 1 && self.top().depth == self.depth {
            self.abandon_frame(Some(line));
        }
        if self.stack.len() == index + 1 && self.top().depth == self.depth {
            self.close_frame();
            return;
        }
        for frame in &mut self.stack[index..] {
            frame.pending = true;
        }
    }

    pub(super) fn abandon_frame(&mut self, before: Option<u32>) {
        self.warn_unclosed(before);
        if !self.restore_text() {
            self.close_frame();
        }
    }

    fn warn_unclosed(&mut self, before: Option<u32>) {
        let frame = self.top();
        if frame.pending {
            return;
        }
        let written = frame.written();
        let line = frame.line;
        let message = match before {
            Some(before) => format!("`{written}` is not closed before the block around it ends on line {before}"),
            None => format!("`{written}` is never closed"),
        };
        let code = if frame.kind == Kind::Directive {
            "directive/unclosed"
        } else {
            "component/unclosed"
        };
        let problem = Diagnostic::warning(code, message).at(line);
        let is_text = is_loose_tag(self.top());
        self.report(if is_text {
            problem.hint(format!(
                "Write it as `{written}` in backticks if it is not a component."
            ))
        } else {
            problem
        });
    }

    /// A tag in running text that is never closed was most likely not a component, such as `List<T>`.
    fn restore_text(&mut self) -> bool {
        if self.stack.len() < 2 || self.top().pending || !is_loose_tag(self.top()) {
            return false;
        }
        if self.mark.as_ref().is_some_and(|m| m.frame + 1 == self.stack.len()) {
            self.drop_mark();
        }
        let Some(frame) = self.stack.pop() else { return false };
        self.push(Event::Text(CowStr::from(format!("<{}>", frame.name))));
        let parent = self.top();
        parent.events.extend(frame.events);
        parent.slots.extend(frame.slots);
        true
    }

    pub(super) fn close_frame(&mut self) {
        if self.stack.len() < 2 {
            return;
        }
        if self.mark.as_ref().is_some_and(|m| m.frame + 1 == self.stack.len()) {
            self.drop_mark();
        }
        let Some(mut frame) = self.stack.pop() else { return };
        self.depth = frame.depth;
        let role = std::mem::replace(&mut frame.role, Role::Component);
        let (name, kind, line) = (std::mem::take(&mut frame.name), frame.kind, frame.line);
        let (props, label) = (std::mem::take(&mut frame.props), frame.label.take());
        let written = frame.written.take();
        let rich = frame.rich;
        let mut children = render_frame(frame);
        if kind != Kind::Code && name.eq_ignore_ascii_case("fields") {
            self.name_fields(&mut children.html, &props);
        }
        if let Role::Note(name) = role {
            let index = self.note_index(&name);
            self.found.notes[index].body = Some(children);
            return;
        }
        self.push_slot(Component {
            name,
            kind,
            props,
            rich,
            children: Some(children),
            label,
            written,
            line,
            file: None,
        });
    }
}

fn is_loose_tag(frame: &Frame) -> bool {
    !frame.from_html && frame.kind == Kind::Component && matches!(frame.role, Role::Component)
}

pub(super) fn render_frame(frame: Frame) -> Fragment {
    let mut out = String::new();
    html::push_html(&mut out, frame.events.into_iter());
    if out.contains("<table") {
        out = with_table_boxes(out);
    }
    Fragment {
        html: out,
        slots: frame.slots,
    }
}

/// Puts a table that was written as HTML in the box that a Markdown table has, so a wide one scrolls in the page.
/// Leaves everything as it is when a table is not closed, because the box would then end in the wrong place.
fn with_table_boxes(html: String) -> String {
    const BOX: &str = "<div class=\"pc-table\">";
    let mut tags: Vec<(usize, bool)> = html.match_indices("<table").map(|(at, _)| (at, true)).collect();
    tags.extend(html.match_indices("</table>").map(|(at, _)| (at, false)));
    tags.sort_unstable();
    let mut out = String::with_capacity(html.len() + BOX.len());
    let mut done = 0;
    let mut depth = 0;
    let mut is_loose = false;
    for (at, opens) in tags {
        if !opens && depth == 0 {
            return html;
        }
        if opens && depth == 0 {
            is_loose = !html[..at].trim_end().ends_with(BOX);
        }
        depth = if opens { depth + 1 } else { depth - 1 };
        if !is_loose || (opens && depth != 1) || (!opens && depth != 0) {
            continue;
        }
        let end = if opens { at } else { at + "</table>".len() };
        out.push_str(&html[done..end]);
        out.push_str(if opens { BOX } else { "</div>" });
        done = end;
    }
    if depth != 0 {
        return html;
    }
    out.push_str(&html[done..]);
    out
}

pub(super) fn unwrap_paragraph(fragment: Fragment) -> Fragment {
    let trimmed = fragment.html.trim_end();
    let Some(inner) = trimmed.strip_prefix("<p>").and_then(|s| s.strip_suffix("</p>")) else {
        return fragment;
    };
    if inner.contains("<p>") {
        return fragment;
    }
    Fragment {
        html: inner.to_string(),
        slots: fragment.slots,
    }
}
