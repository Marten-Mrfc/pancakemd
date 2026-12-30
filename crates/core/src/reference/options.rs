//! `::options{from="../src/types.ts#Config"}`: a list of fields from a TypeScript type or a JSON schema.

use std::cell::RefCell;
use std::rc::Rc;

use serde_json::{Map, Value, json};

use super::Words;
use super::document::Document;
use super::help::{self, Entry};
use super::schema::{Direction, Schemas};
use super::text::label;
use super::{jvm, settings, typescript};
use crate::code::files;
use crate::content::Content;
use crate::diagnostic::{Diagnostic, closest};
use crate::route;

enum Language {
    TypeScript,
    Kotlin,
    Java,
}

/// The types in a file. A page often lists the fields of several types from one file, which is then read once.
fn types(content: &Content, path: &str, text: &str, words: &Words, language: Language) -> Rc<Document> {
    thread_local! {
        static LAST: RefCell<Option<Rc<Document>>> = const { RefCell::new(None) };
    }
    let last = LAST.take().filter(|last| last.is_of(path, text, words));
    let document = last.unwrap_or_else(|| {
        let root = match language {
            Language::TypeScript => typescript::schemas(text),
            Language::Kotlin => jvm::schemas(text, true),
            Language::Java => jvm::schemas(text, false),
        };
        Rc::new(Document::of_schema(content, path, text, words, root))
    });
    LAST.set(Some(document.clone()));
    document
}

pub struct Options {
    /// Path from the content folder.
    pub path: String,
    written: String,
    name: String,
    only: Vec<String>,
    /// The props of the `:::fields` around the list.
    around: String,
}

impl Options {
    pub fn read(props: &Map<String, Value>, page: &str) -> Option<Self> {
        let written = props.get("from")?.as_str()?;
        let (file, name) = written.split_once('#').unwrap_or((written, ""));
        let path = match file.strip_prefix('/') {
            Some(rooted) => files::resolve("", rooted),
            None => files::resolve(route::parent_dir(page), file),
        };
        let only = props.get("only").and_then(Value::as_str).unwrap_or_default();
        let prefix = props.get("prefix").and_then(Value::as_str);
        Some(Options {
            around: prefix.map_or_else(String::new, |prefix| format!("{{prefix={}}}", json!(prefix))),
            path,
            written: written.to_string(),
            name: name.to_string(),
            only: only
                .split([',', ' '])
                .filter(|n| !n.is_empty())
                .map(str::to_string)
                .collect(),
        })
    }

    /// The fields as a `:::fields` block.
    pub fn markdown(&self, content: &Content, words: &Words, problems: &mut Vec<Diagnostic>) -> String {
        let list = if self.is_help() {
            self.help(content, words, |title, list| {
                let title = title.map(|title| format!("[{}]", label(title))).unwrap_or_default();
                format!(":::fields{title}{}\n{list}\n:::\n", self.around)
            })
        } else {
            let list = self.list(content, words, problems);
            list.map(|list| format!(":::fields{}\n{}\n:::\n", self.around, list.trim_end()))
        };
        match list {
            Ok(list) => list,
            Err(problem) => {
                problems.push(problem);
                String::new()
            }
        }
    }

    pub fn list(&self, content: &Content, words: &Words, problems: &mut Vec<Diagnostic>) -> Result<String, Diagnostic> {
        if self.is_help() {
            return self.help(content, words, |title, list| {
                let title = title.map(|title| format!("**{title}**\n\n")).unwrap_or_default();
                format!("{title}{list}\n")
            });
        }
        let text = self.text(content)?;
        let document = match self.language() {
            Some(language) => types(content, &self.path, &text, words, language),
            None => {
                let root = self.schema(&text)?;
                Rc::new(Document::of_schema(content, &self.path, &text, words, root))
            }
        };
        let pointer = self.pointer(document.root())?;
        let schemas = Schemas::new(&document, None);
        let reference = json!({ "$ref": format!("{}#{pointer}", self.path) });
        let schema = self.selected(&schemas, reference, problems);
        let list = schemas.list(&schema, Direction::Request);
        if list.is_empty() {
            let message = format!("{} has no fields to list", self.written);
            return Err(Diagnostic::warning("options/empty", message));
        }
        Ok(list)
    }

    /// The language of a file with types.
    fn language(&self) -> Option<Language> {
        match self.path.rsplit_once('.')?.1 {
            "ts" | "tsx" | "mts" | "cts" => Some(Language::TypeScript),
            "kt" | "kts" => Some(Language::Kotlin),
            "java" => Some(Language::Java),
            _ => None,
        }
    }

    /// The schema in a data file, or one of its settings.
    fn schema(&self, text: &str) -> Result<Value, Diagnostic> {
        if self.path.ends_with(".toml") {
            return Ok(settings::toml(text));
        }
        let root = super::document::parse(text).map_err(|(message, line)| {
            let message = format!("cannot read the options in {}: {message} (line {line})", self.written);
            Diagnostic::error("options/invalid", message)
        })?;
        Ok(if is_settings(&root) {
            settings::yaml(text, &root)
        } else {
            root
        })
    }

    fn text(&self, content: &Content) -> Result<String, Diagnostic> {
        files::read(content, &self.path).ok_or_else(|| {
            let message = format!("there is no file {} to list options from", self.written);
            Diagnostic::error("options/missing-file", message)
                .hint("The path starts at this page, or at the content folder when it begins with /")
        })
    }

    /// Whether the file has what a program prints for `--help`.
    fn is_help(&self) -> bool {
        self.path.ends_with(".txt")
    }

    /// The usage and every section of a help text, or the section and options that were asked for.
    fn help(
        &self,
        content: &Content,
        words: &Words,
        block: impl Fn(Option<&str>, &str) -> String,
    ) -> Result<String, Diagnostic> {
        let help = help::read(&self.text(content)?);
        if help.sections.is_empty() {
            let message = format!("{} has no options to list", self.written);
            return Err(Diagnostic::warning("options/empty", message)
                .hint("A .txt file is read as what a program prints for --help"));
        }
        let titles = || help.sections.iter().map(|section| section.title.as_str());
        if !self.name.is_empty() && !help.sections.iter().any(|section| section.is_called(&self.name)) {
            let message = format!("there is no section {} in {}", self.name, self.path);
            let found = closest(&self.name, titles()).map(str::to_string);
            return Err(Diagnostic::error("options/missing-type", message).did_you_mean(found));
        }
        let all = || help.sections.iter().flat_map(|section| &section.entries);
        if let Some(name) = self.only.iter().find(|name| !all().any(|entry| entry.is_called(name))) {
            let message = format!("there is no option {name} in {}", self.written);
            return Err(Diagnostic::error("options/unknown-field", message));
        }
        let list = |entries: Vec<&Entry>| {
            entries
                .iter()
                .map(|entry| entry.item(words))
                .collect::<Vec<_>>()
                .join("\n")
        };
        if !self.only.is_empty() {
            let chosen = self
                .only
                .iter()
                .filter_map(|name| all().find(|entry| entry.is_called(name)));
            return Ok(block(None, &list(chosen.collect())));
        }
        let is_whole = self.name.is_empty();
        let sections = help
            .sections
            .iter()
            .filter(|section| is_whole || section.is_called(&self.name));
        let mut blocks = Vec::new();
        if is_whole && !help.usage.is_empty() {
            blocks.push(format!("```sh\n{}\n```\n", help.usage.join("\n")));
        }
        for section in sections {
            let title = Some(section.title.as_str()).filter(|title| is_whole && !title.is_empty());
            blocks.push(block(title, &list(section.entries.iter().collect())));
        }
        Ok(blocks.join("\n"))
    }

    fn pointer(&self, root: &Value) -> Result<String, Diagnostic> {
        let groups = ["$defs", "definitions"];
        let groups = groups
            .iter()
            .map(|group| format!("/{group}"))
            .chain(["/components/schemas".to_string()]);
        let groups: Vec<_> = groups
            .filter_map(|group| Some((root.pointer(&group)?.as_object()?, group)))
            .collect();
        if self.name.starts_with('/') && root.pointer(&self.name).is_some() {
            return Ok(self.name.clone());
        }
        if self.name.is_empty() {
            let is_schema = ["properties", "allOf", "oneOf", "anyOf", "$ref"]
                .iter()
                .any(|key| root.get(*key).is_some());
            if let ([(map, group)], false) = (groups.as_slice(), is_schema)
                && map.len() == 1
                && let Some(name) = map.keys().next()
            {
                return Ok(format!("{group}/{name}"));
            }
            if is_schema {
                return Ok(String::new());
            }
            let message = format!("{} holds more than one type", self.written);
            return Err(Diagnostic::error("options/no-name", message)
                .hint(format!("Name one, such as from=\"{}#Config\"", self.written)));
        }
        if let Some((_, group)) = groups.iter().find(|(map, _)| map.contains_key(&self.name)) {
            return Ok(format!("{group}/{}", self.name));
        }
        let section = format!("/properties/{}", self.name.replace('.', "/properties/"));
        if root.pointer(&section).is_some() {
            return Ok(section);
        }
        let names = groups.iter().flat_map(|(map, _)| map.keys().map(String::as_str));
        let sections = root.get("properties").and_then(Value::as_object);
        let names = names.chain(sections.into_iter().flat_map(|map| map.keys().map(String::as_str)));
        let message = format!("there is no type \"{}\" in {}", self.name, self.path);
        let near = closest(&self.name, names).map(|near| format!("\"{near}\""));
        Err(Diagnostic::error("options/missing-type", message).did_you_mean(near))
    }

    /// Keeps the fields named in `only`, in that order.
    fn selected(&self, schemas: &Schemas, reference: Value, problems: &mut Vec<Diagnostic>) -> Value {
        if self.only.is_empty() {
            return reference;
        }
        let mut map = schemas.owned(&reference).0.into_owned();
        let Some(Value::Object(all)) = map.shift_remove("properties") else {
            return reference;
        };
        let mut kept = Map::new();
        for name in &self.only {
            if let Some(schema) = all.get(name) {
                kept.insert(name.clone(), schema.clone());
                continue;
            }
            let message = format!("there is no field \"{name}\" in {}, but `only` lists it", self.written);
            let near = closest(name, all.keys().map(String::as_str)).map(|near| format!("\"{near}\""));
            problems.push(Diagnostic::warning("options/unknown-field", message).did_you_mean(near));
        }
        map.insert("properties".into(), Value::Object(kept));
        Value::Object(map)
    }
}

/// Whether a file holds values instead of a description of them.
fn is_settings(root: &Value) -> bool {
    let words = [
        "$schema",
        "$defs",
        "definitions",
        "properties",
        "allOf",
        "oneOf",
        "anyOf",
        "$ref",
        "$id",
    ];
    root.is_object()
        && root.pointer("/components/schemas").is_none()
        && !words.iter().any(|word| root.get(*word).is_some())
}
