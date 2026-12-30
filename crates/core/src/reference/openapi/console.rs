//! The form that sends a request from the reader's browser.

use serde_json::{Map, Value, json};

use super::{Api, Operation, is_json, sample, schema_of};

/// Methods that a browser refuses to send, or that readers have no use for.
const NOT_SENT: [&str; 3] = ["TRACE", "CONNECT", "HEAD"];
/// Methods that a browser sends without a body.
const WITHOUT_BODY: &str = "GET";
const FILE: &str = "<file>";

impl<'d> Api<'d> {
    /// Nothing when a browser cannot send the request.
    pub(super) fn console(&self, operation: &Operation<'d>, servers: &[String]) -> Option<Value> {
        let can_send = !operation.is_webhook && !NOT_SENT.contains(&operation.method.as_str());
        if !self.options.console || !can_send || servers.is_empty() {
            return None;
        }
        let parameters = self.parameter_list(operation);
        let mut fields: Vec<Value> = parameters.iter().filter_map(|p| self.console_field(p)).collect();
        let sample = self
            .body_sample(operation.data)
            .filter(|_| operation.method != WITHOUT_BODY);
        let body = match sample {
            None => Value::Null,
            Some((kind, value)) if is_json(kind) => {
                let kind = if kind == "*/*" { "application/json" } else { kind };
                json!({"type": kind, "json": true, "text": sample::pretty(&value)})
            }
            Some((kind, value)) if kind == "application/x-www-form-urlencoded" || kind.starts_with("multipart/") => {
                let place = if kind.starts_with("multipart/") { "part" } else { "form" };
                fields.extend(sample::flat(&value).into_iter().map(|(name, value)| {
                    let is_file = value == FILE;
                    json!({
                        "name": name,
                        "in": place,
                        "type": is_file.then_some("file"),
                        "value": (!is_file).then_some(value),
                    })
                }));
                Value::Null
            }
            Some((_, value)) if value == FILE => return None,
            Some((kind, value)) => json!({"type": kind, "text": sample::plain(&value)}),
        };
        Some(json!({
            "title": operation.title,
            "method": operation.method,
            "path": operation.path,
            "servers": servers,
            "auth": self.console_auth(operation),
            "fields": fields,
            "body": body,
        }))
    }

    fn console_field(&self, parameter: &Map<String, Value>) -> Option<Value> {
        let name = parameter.get("name").and_then(Value::as_str)?;
        let place = parameter.get("in").and_then(Value::as_str)?;
        if !["path", "query", "header"].contains(&place) {
            return None;
        }
        let schema = schema_of(parameter);
        let schema = self.document.follow(&schema).value;
        let is_a = |wanted: &str| match schema.get("type") {
            Some(Value::String(kind)) => kind == wanted,
            Some(Value::Array(kinds)) => kinds.iter().any(|kind| kind == wanted),
            _ => false,
        };
        let options: Vec<String> = match schema.get("enum").and_then(Value::as_array) {
            Some(values) => values.iter().filter(|v| !v.is_null()).map(sample::plain).collect(),
            None if is_a("boolean") => vec!["true".into(), "false".into()],
            None => Vec::new(),
        };
        let kind = ["array", "object"].into_iter().find(|kind| is_a(kind));
        let text = |value: &Value| match value {
            Value::Object(_) => value.to_string(),
            value => sample::plain(value),
        };
        let required = place == "path" || parameter.get("required") == Some(&Value::Bool(true));
        let example = self.first_example(parameter).map(text);
        let hint = example.clone().or_else(|| schema.get("default").map(text));
        Some(json!({
            "name": name,
            "in": place,
            "type": kind,
            "options": options,
            "required": required,
            "value": example.filter(|_| required),
            "hint": hint.filter(|hint| !hint.is_empty()),
            "joined": parameter.get("explode") == Some(&Value::Bool(false)),
            "deep": parameter.get("style").and_then(Value::as_str) == Some("deepObject"),
        }))
    }

    /// Every way to sign in once. A browser does not let a page set cookies for a request, so those are left out.
    fn console_auth(&self, operation: &Operation<'d>) -> Vec<Value> {
        let security = operation.data.get("security").or_else(|| self.root.get("security"));
        let ways = security.map(|security| self.schemes(security)).unwrap_or_default();
        let mut out: Vec<Value> = Vec::new();
        for scheme in ways.into_iter().flatten().filter(|scheme| scheme.place != "cookie") {
            let (prefix, hint) = scheme.sample.split_once(' ').unwrap_or(("", &scheme.sample));
            let hint = if prefix == "Basic" { "name:password" } else { hint };
            let field = json!({"name": scheme.name, "in": scheme.place, "prefix": prefix, "hint": hint});
            if !out.contains(&field) {
                out.push(field);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::super::{Site, pages};
    use super::*;
    use crate::content::Content;
    use crate::reference::ApiOptions;
    use crate::reference::document::Document;

    fn form(method: &str, operation: Value) -> Option<Value> {
        let spec = json!({
            "openapi": "3.1.0",
            "info": { "title": "T", "version": "1" },
            "servers": [{ "url": "https://a.dev" }, { "url": "/local" }],
            "components": { "securitySchemes": {
                "token": { "type": "http", "scheme": "bearer" },
                "login": { "type": "http", "scheme": "basic" },
                "session": { "type": "apiKey", "in": "cookie", "name": "sid" },
            } },
            "paths": { "/pets/{id}": { method: operation } },
        });
        let document = Document::load(
            &Content::new("."),
            "api.json",
            &spec.to_string(),
            &Default::default(),
            &mut Vec::new(),
        )
        .unwrap();
        let options = ApiOptions {
            console: true,
            ..Default::default()
        };
        let Site { pages, .. } = pages(&document, &options);
        let text = pages
            .iter()
            .find(|(_, text)| text.contains(":::operation"))
            .unwrap()
            .1
            .clone();
        let start = text.find(" request='")? + 10;
        let end = start + text[start..].find("'}\n").unwrap();
        Some(serde_json::from_str(&text[start..end]).unwrap())
    }

    #[test]
    fn has_everything_that_can_be_filled_in() {
        let it = form(
            "get",
            json!({
                "security": [{ "token": [] }, { "login": [], "session": [] }, { "token": [] }],
                "parameters": [
                    { "name": "id", "in": "path", "required": true, "schema": {}, "example": "it's" },
                    { "name": "sort", "in": "query", "schema": { "enum": ["up", "down"], "default": "up" } },
                    { "name": "tags", "in": "query", "explode": false, "schema": { "type": ["array", "null"] } },
                    { "name": "theme", "in": "cookie", "schema": {} },
                ],
            }),
        )
        .unwrap();
        assert_eq!(it["servers"], json!(["https://a.dev", "/local"]));
        let auth: Vec<_> = it["auth"].as_array().unwrap().iter().map(|a| &a["prefix"]).collect();
        assert_eq!(auth, ["Bearer", "Basic"]);
        let fields = it["fields"].as_array().unwrap();
        assert_eq!(fields.len(), 3);
        assert_eq!(fields[0]["value"], "it's");
        assert_eq!((&fields[1]["hint"], &fields[1]["value"]), (&json!("up"), &Value::Null));
        assert_eq!(
            (&fields[2]["type"], &fields[2]["joined"]),
            (&json!("array"), &json!(true))
        );
        assert_eq!(it["body"], Value::Null);
    }

    #[test]
    fn bodies() {
        let body =
            |kind: &str, schema: Value| form("post", json!({"requestBody": {"content": {kind: {"schema": schema}}}}));
        let object = json!({"type": "object", "properties": {"file": {"type": "string", "format": "binary"}, "n": {"type": "integer"}}});
        assert_eq!(body("application/json", object.clone()).unwrap()["body"]["json"], true);
        let parts = body("multipart/form-data", object).unwrap();
        assert_eq!(parts["fields"][0]["type"], "file");
        assert_eq!(parts["fields"][1]["in"], "part");
        assert_eq!(body("image/png", json!({"type": "string", "format": "binary"})), None);
    }

    #[test]
    fn methods_a_browser_refuses_have_no_form() {
        assert_eq!(form("trace", json!({})), None);
    }
}
