use std::collections::{BTreeMap, HashSet};
use std::sync::{Mutex, PoisonError};

use serde_json::Value;

use super::text::plain_line;
use super::{Words, swagger};
use crate::code::files;
use crate::content::Content;
use crate::diagnostic::{Diagnostic, closest};
use crate::marks;
use crate::{links, route};

const MAX_HOPS: usize = 32;

/// An API description with the files it refers to. Every `$ref` is rewritten to `file#/pointer`.
pub struct Document {
    pub path: String,
    pub words: Words,
    text: String,
    files: BTreeMap<String, Value>,
    /// Every `$ref`, as it is after the rewrite.
    references: HashSet<String>,
    problems: Mutex<Vec<Diagnostic>>,
}

/// What a `$ref` leads to.
#[derive(Clone, Copy)]
pub struct Found<'d> {
    pub value: &'d Value,
    /// The last `$ref` followed, which identifies a shared schema.
    pub reference: Option<&'d str>,
}

static NOTHING: Value = Value::Null;

/// A quick look before parsing, so that other data files cost almost nothing.
pub fn looks_like_api(text: &str) -> bool {
    let is_json = text.trim_start().starts_with('{');
    ["openapi", "swagger"].iter().any(|word| {
        if is_json {
            return text.contains(&format!("\"{word}\""));
        }
        text.lines().any(|line| {
            let line = line.trim_start_matches(['"', '\'', '\u{feff}']);
            line.strip_prefix(word)
                .is_some_and(|rest| rest.trim_start_matches(['"', '\'', ' ']).starts_with(':'))
        })
    })
}

impl Document {
    /// Returns nothing when the file is not an API description, or cannot be used as one.
    pub fn load(
        content: &Content,
        path: &str,
        text: &str,
        words: &Words,
        problems: &mut Vec<Diagnostic>,
    ) -> Option<Self> {
        let mut root = match parse(text) {
            Ok(root) => root,
            Err((message, line)) => {
                problems.push(
                    Diagnostic::error("openapi/invalid", format!("cannot be read: {message}"))
                        .file(path)
                        .at(line),
                );
                return None;
            }
        };
        let version = root.get("openapi").or_else(|| root.get("swagger"))?;
        let version = version.as_str().map_or_else(|| version.to_string(), str::to_string);
        if version.starts_with("2.") {
            swagger::upgrade(&mut root);
        } else if !version.starts_with("3.") {
            let line = line_of(text, &["swagger"]).or_else(|| line_of(text, &["openapi"]));
            problems.push(
                Diagnostic::warning(
                    "openapi/version",
                    format!("describes an API in version {version} of the format"),
                )
                .file(path)
                .at(line.unwrap_or(1))
                .hint("OpenAPI 3 and Swagger 2 files become pages."),
            );
            return None;
        }
        Some(Document::of_schema(content, path, text, words, root))
    }

    /// A file with only schemas in it.
    pub fn of_schema(content: &Content, path: &str, text: &str, words: &Words, root: Value) -> Self {
        let mut document = Document {
            path: path.to_string(),
            words: words.clone(),
            text: text.to_string(),
            files: BTreeMap::new(),
            references: HashSet::new(),
            problems: Mutex::default(),
        };
        document.add(content, path.to_string(), root);
        document
    }

    fn add(&mut self, content: &Content, path: String, mut value: Value) {
        let mut others = Vec::new();
        absolute_references(&mut value, &path, &mut others, &mut self.references);
        self.files.insert(path, value);
        for other in others {
            if self.files.contains_key(&other) {
                continue;
            }
            let read = files::read(content, &other).ok_or_else(|| "it does not exist".to_string());
            match read.and_then(|text| parse(&text).map_err(|(message, _)| message)) {
                Ok(value) => self.add(content, other, value),
                Err(message) => {
                    self.report(
                        "openapi/missing-file",
                        format!("refers to {other}, but {message}"),
                        &[&other],
                    );
                    self.files.insert(other, Value::Null);
                }
            }
        }
    }

    /// Whether this was made from the same file as it is now. Only for a file that refers to no others.
    pub fn is_of(&self, path: &str, text: &str, words: &Words) -> bool {
        self.path == path && self.text == text && self.words == *words
    }

    pub fn root(&self) -> &Value {
        &self.files[&self.path]
    }

    pub fn files(&self) -> impl Iterator<Item = &String> {
        self.files.keys()
    }

    pub fn references(&self) -> impl Iterator<Item = &String> {
        self.references.iter()
    }

    /// In the order of the file, because pages are made side by side and report in any order.
    pub fn take_problems(&self) -> Vec<Diagnostic> {
        let mut problems = std::mem::take(&mut *self.problems.lock().unwrap_or_else(PoisonError::into_inner));
        problems.sort_by(|a, b| (a.line, a.code, &a.message).cmp(&(b.line, b.code, &b.message)));
        problems
    }

    pub fn follow<'d>(&'d self, value: &'d Value) -> Found<'d> {
        let mut found = Found { value, reference: None };
        for _ in 0..MAX_HOPS {
            let Some(reference) = found.value.get("$ref").and_then(Value::as_str) else {
                return found;
            };
            let Some(target) = self.target(reference) else {
                self.missing(reference);
                return Found {
                    value: &NOTHING,
                    reference: None,
                };
            };
            found = Found {
                value: target,
                reference: Some(reference),
            };
        }
        let written = found.reference.unwrap_or_default();
        self.report(
            "openapi/reference-loop",
            format!("{written} only refers to itself"),
            &[],
        );
        Found {
            value: &NOTHING,
            reference: None,
        }
    }

    fn target(&self, reference: &str) -> Option<&Value> {
        let (file, pointer) = reference.split_once('#').unwrap_or((reference, ""));
        self.files.get(file)?.pointer(&links::decode(pointer))
    }

    fn missing(&self, reference: &str) {
        let (file, pointer) = reference.split_once('#').unwrap_or((reference, ""));
        if self.files.get(file).is_none_or(Value::is_null) {
            if reference.contains("://") {
                let message = format!("refers to {reference}, and PancakeMD does not download anything");
                self.report("openapi/remote-reference", message, &[reference]);
            }
            return;
        }
        let (parent, name) = pointer.rsplit_once('/').unwrap_or(("", pointer));
        let siblings = self.files[file].pointer(parent).and_then(Value::as_object);
        let near = siblings.and_then(|map| closest(name, map.keys().map(String::as_str)));
        let place = if file == self.path { "" } else { file };
        let written = format!("{place}#{pointer}");
        let mut problem = Diagnostic::warning(
            "openapi/missing-reference",
            format!("refers to {written}, which does not exist"),
        );
        problem = problem.did_you_mean(near.map(|near| format!("{place}#{parent}/{near}")));
        self.push(problem, &[&written]);
    }

    /// Reports a problem at the line where these keys or values follow each other.
    pub fn report(&self, code: &'static str, message: String, place: &[&str]) {
        self.push(Diagnostic::warning(code, message), place);
    }

    fn push(&self, mut problem: Diagnostic, place: &[&str]) {
        problem = problem.file(&self.path);
        if let Some(line) = line_of(&self.text, place) {
            problem = problem.at(line);
        }
        let mut problems = self.problems.lock().unwrap_or_else(PoisonError::into_inner);
        if !problems.contains(&problem) {
            problems.push(problem);
        }
    }
}

pub fn parse(text: &str) -> Result<Value, (String, u32)> {
    let number = |line: usize| u32::try_from(line).unwrap_or(1);
    if text.trim_start().starts_with('{')
        && let Ok(mut value) = serde_json::from_str(text)
    {
        marks::clean_value(&mut value);
        return Ok(value);
    }
    let read = serde_norway::from_str(text).map(|mut value| {
        marks::clean_value(&mut value);
        value
    });
    read.map_err(|error| {
        let line = error.location().map_or(1, |place| number(place.line()));
        (plain_line(&error.to_string()), line)
    })
}

/// The line on which the last of these words stands, each searched for after the one before it.
fn line_of(text: &str, words: &[&str]) -> Option<u32> {
    let mut at = 0;
    for word in words {
        at += text.get(at..)?.find(word)?;
    }
    (!words.is_empty()).then(|| u32::try_from(text[..at].matches('\n').count() + 1).unwrap_or(1))
}

fn absolute_references(value: &mut Value, file: &str, others: &mut Vec<String>, all: &mut HashSet<String>) {
    match value {
        Value::Object(map) => {
            for (key, value) in map {
                match value {
                    Value::String(reference) if key == "$ref" => {
                        if let Some(pointer) = reference.strip_prefix('#') {
                            *reference = format!("{file}#{pointer}");
                        } else if !reference.contains("://") {
                            let (path, pointer) = reference.split_once('#').unwrap_or((reference, ""));
                            let path = files::resolve(route::parent_dir(file), path);
                            others.push(path.clone());
                            *reference = format!("{path}#{pointer}");
                        }
                        if !all.contains(reference) {
                            all.insert(reference.clone());
                        }
                    }
                    _ => absolute_references(value, file, others, all),
                }
            }
        }
        Value::Array(items) => {
            for item in items {
                absolute_references(item, file, others, all);
            }
        }
        _ => {}
    }
}
