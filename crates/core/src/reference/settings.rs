//! Reads a config file with comments, such as `application.yml`, as a JSON schema: the values are the defaults, and the
//! comments above them the descriptions.

use std::collections::HashMap;

use serde_json::{Map, Value, json};

use super::document;
use crate::literal;

type Path = Vec<String>;

#[derive(Default)]
struct Notes {
    comments: HashMap<Path, String>,
    /// Options that are written but turned off, such as `#port: 8080`. Their value is an example.
    off: Vec<(Path, String)>,
}

pub fn yaml(text: &str, root: &Value) -> Value {
    let notes = yaml_notes(text);
    let mut root = root.clone();
    for (path, value) in &notes.off {
        let value = document::parse(value).unwrap_or(Value::Null);
        insert(&mut root, path, value);
    }
    schema(&root, &mut Vec::new(), &notes)
}

pub fn toml(text: &str) -> Value {
    let (root, notes) = toml_notes(text);
    schema(&root, &mut Vec::new(), &notes)
}

fn schema(value: &Value, path: &mut Path, notes: &Notes) -> Value {
    let mut out = Map::new();
    if let Some(comment) = notes.comments.get(path) {
        out.insert("description".into(), json!(comment));
    }
    let kind = match value {
        Value::Object(map) => {
            let mut properties = Map::new();
            for (key, value) in map {
                path.push(key.clone());
                properties.insert(key.clone(), schema(value, path, notes));
                path.pop();
            }
            if !properties.is_empty() {
                out.insert("properties".into(), Value::Object(properties));
            }
            "object"
        }
        Value::Array(items) => {
            if let Some(first) = items.first() {
                out.insert(
                    "items".into(),
                    schema(first, &mut vec![String::new()], &Notes::default()),
                );
            }
            if !items.iter().any(|item| item.is_object() || item.is_array()) {
                out.insert("default".into(), value.clone());
            }
            "array"
        }
        Value::Null => return Value::Object(out),
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
    };
    out.insert("type".into(), json!(kind));
    if !value.is_object() && !value.is_array() {
        out.insert("default".into(), value.clone());
    }
    if path.len() == 1 && path[0].is_empty() {
        out.shift_remove("default");
    }
    if notes.off.iter().any(|(off, _)| off == path)
        && let Some(value) = out.shift_remove("default")
    {
        out.insert("examples".into(), json!([value]));
    }
    Value::Object(out)
}

/// Adds a value where the objects around it exist and it does not itself.
fn insert(root: &mut Value, path: &[String], value: Value) {
    let Some((name, parents)) = path.split_last() else {
        return;
    };
    let mut at = root;
    for parent in parents {
        let Some(next) = at.get_mut(parent) else { return };
        at = next;
    }
    if let Value::Object(map) = at {
        map.entry(name.clone()).or_insert(value);
    }
}

fn yaml_notes(text: &str) -> Notes {
    let mut notes = Notes::default();
    let mut above: Vec<&str> = Vec::new();
    let mut open: Vec<(usize, String)> = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim_start();
        let indent = line.len() - trimmed.len();
        let switched_off = trimmed.strip_prefix('#').and_then(yaml_key);
        if switched_off.is_none() && above_line(trimmed, &mut above) {
            continue;
        }
        let Some((name, rest)) = switched_off.or_else(|| yaml_key(trimmed)) else {
            above.clear();
            continue;
        };
        open.retain(|(outer, _)| *outer < indent);
        let mut path: Path = open.iter().map(|(_, name)| name.clone()).collect();
        path.push(name.clone());
        let (value, beside) = cut_comment(rest);
        note(&mut notes, &path, &mut above, beside);
        if trimmed.starts_with('#') {
            notes.off.push((path, value.trim().to_string()));
        } else {
            open.push((indent, name));
        }
    }
    notes
}

fn yaml_key(line: &str) -> Option<(String, &str)> {
    let (name, rest) = line.split_once(':')?;
    let is_end = rest.is_empty() || rest.starts_with(' ');
    let name = name.trim_matches(['"', '\'']);
    (is_end && is_name(name)).then(|| (name.to_string(), rest))
}

fn is_name(name: &str) -> bool {
    let inner = |c: char| c.is_alphanumeric() || matches!(c, '_' | '-' | '.' | '/' | '$');
    name.starts_with(|c: char| c.is_alphanumeric() || c == '_') && name.chars().all(inner)
}

/// Collects a comment line. An empty line ends the comment, because what stands apart belongs to no option.
fn above_line<'t>(trimmed: &'t str, above: &mut Vec<&'t str>) -> bool {
    if trimmed.trim_end().is_empty() {
        above.clear();
        return true;
    }
    let Some(text) = trimmed.strip_prefix('#') else {
        return false;
    };
    let text = text.trim_start_matches('#');
    if !text.is_empty() && text.chars().all(|c| matches!(c, '-' | '=' | '~' | '*' | ' ')) {
        return true;
    }
    above.push(text.strip_prefix(' ').unwrap_or(text).trim_end());
    true
}

fn note(notes: &mut Notes, path: &[String], above: &mut Vec<&str>, beside: &str) {
    let mut text = above.join("\n").trim().to_string();
    above.clear();
    if !beside.is_empty() {
        text = if text.is_empty() {
            beside.to_string()
        } else {
            format!("{text}\n\n{beside}")
        };
    }
    if !text.is_empty() {
        notes.comments.insert(path.to_vec(), text);
    }
}

/// Splits `8080 # The port` into the value and the comment.
fn cut_comment(rest: &str) -> (&str, &str) {
    let mut quote = None;
    let mut before = ' ';
    for (i, c) in rest.char_indices() {
        match quote {
            Some(open) if c == open => quote = None,
            Some(_) => {}
            None if matches!(c, '"' | '\'') => quote = Some(c),
            None if c == '#' && before.is_whitespace() => return (&rest[..i], rest[i + 1..].trim()),
            None => {}
        }
        before = c;
    }
    (rest, "")
}

fn toml_notes(text: &str) -> (Value, Notes) {
    let mut notes = Notes::default();
    let mut root = json!({});
    let mut above: Vec<&str> = Vec::new();
    let mut table: Option<Path> = Some(Vec::new());
    let mut lines = text.lines();
    while let Some(line) = lines.next() {
        let trimmed = line.trim();
        let switched_off = trimmed.strip_prefix('#').and_then(toml_key);
        if switched_off.is_none() && above_line(trimmed, &mut above) {
            continue;
        }
        if trimmed.starts_with("[[") {
            above.clear();
            table = None;
            continue;
        }
        if let Some(name) = trimmed.strip_prefix('[') {
            let name = name.split(']').next().unwrap_or_default();
            let path = dotted(name);
            open_table(&mut root, &path);
            note(&mut notes, &path, &mut above, "");
            table = Some(path);
            continue;
        }
        let (Some((names, rest)), Some(table)) = (switched_off.or_else(|| toml_key(trimmed)), &table) else {
            above.clear();
            continue;
        };
        let mut path = table.clone();
        path.extend(names);
        let (value, beside) = cut_comment(rest);
        note(&mut notes, &path, &mut above, beside);
        let mut value = value.trim().to_string();
        while value.starts_with('[') && value.matches('[').count() > value.matches(']').count() {
            let Some(next) = lines.next() else { break };
            value.push_str(cut_comment(next).0.trim());
        }
        if trimmed.starts_with('#') {
            notes.off.push((path.clone(), String::new()));
        }
        let value = literal::parse(&value).unwrap_or_else(|| json!(value.trim_matches(['"', '\''])));
        if let Some((_, parents)) = path.split_last() {
            open_table(&mut root, parents);
        }
        insert(&mut root, &path, value);
    }
    (root, notes)
}

fn toml_key(line: &str) -> Option<(Path, &str)> {
    let (name, rest) = line.split_once('=')?;
    let path = dotted(name);
    path.iter().all(|name| is_name(name)).then_some((path, rest))
}

fn dotted(name: &str) -> Path {
    let parts = name.split('.').map(|part| part.trim().trim_matches(['"', '\'']));
    parts.map(str::to_string).collect()
}

fn open_table(root: &mut Value, path: &[String]) {
    for end in 1..=path.len() {
        insert(root, &path[..end], json!({}));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn yaml_with_comments() {
        let text = "# Lantern\n\n# Port to listen on.\n# Below 1024 needs root.\nport: 8080\n\n#------\n# Lamps\n#------\nlamps:\n  level: 40 # In percent.\n  #fade: 300\n  names: [a, b]\n  # A note: with a colon\n  scene:\n  rules:\n    - when: \"#x\"\n      # not an option\n      then: 1\nurl: \"http://a#b\"\n#off: true\n";
        let root = document::parse(text).unwrap();
        let schema = yaml(text, &root);
        let get = |path: &str| {
            schema
                .pointer(&format!("/properties/{path}"))
                .cloned()
                .unwrap_or_default()
        };
        assert_eq!(
            get("port"),
            json!({"description": "Port to listen on.\nBelow 1024 needs root.", "type": "number", "default": 8080})
        );
        assert_eq!(get("lamps/description"), "Lamps");
        assert_eq!(get("lamps/properties/level/description"), "In percent.");
        assert_eq!(get("lamps/properties/fade/examples"), json!([300]));
        assert_eq!(get("lamps/properties/names/default"), json!(["a", "b"]));
        assert_eq!(
            get("lamps/properties/scene"),
            json!({"description": "A note: with a colon"})
        );
        assert_eq!(get("lamps/properties/rules/items/type"), "object");
        assert!(get("lamps/properties/rules/default").is_null());
        assert_eq!(get("url/default"), "http://a#b");
        assert_eq!(get("off/examples"), json!([true]));
    }

    #[test]
    fn toml_with_comments() {
        let schema = toml(
            "# Name.\nname = \"x\" # Shown.\n\n# The server.\n[server]\n# Ports.\nports = [\n  1, # one\n  2,\n]\n#tls.cert = 'a'\nsince = 2026-01-31\n[[rule]]\nx = 1\n[server.log]\nlevel = 'info'\n",
        );
        let get = |path: &str| {
            schema
                .pointer(&format!("/properties/{path}"))
                .cloned()
                .unwrap_or_default()
        };
        assert_eq!(
            get("name"),
            json!({"description": "Name.\n\nShown.", "type": "string", "default": "x"})
        );
        assert_eq!(get("server/description"), "The server.");
        assert_eq!(get("server/properties/ports/default"), json!([1, 2]));
        assert_eq!(get("server/properties/tls/properties/cert/examples"), json!(["a"]));
        assert_eq!(get("server/properties/since/default"), "2026-01-31");
        assert_eq!(get("server/properties/log/properties/level/default"), "info");
        assert!(get("rule").is_null() && get("x").is_null());
    }

    #[test]
    fn odd_input_ends() {
        for text in [
            "",
            "[",
            "a = [",
            "=",
            "#",
            "#=",
            "[[",
            "a: :",
            ":",
            "[a\nb=1",
            "é: 1\n#é: 2",
        ] {
            toml(text);
            yaml(text, &json!({}));
        }
    }
}
