//! Turns API descriptions in the content folder into Markdown, which then becomes pages like any other.

mod document;
mod help;
pub mod ids;
mod jvm;
pub mod markup;
mod openapi;
pub mod options;
mod sample;
mod schema;
mod settings;
mod swagger;
mod text;
mod typescript;
mod words;

use std::collections::{BTreeMap, BTreeSet};

use crate::content::Content;
use crate::diagnostic::Diagnostic;
use document::Document;
use serde::Deserialize;
pub use words::Words;

/// Every endpoint has a list of these, and an endpoint gets a page.
const RESPONSES: [&str; 2] = ["responses:", "responses\":"];

/// How pages of an API look.
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct ApiOptions {
    /// Lets readers send the request of an endpoint.
    pub console: bool,
    /// Languages of the samples, in the order of the list.
    pub samples: Vec<Language>,
    pub words: Words,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    Curl,
    Javascript,
    Python,
    Go,
    Php,
    Ruby,
    Java,
}

impl Default for ApiOptions {
    fn default() -> Self {
        ApiOptions {
            console: true,
            samples: vec![
                Language::Curl,
                Language::Javascript,
                Language::Python,
                Language::Go,
                Language::Php,
                Language::Ruby,
                Language::Java,
            ],
            words: Words::default(),
        }
    }
}

/// A page that exists only in memory.
#[derive(Debug, PartialEq)]
pub struct Generated {
    pub text: String,
    /// The file it was made from.
    pub origin: String,
}

#[derive(Debug, Default)]
pub struct Reference {
    pages: BTreeMap<String, Generated>,
    /// Every file that was read, so that a change to one of them is noticed.
    files: BTreeSet<String>,
    /// Descriptions with hidden operations, which must not be published as they are.
    private: BTreeSet<String>,
    pub problems: Vec<Diagnostic>,
}

impl Reference {
    /// Reads the API descriptions among these files. Costs nothing for a site that has no YAML or JSON.
    pub fn read<'a>(content: &Content, assets: impl Iterator<Item = &'a String>, options: &ApiOptions) -> Self {
        let mut out = Reference::default();
        for path in assets.filter(|path| is_data(path)) {
            let Ok(text) = content.read(path) else {
                continue;
            };
            if !document::looks_like_api(&text) {
                continue;
            }
            out.files.insert(path.clone());
            let Some(document) = Document::load(content, path, &text, &options.words, &mut out.problems) else {
                continue;
            };
            let site = openapi::pages(&document, options);
            out.files.extend(document.files().cloned());
            out.problems.extend(document.take_problems());
            if site.has_hidden {
                out.private.insert(path.clone());
            }
            for (source, text) in site.pages {
                let origin = path.clone();
                out.pages.entry(source).or_insert(Generated { text, origin });
            }
            drop_aside(document);
        }
        out
    }

    /// Files outside of the content folder.
    pub fn outside_files(&self) -> impl Iterator<Item = &str> {
        self.files
            .iter()
            .map(String::as_str)
            .filter(|path| path.starts_with("../"))
    }

    pub fn page(&self, source: &str) -> Option<&Generated> {
        self.pages.get(source)
    }

    pub fn sources(&self) -> impl Iterator<Item = &String> {
        self.pages.keys()
    }

    pub fn is_private(&self, asset: &str) -> bool {
        self.private.contains(asset)
    }

    /// Whether a change to this file can change the generated pages.
    pub fn concerns(&self, file: &str) -> bool {
        is_data(file) || self.files.contains(file)
    }

    /// The pages that are not the same in both.
    pub fn difference(&self, other: &Self) -> BTreeSet<String> {
        self.sources()
            .chain(other.sources())
            .filter(|source| self.pages.get(*source) != other.pages.get(*source))
            .cloned()
            .collect()
    }
}

/// Clears up on another core. For a file of 10 MB that takes 10 ms.
fn drop_aside(value: impl Send + 'static) {
    rayon::spawn(move || drop(value));
}

/// About how many endpoints the API descriptions have, without parsing them.
pub fn expected_pages<'a>(content: &Content, assets: impl Iterator<Item = &'a String>) -> usize {
    let files = assets.filter(|path| is_data(path));
    let texts = files.filter_map(|path| std::fs::read_to_string(content.path(path)).ok());
    texts
        .filter(|text| text.contains("openapi") || text.contains("swagger"))
        .map(|text| RESPONSES.iter().map(|key| text.matches(key).count()).sum::<usize>())
        .sum()
}

fn is_data(path: &str) -> bool {
    [".yaml", ".yml", ".json"]
        .iter()
        .any(|extension| path.ends_with(extension))
}
