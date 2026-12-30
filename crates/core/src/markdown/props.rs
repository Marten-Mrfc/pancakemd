//! The values of attributes: variables, links, glossary terms and elements.

use serde_json::{Map, Value};

use super::Converter;
use super::frames::unwrap_paragraph;
use crate::diagnostic::{Diagnostic, closest};
use crate::images::{self, Image};
use crate::jsx;
use crate::links::{self, Link, Target};
use crate::{glossary, video};

const LINK_PROPS: [&str; 13] = [
    "href", "to", "link", "src", "poster", "captions", "image", "img", "before", "after", "light", "dark", "icon",
];

impl<'a> Converter<'a, '_> {
    pub(super) fn resolve_term(&mut self, props: &mut Map<String, Value>) {
        self.found.uses_terms = true;
        let written = props.get("as").or_else(|| props.get("label"));
        let written = match written {
            Some(Value::String(text)) => text.clone(),
            Some(other) => other.to_string(),
            None => String::new(),
        };
        if let Some(id) = self.ctx.glossary.find(&written) {
            self.found.terms.insert(id.to_string());
            props.insert("term".into(), Value::String(id.to_string()));
            return;
        }
        if self.ctx.glossary.is_empty() {
            let problem = Diagnostic::warning("glossary/missing", ":term is used, but there is no glossary yet");
            self.report(problem.hint("Add one page per term in content/glossary/, such as content/glossary/widget.md"));
            return;
        }
        let problem = Diagnostic::warning("glossary/unknown", format!("\"{written}\" is not in the glossary"));
        let problem = match self.ctx.glossary.suggest(&written) {
            Some(near) => problem.did_you_mean(Some(format!("\"{near}\""))),
            None => problem.hint(format!(
                "Add it as content/{}{}.md.",
                glossary::FOLDER,
                crate::slug::slugify(&written)
            )),
        };
        self.report(problem);
    }

    /// Resolves file paths and links in attributes the same way as Markdown links and images.
    pub(super) fn resolve_props(&mut self, props: &mut Map<String, Value>) {
        if let Some(id) = props.get_mut("id") {
            let text = id.as_str().map_or_else(|| id.to_string(), str::to_string);
            self.found.anchors.insert(text.clone());
            *id = Value::String(text);
        }
        let mut local = None;
        let mut picture = None;
        for (key, value) in props.iter_mut() {
            let Value::String(text) = value else { continue };
            if text.contains(":var[") {
                *text = self.substitute(text);
            }
            let relative = text.starts_with("./") || text.starts_with("../");
            let known = LINK_PROPS.contains(&key.as_str());
            let named_file = known
                && !matches!(
                    key.as_str(),
                    "icon" | "before" | "after" | "light" | "dark" | "to" | "link"
                );
            if !known
                || !(relative || text.starts_with('/') || text.starts_with('#') || named_file && text.contains('.'))
            {
                continue;
            }
            let (href, target) = self.reference(&text.clone());
            if let (Some(Target::Page { route, .. }), "to") = (&target, key.as_str()) {
                self.found.references.insert(href.clone(), route.clone());
            }
            *text = href;
            if let (Some(Target::Asset(path)), "src" | "img" | "image") = (target, key.as_str()) {
                if key == "image" {
                    picture = Some(path.clone());
                }
                local = Some(path);
            }
        }
        if let Some(image) = picture
            .filter(|_| self.ctx.images && !props.contains_key("srcset"))
            .and_then(|path| Image::read(self.ctx.content, &path))
        {
            let base = self.ctx.content.base_of(&image.source, self.ctx.base);
            props.insert("srcset".into(), image.srcset(base).into());
            self.found.images.push(image);
        }
        if props.contains_key("width") || props.contains_key("height") {
            return;
        }
        let size = local.and_then(|path| {
            let path = self.ctx.content.asset(&path);
            images::measure(&path).or_else(|| video::measure(&path))
        });
        if let Some((width, height)) = size {
            props.insert("width".into(), width.into());
            props.insert("height".into(), height.into());
        }
    }

    /// Converts elements used as attribute values. Returns whether there were any.
    pub(super) fn resolve_elements(&mut self, value: &mut Value, line: u32) -> bool {
        if let Some(source) = jsx::element_source(value) {
            self.found.without_terms += 1;
            let nested = self.nested(source.trim(), line, self.ctx, self.chain);
            self.found.without_terms -= 1;
            let mut fragment = unwrap_paragraph(nested);
            fragment.html.truncate(fragment.html.trim_end().len());
            *value = serde_json::json!({ "$fragment": fragment });
            return true;
        }
        let mut found = false;
        match value {
            Value::Array(items) => {
                for item in items {
                    found |= self.resolve_elements(item, line);
                }
            }
            Value::Object(entries) => {
                for entry in entries.values_mut() {
                    found |= self.resolve_elements(entry, line);
                }
            }
            _ => {}
        }
        found
    }

    pub(super) fn report_expressions(&mut self, unsupported: &mut Vec<String>, line: u32) {
        for expression in unsupported.drain(..) {
            let message = format!("{{{expression}}} cannot be used as an attribute");
            let problem = Diagnostic::warning("component/expression", message);
            self.report(
                problem
                    .at(line)
                    .hint("Use text, numbers, true, false, lists, objects or elements."),
            );
        }
    }

    pub(super) fn variable(&mut self, name: &str) -> String {
        let name = name.trim();
        self.found.vars.insert(name.to_string());
        if let Some(value) = self.ctx.vars.get(name) {
            return value.clone();
        }
        let mut known: Vec<&str> = self.ctx.vars.keys().map(String::as_str).collect();
        known.sort_unstable();
        let problem = Diagnostic::warning("variable/unknown", format!("unknown variable \"{name}\""));
        self.report(problem.did_you_mean(closest(name, known).map(|k| format!("\"{k}\""))));
        format!("⚠ var:{name}")
    }

    pub(super) fn substitute(&mut self, text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while let Some(start) = rest.find(":var[") {
            let Some(end) = rest[start..].find(']').map(|i| start + i) else {
                break;
            };
            out.push_str(&rest[..start]);
            out.push_str(&self.variable(&rest[start + 5..end]));
            rest = &rest[end + 1..];
        }
        out.push_str(rest);
        out
    }

    pub(super) fn link(&mut self, url: &str) -> String {
        self.reference(url).0
    }

    pub(super) fn reference(&mut self, url: &str) -> (String, Option<Target>) {
        let url = if url.contains(":var[") {
            self.substitute(url)
        } else {
            url.to_string()
        };
        if links::is_script(&url) {
            self.report(
                Diagnostic::warning("link/script", "a link cannot run a script")
                    .hint("Give the page a component with a script, or write the link as HTML"),
            );
            return ("#".into(), None);
        }
        let mut resolved = self.ctx.content.resolve(&url, self.ctx.source, self.ctx.base);
        if let Some(Target::Asset(file)) = &resolved.target {
            let base = self.ctx.content.base_of(file, self.ctx.base);
            if base != self.ctx.base {
                resolved = self.ctx.content.resolve(&url, self.ctx.source, base);
            }
        }
        if let Some(target) = &resolved.target {
            let line = self.line();
            self.found.links.push(Link {
                target: target.clone(),
                raw: url,
                file: self.ctx.source.to_string(),
                line,
            });
        }
        (resolved.href, resolved.target)
    }
}
