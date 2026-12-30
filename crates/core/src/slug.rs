use std::collections::HashSet;

use unicode_normalization::char::is_combining_mark;

#[derive(Debug, Default)]
pub struct Slugger {
    seen: HashSet<String>,
}

impl Slugger {
    /// Claims an id chosen by the author. Returns false when it was already taken.
    pub fn reserve(&mut self, id: &str) -> bool {
        self.seen.insert(id.to_string())
    }

    pub fn slug(&mut self, text: &str) -> String {
        let base = slugify(text);
        if self.seen.insert(base.clone()) {
            return base;
        }
        let mut n = 1;
        loop {
            let candidate = format!("{base}-{n}");
            if self.seen.insert(candidate.clone()) {
                return candidate;
            }
            n += 1;
        }
    }
}

/// The joiners between letters of Persian and Indian languages stay, as on GitHub.
pub fn slugify(text: &str) -> String {
    text.trim()
        .to_lowercase()
        .chars()
        .filter_map(|c| match c {
            ' ' => Some('-'),
            '-' | '_' => Some(c),
            '\u{200C}' | '\u{200D}' => Some(c),
            c if c.is_alphanumeric() || is_combining_mark(c) => Some(c),
            _ => None,
        })
        .collect()
}

/// The same as `slugify` in the theme's `html.ts`, which makes the anchors of fields and updates and compares tags.
pub fn theme_slug(text: &str) -> String {
    let text = text.to_lowercase();
    let words = text
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty());
    words.collect::<Vec<_>>().join("-")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same list is in `tests/unit/html.test.ts`.
    #[test]
    fn slugs_are_the_same_as_in_the_theme() {
        assert_eq!(theme_slug("Release Notes!"), "release-notes");
        assert_eq!(theme_slug(" C++ / Überblick "), "c-überblick");
        assert_eq!(theme_slug("ภาษาไทย"), "ภาษาไทย");
        assert_eq!(theme_slug("ที่นี่ 2"), "ที-นี-2");
        assert_eq!(theme_slug("Ⓐ ½ x²"), "ⓐ-½-x²");
        assert_eq!(theme_slug("?!"), "");
    }

    #[test]
    fn keeps_the_marks_of_other_scripts() {
        assert_eq!(slugify("ที่นี่ 2"), "ที่นี่-2");
        assert_eq!(slugify("हिन्दी गाइड"), "हिन्दी-गाइड");
        assert_eq!(slugify("نرم\u{200C}افزار"), "نرم\u{200C}افزار");
    }

    #[test]
    fn dedupes_like_github() {
        let mut s = Slugger::default();
        assert_eq!(s.slug("Hello, World!"), "hello-world");
        assert_eq!(s.slug("Hello World"), "hello-world-1");
        assert_eq!(s.slug("Hello World"), "hello-world-2");
    }
}
