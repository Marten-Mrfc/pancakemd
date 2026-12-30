//! The words that PancakeMD adds to generated pages, in the language of the site. The English text is the key.

use std::collections::HashMap;

use serde::Deserialize;

use crate::slug::slugify;

#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
#[serde(transparent)]
pub struct Words(HashMap<String, String>);

impl Words {
    pub fn say<'w>(&'w self, english: &'w str) -> &'w str {
        self.0.get(english).map_or(english, String::as_str)
    }

    /// Fills in names between braces, such as `From {least} to {most}.`
    pub fn fill(&self, english: &str, values: &[(&str, &str)]) -> String {
        let mut out = String::new();
        let mut rest = self.say(english);
        while let Some((before, after)) = rest.split_once('{') {
            let Some((name, after)) = after.split_once('}') else {
                break;
            };
            out.push_str(before);
            out.push_str(
                values
                    .iter()
                    .find(|(known, _)| *known == name)
                    .map_or("", |(_, value)| value),
            );
            rest = after;
        }
        out.push_str(rest);
        out
    }

    /// A heading that keeps its English address, so that links work in every language.
    pub fn heading(&self, english: &str) -> String {
        let word = self.say(english);
        if word == english {
            return format!("## {word}\n\n");
        }
        format!("## {word} {{#{}}}\n\n", slugify(english))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn translates_and_fills_in() {
        let words: Words =
            serde_json::from_str(r#"{"From {a} to {b}.": "{b} max, {a} min.", "Body": "Inhoud"}"#).unwrap();
        assert_eq!(
            words.fill("From {a} to {b}.", &[("a", "{b}"), ("b", "9")]),
            "9 max, {b} min."
        );
        assert_eq!(words.fill("Only {a}.", &[("a", "1")]), "Only 1.");
        assert_eq!(words.heading("Body"), "## Inhoud {#body}\n\n");
        assert_eq!(words.heading("Path parameters"), "## Path parameters\n\n");
    }
}
