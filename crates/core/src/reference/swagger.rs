//! Rewrites a Swagger 2 file in memory to the shape of OpenAPI 3. Shared objects stay where they are, because every
//! `$ref` is followed as written.

use serde_json::{Map, Value, json};

const FORM: &str = "application/x-www-form-urlencoded";
const PARTS: &str = "multipart/form-data";
/// What a parameter says about itself. Everything else describes its values.
const OWN: [&str; 6] = ["name", "in", "description", "required", "collectionFormat", "x-example"];

pub fn upgrade(root: &mut Value) {
    nullable(root);
    let consumes = kinds(root.get("consumes"), &["application/json"]);
    let produces = kinds(root.get("produces"), &["application/json"]);
    let shared = root.get("parameters").cloned().unwrap_or_default();
    let servers = servers(root);
    let schemes = root.get("securityDefinitions").cloned().unwrap_or_default();
    let Some(map) = root.as_object_mut() else {
        return;
    };
    if !servers.is_empty() {
        map.insert("servers".into(), servers.into());
    }
    map.insert("components".into(), json!({ "securitySchemes": sign_in(schemes) }));
    for parameter in map.get_mut("parameters").into_iter().flat_map(values) {
        parameter_schema(parameter);
    }
    for response in map.get_mut("responses").into_iter().flat_map(values) {
        response_content(response, &produces);
    }
    for path in map.get_mut("paths").into_iter().flat_map(values) {
        let Some(path) = path.as_object_mut() else {
            continue;
        };
        let bodies = take_bodies(path, &shared);
        for operation in path.values_mut().filter_map(Value::as_object_mut) {
            let mut own = take_bodies(operation, &shared);
            if own.is_empty() {
                own.clone_from(&bodies);
            }
            let consumes = kinds(operation.get("consumes"), &consumes);
            if let Some(body) = request_body(own, &consumes) {
                operation.insert("requestBody".into(), body);
            }
            let produces = kinds(operation.get("produces"), &produces);
            for response in operation.get_mut("responses").into_iter().flat_map(values) {
                response_content(response, &produces);
            }
        }
    }
}

fn values(value: &mut Value) -> impl Iterator<Item = &mut Value> {
    value.as_object_mut().into_iter().flat_map(|map| map.values_mut())
}

fn kinds<S: AsRef<str>>(own: Option<&Value>, otherwise: &[S]) -> Vec<String> {
    let own = own.and_then(Value::as_array).into_iter().flatten();
    let own: Vec<String> = own.filter_map(|kind| Some(kind.as_str()?.to_string())).collect();
    if own.is_empty() {
        return otherwise.iter().map(|kind| kind.as_ref().to_string()).collect();
    }
    own
}

fn servers(root: &Value) -> Vec<Value> {
    let base = root.get("basePath").and_then(Value::as_str).unwrap_or_default();
    let Some(host) = root.get("host").and_then(Value::as_str) else {
        return if base.is_empty() {
            Vec::new()
        } else {
            vec![json!({ "url": base })]
        };
    };
    let mut schemes = kinds(root.get("schemes"), &["https"]);
    schemes.sort_by_key(|scheme| scheme != "https");
    schemes
        .iter()
        .map(|scheme| json!({ "url": format!("{scheme}://{host}{base}") }))
        .collect()
}

fn sign_in(mut schemes: Value) -> Value {
    for scheme in values(&mut schemes) {
        if scheme.get("type").and_then(Value::as_str) == Some("basic") {
            scheme["type"] = "http".into();
            scheme["scheme"] = "basic".into();
        }
    }
    schemes
}

/// Takes the parameters that are sent as the body out of the list, and rewrites the others.
fn take_bodies(holder: &mut Map<String, Value>, shared: &Value) -> Vec<Value> {
    let Some(list) = holder.get_mut("parameters").and_then(Value::as_array_mut) else {
        return Vec::new();
    };
    let mut bodies = Vec::new();
    list.retain_mut(|parameter| {
        let name = parameter.get("$ref").and_then(Value::as_str);
        let known = name.and_then(|name| shared.pointer(name.strip_prefix("#/parameters")?));
        let place = known.unwrap_or(parameter).get("in").and_then(Value::as_str);
        if !matches!(place, Some("body" | "formData")) {
            parameter_schema(parameter);
            return true;
        }
        bodies.push(known.unwrap_or(parameter).clone());
        false
    });
    bodies
}

fn parameter_schema(parameter: &mut Value) {
    let Some(map) = parameter.as_object_mut() else {
        return;
    };
    if map.contains_key("$ref") || map.contains_key("schema") {
        return;
    }
    let schema = values_of(map);
    map.insert("schema".into(), schema);
    let is_split = map.get("collectionFormat").and_then(Value::as_str) == Some("multi");
    map.insert("explode".into(), is_split.into());
    if let Some(example) = map.remove("x-example") {
        map.insert("example".into(), example);
    }
}

fn values_of(map: &Map<String, Value>) -> Value {
    let about = map.iter().filter(|(key, _)| !OWN.contains(&key.as_str()));
    let mut schema: Value = about.map(|(key, value)| (key.clone(), value.clone())).collect();
    file(&mut schema);
    schema
}

fn file(schema: &mut Value) {
    if schema.get("type").and_then(Value::as_str) == Some("file") {
        schema["type"] = "string".into();
        schema["format"] = "binary".into();
    }
}

fn request_body(parameters: Vec<Value>, consumes: &[String]) -> Option<Value> {
    let is_body = |parameter: &&Value| parameter.get("in").and_then(Value::as_str) == Some("body");
    if let Some(body) = parameters.iter().find(is_body) {
        let mut out = json!({ "content": content(consumes, body.get("schema"), None) });
        for key in ["description", "required"] {
            if let Some(value) = body.get(key) {
                out[key] = value.clone();
            }
        }
        return Some(out);
    }
    let mut properties = Map::new();
    let mut required = Vec::new();
    for parameter in parameters.iter().filter_map(Value::as_object) {
        let Some(name) = parameter.get("name").and_then(Value::as_str) else {
            continue;
        };
        let mut schema = values_of(parameter);
        if let Some(about) = parameter.get("description") {
            schema["description"] = about.clone();
        }
        properties.insert(name.into(), schema);
        if parameter.get("required") == Some(&Value::Bool(true)) {
            required.push(name);
        }
    }
    if properties.is_empty() {
        return None;
    }
    let has_file = properties.values().any(|schema| schema["format"] == "binary");
    let is_parts = has_file || !consumes.iter().any(|kind| kind == FORM) && consumes.iter().any(|kind| kind == PARTS);
    let kind = if is_parts { PARTS } else { FORM };
    let is_required = !required.is_empty();
    let schema = json!({ "type": "object", "properties": properties, "required": required });
    Some(json!({ "required": is_required, "content": { kind: { "schema": schema } } }))
}

fn response_content(response: &mut Value, produces: &[String]) {
    let Some(map) = response.as_object_mut() else {
        return;
    };
    for header in map.get_mut("headers").into_iter().flat_map(values) {
        parameter_schema(header);
    }
    let examples = map.remove("examples");
    if let Some(mut schema) = map.remove("schema") {
        file(&mut schema);
        map.insert("content".into(), content(produces, Some(&schema), examples.as_ref()));
        return;
    }
    if let Some(Value::Object(examples)) = examples {
        let content: Value = examples
            .into_iter()
            .map(|(kind, example)| (kind, json!({ "example": example })))
            .collect();
        map.insert("content".into(), content);
    }
}

fn content(kinds: &[String], schema: Option<&Value>, examples: Option<&Value>) -> Value {
    let media = kinds.iter().map(|kind| {
        let mut media = json!({ "schema": schema });
        if let Some(example) = examples.and_then(|examples| examples.get(kind)) {
            media["example"] = example.clone();
        }
        (kind.clone(), media)
    });
    media.collect()
}

fn nullable(value: &mut Value) {
    match value {
        Value::Object(map) => {
            if let Some(may_be_null) = map.remove("x-nullable") {
                map.insert("nullable".into(), may_be_null);
            }
            map.values_mut().for_each(nullable);
        }
        Value::Array(items) => items.iter_mut().for_each(nullable),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn upgraded(more: Value) -> Value {
        let mut root = json!({ "swagger": "2.0" });
        root.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        upgrade(&mut root);
        root
    }

    #[test]
    fn reads_servers_and_sign_in() {
        let root = upgraded(json!({
            "host": "a.test", "basePath": "/v1", "schemes": ["http", "https"],
            "securityDefinitions": { "login": { "type": "basic" }, "key": { "type": "apiKey", "in": "header" } },
        }));
        assert_eq!(
            root["servers"],
            json!([{ "url": "https://a.test/v1" }, { "url": "http://a.test/v1" }])
        );
        let schemes = &root["components"]["securitySchemes"];
        assert_eq!(schemes["login"], json!({ "type": "http", "scheme": "basic" }));
        assert_eq!(schemes["key"]["type"], "apiKey");
        assert_eq!(
            upgraded(json!({ "basePath": "/v1" }))["servers"],
            json!([{ "url": "/v1" }])
        );
        assert_eq!(upgraded(json!({})).get("servers"), None);
    }

    #[test]
    fn turns_parameters_into_schemas_and_bodies() {
        let root = upgraded(json!({
            "parameters": {
                "Lamp": { "in": "body", "name": "lamp", "required": true, "schema": { "$ref": "#/definitions/Lamp" } },
                "Page": { "in": "query", "name": "page", "type": "integer", "minimum": 1 },
            },
            "paths": { "/a": {
                "parameters": [{ "$ref": "#/parameters/Page" }],
                "post": { "consumes": ["application/xml"], "parameters": [
                    { "$ref": "#/parameters/Lamp" },
                    { "in": "query", "name": "tags", "type": "array", "items": { "type": "string" }, "collectionFormat": "multi" },
                ] },
                "put": { "parameters": [
                    { "in": "formData", "name": "photo", "type": "file", "required": true, "description": "A photo." },
                    { "in": "formData", "name": "title", "type": "string", "x-nullable": true },
                ] },
                "patch": { "parameters": [{ "in": "formData", "name": "title", "type": "string" }] },
            } },
        }));
        assert_eq!(
            root["parameters"]["Page"]["schema"],
            json!({ "type": "integer", "minimum": 1 })
        );
        let path = &root["paths"]["/a"];
        assert_eq!(path["parameters"], json!([{ "$ref": "#/parameters/Page" }]));
        let post = &path["post"];
        assert_eq!(
            post["requestBody"],
            json!({
                "required": true, "content": { "application/xml": { "schema": { "$ref": "#/definitions/Lamp" } } },
            })
        );
        assert_eq!(post["parameters"][0]["schema"]["type"], "array");
        assert_eq!(post["parameters"][0]["explode"], true);
        let form = &path["put"]["requestBody"]["content"][PARTS]["schema"];
        assert_eq!(form["required"], json!(["photo"]));
        assert_eq!(
            form["properties"]["photo"],
            json!({ "type": "string", "format": "binary", "description": "A photo." })
        );
        assert_eq!(form["properties"]["title"]["nullable"], true);
        assert!(path["patch"]["requestBody"]["content"][FORM].is_object());
    }

    #[test]
    fn gives_responses_their_content() {
        let root = upgraded(json!({
            "produces": ["application/json", "text/plain"],
            "responses": { "Gone": { "description": "Gone.", "schema": { "type": "string" } } },
            "paths": { "/a": { "get": { "responses": {
                "200": {
                    "schema": { "type": "object" },
                    "examples": { "application/json": { "type": "file" } },
                    "headers": { "Left": { "type": "integer", "description": "Calls left." } },
                },
                "204": { "description": "Done." },
                "404": { "$ref": "#/responses/Gone" },
            } } } },
        }));
        let responses = &root["paths"]["/a"]["get"]["responses"];
        let content = &responses["200"]["content"];
        assert_eq!(content["application/json"]["example"], json!({ "type": "file" }));
        assert_eq!(content["text/plain"], json!({ "schema": { "type": "object" } }));
        assert_eq!(
            responses["200"]["headers"]["Left"]["schema"],
            json!({ "type": "integer" })
        );
        assert_eq!(responses["204"], json!({ "description": "Done." }));
        assert_eq!(
            root["responses"]["Gone"]["content"]["text/plain"]["schema"]["type"],
            "string"
        );
    }

    #[test]
    fn survives_nonsense() {
        for value in [
            json!([]),
            json!("x"),
            json!({ "paths": [1], "parameters": 4, "schemes": "https" }),
        ] {
            let mut value = value;
            upgrade(&mut value);
        }
        upgraded(
            json!({ "securityDefinitions": { "a": 1 }, "paths": { "/a": { "get": { "parameters": [1, {}], "responses": 3 } } } }),
        );
    }
}
