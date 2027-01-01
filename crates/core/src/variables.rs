//! The values of `:var[name]`: written in `variables.yml`, or taken from a file of the project, so that they stay right.

use std::collections::BTreeMap;
use std::path::Path;

use fancy_regex::Regex;
use serde_json::Value;

use crate::code::files;
use crate::content::Content;
use crate::inline::Variables;

/// Reads `variables.yml`. Without that file there are no variables.
pub fn read(path: &Path, content: &Content) -> Result<Variables, String> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Ok(Variables::new());
    };
    let parsed: BTreeMap<String, Value> =
        serde_norway::from_str(&text).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    parsed
        .into_iter()
        .map(|(name, value)| match value {
            Value::Object(source) if source.contains_key("from") => {
                let found = from_file(&source, path.parent().unwrap_or(Path::new("")), content);
                let value = found.map_err(|problem| format!("{}: variable {name}: {problem}", path.display()))?;
                Ok((name, value))
            }
            value => Ok((name, text_of(&value))),
        })
        .collect()
}

fn text_of(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        other => other.to_string(),
    }
}

/// `from: ../package.json#version`, or `from: ../src/server.ts` with a pattern behind `match`.
fn from_file(source: &serde_json::Map<String, Value>, folder: &Path, content: &Content) -> Result<String, String> {
    let from = source["from"].as_str().ok_or("from needs the path of a file")?;
    let (name, key) = from.split_once('#').unwrap_or((from, ""));
    let text = files::read_for_site(content, &folder.join(name)).ok_or_else(|| {
        format!("there is no file {name} in this project. The path starts at the file with the variables")
    })?;
    if let Some(pattern) = source.get("match") {
        let pattern = pattern.as_str().ok_or("match needs a text")?;
        let regex = Regex::new(pattern).map_err(|e| format!("the pattern {pattern} cannot be read: {e}"))?;
        let found = regex.captures(&text).ok().flatten();
        let part = found.as_ref().and_then(|found| found.get(1).or_else(|| found.get(0)));
        return part
            .map(|part| part.as_str().trim().to_string())
            .ok_or_else(|| format!("nothing in {name} looks like {pattern}"));
    }
    if key.is_empty() {
        return Ok(text.trim().to_string());
    }
    let data = parse(name, &text)?;
    let found = key.split('.').try_fold(&data, |value, part| match value {
        Value::Array(list) => part.parse::<usize>().ok().and_then(|at| list.get(at)),
        value => value.get(part),
    });
    found.map(text_of).ok_or_else(|| format!("there is no {key} in {name}"))
}

fn parse(name: &str, text: &str) -> Result<Value, String> {
    let broken = |problem: String| format!("cannot read {name}: {problem}");
    match name.rsplit_once('.').map(|(_, end)| end) {
        Some("json") => serde_json::from_str(text).map_err(|e| broken(e.to_string())),
        Some("yml" | "yaml") => serde_norway::from_str(text).map_err(|e| broken(e.to_string())),
        Some("toml") => toml::from_str(text).map_err(|e| broken(e.to_string())),
        _ => Err(format!(
            "a name behind # works for json, yaml and toml. Use match for {name}"
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn values(variables: &str) -> Result<Variables, String> {
        static COUNT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let count = COUNT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let root = std::env::temp_dir().join(format!("pancakemd-variables-{}-{count}", std::process::id()));
        fs::create_dir_all(root.join("site/content")).unwrap();
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::write(
            root.join("package.json"),
            r#"{"version":"2.4.0","engines":{"node":[">=22"]}}"#,
        )
        .unwrap();
        fs::write(root.join("Cargo.toml"), "[package]\nversion = \"1.0\"\n").unwrap();
        fs::write(root.join("server.ts"), "export const PORT = 8080;\n").unwrap();
        fs::write(root.join("site/variables.yml"), variables).unwrap();
        let found = read(
            &root.join("site/variables.yml"),
            &Content::new(root.join("site/content")),
        );
        fs::remove_dir_all(root).unwrap();
        found
    }

    #[test]
    fn takes_values_from_files() {
        let found = values(
            "a: 1\nversion:\n  from: ../package.json#version\nnode: { from: ../package.json#engines.node.0 }\n\
             crate: { from: ../Cargo.toml#package.version }\nport: { from: ../server.ts, match: 'PORT = (\\d+)' }\n",
        )
        .unwrap();
        let of = |name: &str| found[name].as_str();
        assert_eq!(
            [of("a"), of("version"), of("node"), of("crate"), of("port")],
            ["1", "2.4.0", ">=22", "1.0", "8080"]
        );
    }

    #[test]
    fn says_what_is_wrong() {
        let problem = |text: &str| values(text).unwrap_err();
        assert!(problem("v: { from: ../lost.json#a }").contains("variable v: there is no file ../lost.json"));
        assert!(problem("v: { from: ../package.json#a.b }").contains("there is no a.b in ../package.json"));
        assert!(problem("v: { from: ../server.ts, match: HOST }").contains("looks like HOST"));
        assert!(problem("v: { from: ../server.ts#PORT }").contains("Use match"));
        assert!(problem("v: { from: ../../../../../../etc/hostname }").contains("no file"));
    }
}
