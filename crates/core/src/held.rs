//! Keeps finished HTML out of the JSON of a page: that of code blocks, and the text around the components. The render
//! workers only pass it on, so in a build they get a short mark, and the page writer puts the HTML in its place.

use std::borrow::Cow;
use std::cell::RefCell;
use std::fmt::Write;

use memchr::memchr;
use serde::{Serialize, Serializer};
use serde_json::{Map, Value};

use crate::code::HIDDEN;
use crate::markdown::{Component, Fragment, Kind, SLOT};
use crate::page::Page;

/// Stands on both sides of the number of a text. JavaScript keeps a page with only small characters
/// in one byte for each, which copies faster.
pub const MARK: &str = "\u{2}";
const MARK_BYTE: u8 = 2;
/// `SLOT` in the JSON of a page, small for the same reason. The same as in `nav.ts`.
const SLOT_IN_JSON: &str = "\u{1}";

/// A shorter text costs less in the JSON than it does by itself.
const MIN_BYTES: usize = 64;
const LONGEST_NUMBER: usize = 6;

/// How much of the text stays, counted as in JavaScript. The renderer looks for a picture on the first screen in it, see
/// `FIRST_SCREEN` in `renderer.ts`.
const FIRST_SCREEN: usize = 2000;

/// The theme changes the words in a fold to the language of the page.
const FOLD: &str = "\"pc-fold\"";

thread_local! {
    static HELD: RefCell<Option<Vec<String>>> = const { RefCell::new(None) };
}

/// A page as JSON with marks in it, and the texts that belong there.
///
/// # Errors
/// When the page has something that JSON does not have.
pub fn page_json(page: &Page) -> serde_json::Result<(String, Vec<String>)> {
    HELD.set(Some(Vec::new()));
    let json = serde_json::to_string(page);
    let held = HELD.take().unwrap_or_default();
    Ok((json?, held))
}

/// Calls `each` for every part of the text in order, with the held texts in the place of their marks.
pub fn fill<'t>(text: &'t [u8], held: &'t [String], shared: &'t [Shared], mut each: impl FnMut(&'t [u8])) {
    let mut from = 0;
    for mark in marks(text) {
        let found = match mark.is_shared {
            true => shared.get(mark.number).map(|shared| shared.text.as_str()),
            false => held.get(mark.number).map(String::as_str),
        };
        if let Some(found) = found {
            each(&text[from..mark.start]);
            each(found.as_bytes());
            from = mark.end;
        }
    }
    each(&text[from..]);
}

/// A text that is the same on every page.
#[derive(Debug, Default, Clone)]
pub struct Shared {
    pub text: String,
    /// The places of the scripts and styles that it needs.
    pub needs: Vec<usize>,
}

pub struct Mark {
    start: usize,
    end: usize,
    pub number: usize,
    /// With an "s" before the number: a text for every page, and not one of this page.
    pub is_shared: bool,
}

/// Every mark in a text. The second half of one is never the first half of the next.
pub fn marks(text: &[u8]) -> impl Iterator<Item = Mark> {
    let mut at = 0;
    std::iter::from_fn(move || {
        loop {
            let start = at + memchr(MARK_BYTE, &text[at..])?;
            at = start + MARK.len();
            let is_shared = text.get(at) == Some(&b's');
            let first = at + usize::from(is_shared);
            let digits = text[first..]
                .iter()
                .take(LONGEST_NUMBER)
                .take_while(|b| b.is_ascii_digit())
                .count();
            let last = first + digits;
            let number = std::str::from_utf8(&text[first..last])
                .ok()
                .and_then(|number| number.parse().ok());
            let Some(number) = number.filter(|_| text[last..].starts_with(MARK.as_bytes())) else {
                continue;
            };
            at = last + MARK.len();
            return Some(Mark {
                start,
                end: at,
                number,
                is_shared,
            });
        }
    })
}

/// The content of a page. The text between two components goes to the writer, from the first tag after the first screen on.
pub(crate) fn body<S: Serializer>(body: &Fragment, serializer: S) -> Result<S::Ok, S::Error> {
    let html = HELD.with_borrow_mut(|held| match (held, end_of_first_screen(&body.html)) {
        (Some(held), Some(start)) => {
            let (shown, rest) = body.html.split_at(start);
            let runs = rest.split(SLOT).map(|run| {
                if run.len() < MIN_BYTES {
                    run.into()
                } else {
                    mark(run, held)
                }
            });
            Cow::Owned(shown.to_string() + &runs.collect::<Vec<String>>().join(SLOT))
        }
        _ => Cow::Borrowed(body.html.as_str()),
    });
    fragment(&html, &body.slots, serializer)
}

impl Serialize for Fragment {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        fragment(&self.html, &self.slots, serializer)
    }
}

fn fragment<S: Serializer>(html: &str, slots: &[Component], serializer: S) -> Result<S::Ok, S::Error> {
    #[derive(Serialize)]
    struct Shown<'b> {
        html: Cow<'b, str>,
        #[serde(skip_serializing_if = "<[Component]>::is_empty")]
        slots: &'b [Component],
    }
    let html = match slots {
        [] => html.into(),
        _ => html.replace(SLOT, SLOT_IN_JSON).into(),
    };
    Shown { html, slots }.serialize(serializer)
}

/// Writes large characters in JSON as `\u2019`. JavaScript keeps two bytes for every character of a text with one of
/// them, and of everything that it reads from that text. Not worth it when a page has many.
#[must_use]
pub fn in_small_characters(json: String) -> String {
    let bytes = json.as_bytes();
    let large = bytes.iter().filter(|byte| !byte.is_ascii()).count();
    if large == 0 || large > bytes.len() / 8 {
        return json;
    }
    let mut out = String::with_capacity(json.len() + large * 2);
    let mut rest = json.as_str();
    while let Some(at) = rest.bytes().position(|byte| !byte.is_ascii()) {
        out.push_str(&rest[..at]);
        let mut chars = rest[at..].chars();
        if let Some(large) = chars.next() {
            for unit in large.encode_utf16(&mut [0; 2]) {
                let _ = write!(out, "\\u{unit:04x}");
            }
        }
        rest = chars.as_str();
    }
    out + rest
}

fn end_of_first_screen(html: &str) -> Option<usize> {
    let mut units = 0;
    let mut chars = html.char_indices();
    let (end, _) = chars.find(|(_, c)| {
        units += c.len_utf16();
        units > FIRST_SCREEN
    })?;
    html[end..].find('<').map(|tag| end + tag)
}

/// The text is kept, and what stands in its place comes back.
fn mark(text: &str, held: &mut Vec<String>) -> String {
    held.push(text.to_string());
    format!("{MARK}{}{MARK}", held.len() - 1)
}

pub(crate) fn props(component: &Component) -> Cow<'_, Map<String, Value>> {
    let props = &component.props;
    let is_plain = component.kind == Kind::Code && component.name == "Code" && !props.contains_key(HIDDEN);
    if !is_plain {
        return Cow::Borrowed(props);
    }
    HELD.with_borrow_mut(|held| {
        let Some(held) = held else {
            return Cow::Borrowed(props);
        };
        let marked = props
            .iter()
            .map(|(key, value)| (key.clone(), hold(key, value, held).unwrap_or_else(|| value.clone())));
        Cow::Owned(marked.collect())
    })
}

/// `Code.tsx` looks at the tags around the code and at its first line, so those stay.
fn hold(key: &str, value: &Value, held: &mut Vec<String>) -> Option<Value> {
    let text = value.as_str()?;
    let start = match key {
        "html" if !text.contains(FOLD) => text
            .find("<code")
            .map_or(0, |at| at + text[at..].find('>').map_or(0, |end| end + 1)),
        "code" if !text.trim().is_empty() => text.find('\n')? + 1,
        _ => return None,
    };
    let (shown, rest) = text.split_at(start);
    (rest.len() >= MIN_BYTES).then(|| format!("{shown}{}", mark(rest, held)).into())
}

impl Serialize for Component {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        #[derive(Serialize)]
        struct Shown<'c> {
            name: &'c str,
            kind: Kind,
            props: Cow<'c, Map<String, Value>>,
            #[serde(skip_serializing_if = "std::ops::Not::not")]
            rich: bool,
            #[serde(skip_serializing_if = "Option::is_none")]
            children: &'c Option<Fragment>,
            #[serde(skip_serializing_if = "Option::is_none")]
            label: &'c Option<Fragment>,
            #[serde(skip_serializing_if = "Option::is_none")]
            written: &'c Option<String>,
            line: u32,
            #[serde(skip_serializing_if = "Option::is_none")]
            file: &'c Option<String>,
        }
        let shown = Shown {
            name: &self.name,
            kind: self.kind,
            props: props(self),
            rich: self.rich,
            children: &self.children,
            label: &self.label,
            written: &self.written,
            line: self.line,
            file: &self.file,
        };
        shown.serialize(serializer)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn filled(text: &str, held: &[&str]) -> String {
        let held: Vec<String> = held.iter().map(ToString::to_string).collect();
        let mut out = Vec::new();
        let shared = [Shared {
            text: "everywhere".into(),
            needs: Vec::new(),
        }];
        fill(text.as_bytes(), &held, &shared, |part| out.extend_from_slice(part));
        String::from_utf8(out).expect("text")
    }

    #[test]
    fn marks_become_their_texts() {
        assert_eq!(filled("a\u{2}1\u{2}b\u{2}0\u{2}", &["x", "y"]), "aybx");
        assert_eq!(filled("a\u{2}7\u{2}b", &["x"]), "a\u{2}7\u{2}b");
        assert_eq!(filled("a\u{2} \u{2}0\u{2}", &["x"]), "a\u{2} x");
        assert_eq!(filled("a\u{2}0\u{2}", &[]), "a\u{2}0\u{2}");
        assert_eq!(filled("a\u{2}", &["x"]), "a\u{2}");
        assert_eq!(
            filled("\u{2}s0\u{2}\u{2}0\u{2}\u{2}s1\u{2}\u{2}s\u{2}", &["x"]),
            "everywherex\u{2}s1\u{2}\u{2}s\u{2}"
        );
    }

    #[test]
    fn large_characters_become_small_ones() {
        let small = |text: &str| in_small_characters(text.into());
        let long = "a".repeat(80);
        assert_eq!(
            small(&format!("{long}é→😀{long}")),
            format!("{long}\\u00e9\\u2192\\ud83d\\ude00{long}")
        );
        assert_eq!(small(&format!("{long}é")), format!("{long}\\u00e9"));
        assert_eq!(small("only text"), "only text");
        assert_eq!(small("これは文章です"), "これは文章です");
    }

    #[test]
    fn a_place_for_a_component_is_small() {
        let slots = vec![Component::default()];
        let html = format!("<p>{SLOT}</p>");
        let json = serde_json::to_string(&Fragment { html, slots }).expect("json");
        assert!(json.starts_with("{\"html\":\"<p>\\u0001</p>\",\"slots\":["), "{json}");
    }

    #[test]
    fn text_is_held_after_the_first_screen() {
        #[derive(Serialize)]
        struct Whole(#[serde(serialize_with = "body")] Fragment);
        let start = format!("<p>{}é</p>", "a".repeat(FIRST_SCREEN));
        let long = "<p>long</p>".repeat(9);
        let html = format!("{start}{long}{SLOT}<p>short</p>{SLOT}{long}");
        HELD.set(Some(Vec::new()));
        let json = serde_json::to_string(&Whole(Fragment {
            html,
            slots: Vec::new(),
        }))
        .expect("json");
        assert_eq!(HELD.take().expect("held"), [format!("</p>{long}"), long]);
        let shown = &start[..start.len() - 4];
        let mark = "\\u0002";
        assert_eq!(
            json,
            format!("{{\"html\":\"{shown}{mark}0{mark}{SLOT}<p>short</p>{SLOT}{mark}1{mark}\"}}")
        );
        assert_eq!(end_of_first_screen(&"é".repeat(FIRST_SCREEN)), None);
    }

    #[test]
    fn only_long_code_is_held() {
        let code = |text: &str| Component {
            name: "Code".into(),
            kind: Kind::Code,
            props: Map::from_iter([
                ("html".to_string(), Value::from(text)),
                ("lang".to_string(), "x".repeat(99).into()),
            ]),
            ..Component::default()
        };
        let long = format!("<pre><code>{}", "<i>".repeat(30));
        let json = |component: &Component| {
            HELD.set(Some(Vec::new()));
            let json = serde_json::to_string(component).expect("json");
            (json, HELD.take().expect("held"))
        };
        let (text, held) = json(&code(&long));
        assert!(text.contains("\"html\":\"<pre><code>\\u00020\\u0002\"") && !text.contains("<i>"));
        assert_eq!(held, ["<i>".repeat(30)]);
        assert!(json(&code("<pre><code>short")).1.is_empty());
        assert!(json(&code(&format!("{long}<details class=\"pc-fold\">"))).1.is_empty());
        assert!(
            json(&Component {
                name: "Log".into(),
                ..code(&long)
            })
            .1
            .is_empty()
        );
        assert!(serde_json::to_string(&code(&long)).expect("json").contains("<i>"));
    }
}
