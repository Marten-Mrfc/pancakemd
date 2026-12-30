//! Characters with a meaning of their own in the HTML of a page: `SLOT` stands for a component, and the ones in `held`
//! for texts that come later. A page can still get them from `&#2;` or from `"\u0002"` in YAML, and would then have the
//! HTML of something else in that place, also inside an attribute.

use serde_json::Value;

use crate::markdown::{Component, Fragment};
use crate::page::Page;

const SLOT_CHAR: char = '\u{E000}';
/// Those that a parsed page does not have itself.
const SMALL: [char; 2] = ['\u{1}', '\u{2}'];
const ALL: [char; 3] = ['\u{1}', '\u{2}', SLOT_CHAR];

/// Before it is parsed, a text has none of them, nor another way to write the one for a component.
pub fn is_free(text: &str) -> bool {
    !text.contains(ALL) && !has_written_slot(text)
}

pub fn removed(text: &str) -> String {
    let mut out = text.replace(ALL, "");
    while let Some((start, end)) = written_slot(&out) {
        out.replace_range(start..end, "");
    }
    out
}

fn has_written_slot(text: &str) -> bool {
    text.contains("&#") && written_slot(text).is_some()
}

/// The place of `&#57344;` or `&#xE000;`.
fn written_slot(text: &str) -> Option<(usize, usize)> {
    text.match_indices("&#").find_map(|(start, _)| {
        let rest = &text[start + 2..];
        let end = rest.find(';').filter(|end| *end <= 9)?;
        let number = &rest[..end];
        let code = match number.strip_prefix(['x', 'X']) {
            Some(hex) => u32::from_str_radix(hex, 16),
            None => number.parse(),
        };
        (code == Ok(u32::from(SLOT_CHAR))).then_some((start, start + 2 + end + 1))
    })
}

/// For a text without components in it.
fn clean(text: &mut String) {
    if text.contains(ALL) {
        text.retain(|c| !ALL.contains(&c));
    }
}

/// Also the names in an object, which can come from an API description.
pub fn clean_value(value: &mut Value) {
    match value {
        Value::String(text) => clean(text),
        Value::Array(items) => items.iter_mut().for_each(clean_value),
        Value::Object(fields) => {
            fields.values_mut().for_each(clean_value);
            if fields.keys().any(|name| name.contains(ALL)) {
                *fields = std::mem::take(fields)
                    .into_iter()
                    .map(|(name, value)| (name.replace(ALL, ""), value))
                    .collect();
            }
        }
        _ => {}
    }
}

fn clean_fragment(fragment: &mut Fragment) {
    if fragment.html.contains(SMALL) {
        fragment.html.retain(|c| !SMALL.contains(&c));
    }
    fragment.slots.iter_mut().for_each(clean_component);
}

fn clean_component(component: &mut Component) {
    component.props.values_mut().for_each(clean_value);
    component.written.iter_mut().for_each(clean);
    let inside = [&mut component.children, &mut component.label];
    inside.into_iter().flatten().for_each(clean_fragment);
}

/// Call it on a parsed page, before anything is held back from it.
pub fn clean_page(page: &mut Page) {
    clean(&mut page.title);
    let texts = [
        &mut page.description,
        &mut page.excerpt,
        &mut page.lead,
        &mut page.category,
    ];
    texts.into_iter().flatten().for_each(clean);
    page.frontmatter.values_mut().for_each(clean_value);
    clean_fragment(&mut page.body);
    page.summary.iter_mut().for_each(clean_fragment);
    for heading in &mut page.headings {
        clean(&mut heading.text);
        heading.label.iter_mut().for_each(clean_fragment);
    }
    for term in &mut page.defines {
        let texts = [&mut term.title, &mut term.description];
        texts.into_iter().chain(&mut term.aliases).for_each(clean);
        clean_fragment(&mut term.summary);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_slot_cannot_be_written() {
        for text in ["a\u{E000}b", "a&#57344;b", "a&#xE000;b", "a&#Xe000;b", "a\u{2}b"] {
            assert!(!is_free(text));
            assert_eq!(removed(text), "ab", "{text}");
        }
        assert!(is_free("a &#2; &#x2014; &# &#57345; b;"));
        assert_eq!(removed("&#573&#57344;44;"), "");
    }

    #[test]
    fn values_lose_marks_in_texts_and_names() {
        let mut value = json!({ "a\u{2}": ["\u{2}s0\u{2}\u{E000}", { "b": "\u{1}c" }], "d": 1 });
        clean_value(&mut value);
        assert_eq!(value, json!({ "a": ["s0", { "b": "c" }], "d": 1 }));
    }
}
