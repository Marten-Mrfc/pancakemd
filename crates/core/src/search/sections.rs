use memchr::memchr3;
use serde_json::Value;

use crate::markdown::{Component, Fragment, Kind, SLOT};
use crate::plain::ALTERNATIVES;
use crate::slug::theme_slug;

/// Props that readers see as text.
const TEXT_PROPS: [&str; 4] = ["label", "title", "description", "caption"];

/// A heading with the text below it, up to the next heading. The first one is the page before any heading.
/// Fields and updates have an anchor of their own, so they are sections too.
#[derive(Debug, Default, PartialEq)]
pub struct Section {
    pub anchor: String,
    pub heading: String,
    pub text: String,
    pub code: String,
}

pub fn sections(body: &Fragment) -> Vec<Section> {
    let mut extractor = Extractor {
        sections: vec![Section::default()],
        ..Extractor::default()
    };
    extractor.fragment(body);
    for section in &mut extractor.sections {
        section.text = collapse(section.text.trim_start().trim_start_matches(['—', '–']));
        section.heading = collapse(&section.heading);
        section.code.truncate(section.code.trim_end().len());
    }
    extractor
        .sections
        .into_iter()
        .enumerate()
        .filter(|(i, s)| *i == 0 || !s.heading.is_empty() || !s.text.is_empty() || !s.code.is_empty())
        .map(|(_, s)| s)
        .collect()
}

#[derive(Default)]
struct Extractor {
    sections: Vec<Section>,
    current: usize,
    in_heading: bool,
    fields: Option<FieldList>,
}

/// The list inside `:::fields`, where every item is an option.
#[derive(Default)]
struct FieldList {
    prefix: String,
    /// The options around the current place, each with the section to go back to.
    open: Vec<(String, usize)>,
    /// The name of an item that has just begun, and whether its tag is open.
    naming: Option<(String, bool)>,
}

impl Extractor {
    fn fragment(&mut self, fragment: &Fragment) {
        let mut slots = fragment.slots.iter();
        let mut rest = fragment.html.as_str();
        let mut from = 0;
        while let Some(pos) = memchr3(b'<', b'&', SLOT.as_bytes()[0], &rest.as_bytes()[from..]).map(|at| from + at) {
            if !rest.is_char_boundary(pos + 1) && !rest[pos..].starts_with(SLOT) {
                from = pos + 1;
                continue;
            }
            from = 0;
            self.text(&rest[..pos]);
            rest = &rest[pos..];
            if let Some(after) = rest.strip_prefix(SLOT) {
                if let Some(slot) = slots.next() {
                    self.slot(slot);
                }
                rest = after;
                continue;
            }
            if rest.starts_with('&') {
                let end = rest.find(';').filter(|e| *e <= 8).map_or(1, |e| e + 1);
                self.text(decode(&rest[..end]));
                rest = &rest[end..];
                continue;
            }
            let end = rest.find('>').or_else(|| rest.find(SLOT)).unwrap_or(rest.len());
            self.tag(&rest[1..end]);
            rest = &rest[end..];
            rest = rest.strip_prefix('>').unwrap_or(rest);
        }
        self.text(rest);
    }

    fn slot(&mut self, slot: &Component) {
        if slot.kind == Kind::Code {
            self.code(slot);
            return;
        }
        let before = self.current;
        let fields = self.fields.take();
        match slot.name.to_ascii_lowercase().as_str() {
            "fields" => self.fields = field_list(slot),
            "field" => {
                let anchor = prop(slot, "path")
                    .map(theme_slug)
                    .or_else(|| prop(slot, "id").map(str::to_string));
                let name = prop(slot, "name").or_else(|| label(slot)).unwrap_or_default();
                self.open(anchor.unwrap_or_default(), name);
            }
            "update" => {
                let label = label(slot).unwrap_or_default();
                self.open(
                    prop(slot, "id").map_or_else(|| theme_slug(label), str::to_string),
                    label,
                );
            }
            _ => self.props(slot),
        }
        let own = self.current != before || self.fields.is_some();
        let only_first = slot.props.contains_key(ALTERNATIVES);
        if let Some(code) = slot
            .children
            .as_ref()
            .filter(|_| only_first)
            .and_then(|it| it.slots.first())
        {
            self.slot(code);
        } else if let Some(children) = &slot.children {
            self.fragment(children);
        }
        if own {
            self.current = before;
        }
        self.fields = fields;
        self.text(" ");
    }

    fn props(&mut self, slot: &Component) {
        for text in TEXT_PROPS.iter().filter_map(|name| prop(slot, name)) {
            self.text(" ");
            self.text(text);
            self.text(" ");
        }
    }

    /// Starts a section, or adds its name to the text when it has no anchor to link to.
    fn open(&mut self, anchor: String, heading: &str) {
        if anchor.is_empty() {
            self.text(" ");
            self.text(heading);
            self.text(" ");
            return;
        }
        self.current = self.sections.len();
        self.sections.push(Section {
            anchor,
            heading: heading.to_string(),
            ..Section::default()
        });
    }

    fn code(&mut self, slot: &Component) {
        let section = &mut self.sections[self.current];
        for name in ["title", "code"] {
            if let Some(text) = prop(slot, name) {
                section.code.push_str(text);
                section.code.push('\n');
            }
        }
        section.text.push(' ');
    }

    /// Reads the items of a list of fields. Returns whether the tag belongs to the name of an item.
    fn field_tag(&mut self, name: &str, closing: bool) -> bool {
        let Some(list) = &mut self.fields else {
            return false;
        };
        match (name, closing) {
            ("li", false) => {
                list.open.push((String::new(), self.current));
                list.naming = Some((String::new(), false));
            }
            ("li", true) => {
                list.naming = None;
                if let Some((_, before)) = list.open.pop() {
                    self.current = before;
                }
            }
            ("code" | "strong" | "a", false) if let Some((_, open)) = &mut list.naming => *open = true,
            ("code" | "strong" | "a", true) => {
                let Some((name, _)) = list.naming.take() else {
                    return false;
                };
                self.name_field(&name);
            }
            _ => return false,
        }
        true
    }

    fn name_field(&mut self, name: &str) {
        let Some(list) = &mut self.fields else {
            return;
        };
        if let Some((open, _)) = list.open.last_mut() {
            *open = name.to_string();
        }
        let path: Vec<&str> = list.open.iter().map(|(name, _)| name.as_str()).collect();
        let anchor = theme_slug(&format!("{}{}", list.prefix, path.join(".")));
        self.open(anchor, name);
    }

    fn tag(&mut self, tag: &str) {
        let closing = tag.starts_with('/');
        let name = tag.trim_start_matches('/');
        let end = name.find(|c: char| !c.is_ascii_alphanumeric()).unwrap_or(name.len());
        if self.fields.is_some() && self.field_tag(&name[..end], closing) {
            return;
        }
        let is_heading = name.len() >= 2
            && name.as_bytes()[0] == b'h'
            && (b'1'..=b'6').contains(&name.as_bytes()[1])
            && name.as_bytes().get(2).is_none_or(|b| !b.is_ascii_alphanumeric());
        if is_heading && closing {
            self.in_heading = false;
            return;
        }
        if is_heading && let Some(anchor) = attribute(name, "id") {
            self.open(anchor.to_string(), "");
            self.in_heading = true;
            return;
        }
        if !is_inline(&name[..end]) {
            self.text(" ");
        }
    }

    fn text(&mut self, text: &str) {
        if let Some((name, open)) = self.fields.as_mut().and_then(|list| list.naming.as_mut()) {
            if *open {
                name.push_str(text);
                return;
            }
            let Some(first) = text.split_whitespace().next() else {
                return;
            };
            if let Some(list) = &mut self.fields {
                list.naming = None;
            }
            self.name_field(first);
            self.text(&text[text.find(first).unwrap_or(0) + first.len()..]);
            return;
        }
        let section = &mut self.sections[self.current];
        if self.in_heading {
            section.heading.push_str(text);
            return;
        }
        section.text.push_str(text);
    }
}

fn prop<'s>(slot: &'s Component, name: &str) -> Option<&'s str> {
    slot.props.get(name).and_then(Value::as_str)
}

fn label(slot: &Component) -> Option<&str> {
    prop(slot, "label").or_else(|| prop(slot, "title"))
}

/// Nothing when the items have no anchors, or are written as components.
fn field_list(slot: &Component) -> Option<FieldList> {
    let anchors = slot.props.get("anchors");
    let children = slot.children.as_ref()?;
    let components = children
        .slots
        .iter()
        .any(|slot| slot.name.eq_ignore_ascii_case("field"));
    if components || anchors.is_some_and(|value| value == false || value == "false") {
        return None;
    }
    Some(FieldList {
        prefix: prop(slot, "prefix").unwrap_or_default().to_string(),
        ..FieldList::default()
    })
}

fn attribute<'t>(tag: &'t str, name: &str) -> Option<&'t str> {
    let start = tag.find(&format!(" {name}=\""))? + name.len() + 3;
    let len = tag[start..].find('"')?;
    Some(&tag[start..start + len])
}

fn decode(entity: &str) -> &str {
    match entity {
        "&amp;" => "&",
        "&lt;" => "<",
        "&gt;" => ">",
        "&quot;" => "\"",
        "&#39;" | "&#x27;" | "&apos;" => "'",
        "&nbsp;" => " ",
        other => other,
    }
}

/// The text with one space between words. Most text has that already, so it is copied in long parts.
fn collapse(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text.trim();
    let bytes_of_large_spaces = |byte: u8| matches!(byte, 0xc2 | 0xe1 | 0xe2 | 0xe3);
    let mut from = 0;
    while let Some(byte) = rest.as_bytes().get(from) {
        let is_single = *byte == b' ' && rest.as_bytes().get(from + 1).is_some_and(u8::is_ascii_graphic);
        if is_single || *byte > b' ' && !bytes_of_large_spaces(*byte) {
            from += 1;
            continue;
        }
        let (word, after) = rest.split_at(from);
        let next = after.trim_start();
        if next.len() == after.len() {
            from += after.chars().next().map_or(1, char::len_utf8);
            continue;
        }
        out.push_str(word);
        out.push(' ');
        rest = next;
        from = 0;
    }
    out.push_str(rest);
    out
}

/// Tags inside a line, which do not separate words.
fn is_inline(tag: &str) -> bool {
    matches!(
        tag,
        "a" | "abbr" | "b" | "code" | "del" | "em" | "i" | "ins" | "mark" | "s" | "span" | "strong" | "sub" | "sup"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Map, json};

    #[test]
    fn reads_on_after_a_tag_without_an_end() {
        let body = Fragment {
            html: "<p>One</p><img src=\u{E000} two é\u{E000}".into(),
            slots: vec![Component::default(), Component::default()],
        };
        assert_eq!(sections(&body)[0].text, "One two é");
    }

    #[test]
    fn splits_sections_at_headings() {
        let mut props = Map::new();
        props.insert("code".into(), json!("npm install lamp\n"));
        let body = Fragment {
            html: "<p>Intro &amp; more</p>\n<h2 id=\"setup\">Set <code>up</code></h2>\n<p>Run it.</p>\u{E000}".into(),
            slots: vec![Component {
                name: "Code".into(),
                kind: Kind::Code,
                props,
                ..Component::default()
            }],
        };
        let sections = sections(&body);
        assert_eq!(sections.len(), 2);
        assert_eq!(sections[0].text, "Intro & more");
        assert_eq!(sections[1].anchor, "setup");
        assert_eq!(sections[1].heading, "Set up");
        assert_eq!(sections[1].text, "Run it.");
        assert_eq!(sections[1].code, "npm install lamp");
    }

    fn directive(name: &str, props: Value, html: &str) -> Component {
        Component {
            name: name.into(),
            kind: Kind::Directive,
            props: props.as_object().cloned().unwrap_or_default(),
            children: Some(Fragment {
                html: html.into(),
                ..Fragment::default()
            }),
            ..Component::default()
        }
    }

    fn outline(body: &Fragment) -> Vec<(String, String, String)> {
        sections(body)
            .into_iter()
            .map(|s| (s.anchor, s.heading, s.text))
            .collect()
    }

    fn row(anchor: &str, heading: &str, text: &str) -> (String, String, String) {
        (anchor.into(), heading.into(), text.into())
    }

    #[test]
    fn every_field_is_a_section() {
        let list = "<ul>\n<li><code>port</code> number — The port.</li>\n<li>\n<p><code>log</code> object</p>\n<ul>\n\
            <li><code>max_level</code> — How much.</li>\n</ul>\n</li>\n<li>plain — No backticks.</li>\n</ul>";
        let body = Fragment {
            html: "<p>B<em>ef</em>ore<code>x</code>.</p>\u{E000}<p>After.</p>".into(),
            slots: vec![directive("fields", json!({ "prefix": "server." }), list)],
        };
        assert_eq!(
            outline(&body),
            [
                row("", "", "Beforex. After."),
                row("server-port", "port", "number — The port."),
                row("server-log", "log", "object"),
                row("server-log-max-level", "max_level", "How much."),
                row("server-plain", "plain", "No backticks."),
            ]
        );
    }

    #[test]
    fn updates_are_sections_and_other_props_are_text() {
        let body = Fragment {
            html: "<h2 id=\"log\">Log</h2>\u{E000}\u{E000}<p>End.</p>".into(),
            slots: vec![
                directive("update", json!({ "label": "Version 1.2" }), "<p>Faster.</p>"),
                directive("Card", json!({ "title": "Start", "icon": "rocket" }), "<p>Here.</p>"),
            ],
        };
        assert_eq!(
            outline(&body),
            [
                row("", "", ""),
                row("log", "Log", "Start Here. End."),
                row("version-1-2", "Version 1.2", "Faster."),
            ]
        );
    }
}
