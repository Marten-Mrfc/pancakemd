//! `{{ site.name }}` in folders of Jekyll and Eleventy, with values from `_config.yml` and the files with data.

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

use serde_json::Value;

use crate::content::Content;
use crate::route;

/// Files whose values are those of `site`.
const SETTINGS: [&str; 6] = [
    "_config.yml",
    "_data/site.yml",
    "src/_data/site.yml",
    "src/_data/site.json",
    "src/data/site.yml",
    "data/site.yml",
];
/// The address of the old site says nothing about this one.
const LEFT_OUT: [&str; 3] = ["site.url", "site.baseurl", "site.github.url"];

pub(super) fn is_used(body: &str) -> bool {
    body.contains("{{site.") || body.contains("{{ site.")
}

/// The values for the pages of each folder.
pub type SiteValues = HashMap<String, Arc<HashMap<String, String>>>;

pub(super) fn filled(body: &str, source: &str, content: &Content) -> Option<String> {
    let folder = route::parent_dir(source);
    let known = content.site_values.lock().ok()?.get(folder).cloned();
    let values = known.unwrap_or_else(|| {
        let read = Arc::new(read(folder, content));
        if let Ok(mut all) = content.site_values.lock() {
            all.insert(folder.to_string(), Arc::clone(&read));
        }
        read
    });
    if values.is_empty() {
        return None;
    }
    let mut out = String::with_capacity(body.len());
    let mut done = 0;
    let mut at = 0;
    while let Some(found) = body[at..].find('{').map(|i| at + i) {
        let rest = &body[found..];
        if rest.starts_with("{% raw %}") {
            at = rest.find("{% endraw %}").map_or(body.len(), |end| found + end);
            continue;
        }
        at = found + 1;
        let Some((name, len)) = name(rest) else { continue };
        let Some(value) = values.get(name) else { continue };
        out.push_str(&body[done..found]);
        out.push_str(value);
        done = found + len;
        at = done;
    }
    out.push_str(&body[done..]);
    (done > 0).then_some(out)
}

/// The name in `{{ site.name }}`, and how long that is.
fn name(text: &str) -> Option<(&str, usize)> {
    let inner = text.strip_prefix("{{")?;
    let end = inner.find("}}")?;
    let name = inner[..end].trim();
    name.starts_with("site.").then_some((name, end + 4))
}

fn read(folder: &str, content: &Content) -> HashMap<String, String> {
    let top = content
        .project
        .as_ref()
        .map_or(content.dir.as_path(), |project| &project.root);
    let folder = content.dir.join(folder);
    let folders = folder.ancestors().take_while(|dir| dir.starts_with(top));
    for folder in folders {
        let mut values = HashMap::new();
        for file in SETTINGS {
            add("site", &parsed(&folder.join(file)), &mut values);
        }
        if folder.join("_config.yml").is_file() {
            add_data(&folder.join("_data"), &mut values);
        }
        if !values.is_empty() {
            LEFT_OUT.iter().for_each(|name| drop(values.remove(*name)));
            return values;
        }
    }
    HashMap::new()
}

fn add_data(folder: &Path, values: &mut HashMap<String, String>) {
    for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
        let path = entry.path();
        let is_data = path
            .extension()
            .is_some_and(|end| end == "yml" || end == "yaml" || end == "json");
        if let Some(name) = path.file_stem().and_then(|name| name.to_str()).filter(|_| is_data) {
            add(&format!("site.data.{name}"), &parsed(&path), values);
        }
    }
}

fn parsed(file: &Path) -> Value {
    let text = std::fs::read_to_string(file).unwrap_or_default();
    serde_norway::from_str(&text).unwrap_or_default()
}

fn add(name: &str, value: &Value, values: &mut HashMap<String, String>) {
    match value {
        Value::Object(inner) => {
            for (key, value) in inner {
                add(&format!("{name}.{key}"), value, values);
            }
        }
        Value::String(text) => drop(values.insert(name.to_string(), text.trim_end().to_string())),
        Value::Number(number) => drop(values.insert(name.to_string(), number.to_string())),
        _ => {}
    }
}
