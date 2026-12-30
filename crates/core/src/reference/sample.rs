//! Writes one request in several languages.

use std::fmt::Write;

use serde_json::{Map, Value};

pub struct Request {
    pub method: String,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Body,
}

pub enum Body {
    None,
    Json(Value),
    Form(Vec<(String, String)>),
    /// The value of a file field is its name.
    Multipart(Vec<(String, String, bool)>),
    Raw(String),
}

const LONG_LINE: usize = 72;

pub fn curl(request: &Request) -> String {
    let mut parts = vec![format!("curl {}", shell(&request.url))];
    let plain_get = request.method == "GET";
    if !plain_get {
        parts[0] = format!("curl -X {} {}", request.method, shell(&request.url));
    }
    parts.extend(
        request
            .headers
            .iter()
            .map(|(name, value)| format!("-H {}", shell(&format!("{name}: {value}")))),
    );
    match &request.body {
        Body::None => {}
        Body::Json(value) => parts.push(format!("-d {}", shell(&pretty(value)))),
        Body::Form(fields) => {
            parts.extend(
                fields
                    .iter()
                    .map(|(name, value)| format!("--data-urlencode {}", shell(&format!("{name}={value}")))),
            );
        }
        Body::Multipart(fields) => parts.extend(fields.iter().map(|(name, value, is_file)| {
            let mark = if *is_file { "@" } else { "" };
            format!("-F {}", shell(&format!("{name}={mark}{value}")))
        })),
        Body::Raw(text) => parts.push(format!("--data-binary {}", shell(text))),
    }
    parts.join(" \\\n  ")
}

pub fn javascript(request: &Request) -> String {
    let mut before = String::new();
    let mut options = Vec::new();
    if request.method != "GET" {
        options.push(format!("method: {}", quote(&request.method)));
    }
    if !request.headers.is_empty() {
        let headers = request
            .headers
            .iter()
            .map(|(k, v)| (k.clone(), Value::String(v.clone())));
        options.push(format!(
            "headers: {}",
            literal(&Value::Object(headers.collect()), Language::JavaScript, 1, true)
        ));
    }
    let append = |lines: Vec<String>, kind: &str| format!("const body = new {kind}();\n{}\n\n", lines.join("\n"));
    match &request.body {
        Body::None => {}
        Body::Json(value) => options.push(format!(
            "body: JSON.stringify({})",
            literal(value, Language::JavaScript, 1, false)
        )),
        Body::Raw(text) => options.push(format!("body: {}", quote(text))),
        Body::Form(fields) => {
            let lines = fields
                .iter()
                .map(|(k, v)| format!("body.append({}, {});", quote(k), quote(v)));
            before = append(lines.collect(), "URLSearchParams");
            options.push("body".into());
        }
        Body::Multipart(fields) => {
            let lines = fields.iter().map(|(k, v, is_file)| {
                let value = if *is_file { "file".to_string() } else { quote(v) };
                format!("body.append({}, {value});", quote(k))
            });
            before = append(lines.collect(), "FormData");
            options.push("body".into());
        }
    }
    let options = if options.is_empty() {
        String::new()
    } else {
        format!(", {{\n  {},\n}}", options.join(",\n  "))
    };
    format!(
        "{before}const response = await fetch({}{options});\nconsole.log(response.status, await response.text());",
        quote(&request.url)
    )
}

pub fn python(request: &Request) -> String {
    let mut arguments = vec![quote(&request.url)];
    let text = |v: &String| Value::String(v.clone());
    if !request.headers.is_empty() {
        let headers = request.headers.iter().map(|(k, v)| (k.clone(), text(v)));
        arguments.push(format!(
            "headers={}",
            literal(&Value::Object(headers.collect()), Language::Python, 1, true)
        ));
    }
    let object = |fields: Vec<(String, Value)>| {
        literal(&Value::Object(fields.into_iter().collect()), Language::Python, 1, false)
    };
    match &request.body {
        Body::None => {}
        Body::Json(value) => arguments.push(format!("json={}", literal(value, Language::Python, 1, false))),
        Body::Raw(value) => arguments.push(format!("data={}", quote(value))),
        Body::Form(fields) => {
            arguments.push(format!(
                "data={}",
                object(fields.iter().map(|(k, v)| (k.clone(), text(v))).collect())
            ));
        }
        Body::Multipart(fields) => {
            let plain: Vec<_> = fields
                .iter()
                .filter(|f| !f.2)
                .map(|(k, v, _)| (k.clone(), text(v)))
                .collect();
            if !plain.is_empty() {
                arguments.push(format!("data={}", object(plain)));
            }
            let files = fields.iter().filter(|f| f.2);
            let files: Vec<String> = files
                .map(|(k, v, _)| format!("{}: open({}, \"rb\")", quote(k), quote(v)))
                .collect();
            if !files.is_empty() {
                arguments.push(format!("files={{{}}}", files.join(", ")));
            }
        }
    }
    let known = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].contains(&request.method.as_str());
    let function = if known {
        request.method.to_lowercase()
    } else {
        arguments.insert(0, quote(&request.method));
        "request".into()
    };
    let call = match arguments.as_slice() {
        [url] => url.clone(),
        _ => format!("\n    {},\n", arguments.join(",\n    ")),
    };
    format!("import requests\n\nresponse = requests.{function}({call})\nprint(response.status_code, response.text)")
}

pub fn go(request: &Request) -> String {
    let mut packages = vec!["fmt", "io", "net/http"];
    let mut before = String::new();
    let mut headers: Vec<(String, String)> = request
        .headers
        .iter()
        .map(|(name, value)| (quote(name), quote(value)))
        .collect();
    let body = match &request.body {
        Body::None => "nil",
        Body::Json(value) => {
            packages.push("strings");
            before = format!("\tbody := strings.NewReader({})\n", go_text(&pretty(value)));
            "body"
        }
        Body::Raw(text) => {
            packages.push("strings");
            before = format!("\tbody := strings.NewReader({})\n", go_text(text));
            "body"
        }
        Body::Form(fields) => {
            packages.extend(["net/url", "strings"]);
            before.push_str("\tform := url.Values{}\n");
            for (name, value) in fields {
                before.push_str(&format!("\tform.Add({}, {})\n", quote(name), quote(value)));
            }
            headers.push((quote("Content-Type"), quote("application/x-www-form-urlencoded")));
            "strings.NewReader(form.Encode())"
        }
        Body::Multipart(fields) => {
            packages.extend(["bytes", "mime/multipart"]);
            before.push_str("\tvar body bytes.Buffer\n\tform := multipart.NewWriter(&body)\n");
            let mut files = 0;
            for (name, value, is_file) in fields {
                if !is_file {
                    before.push_str(&format!("\tform.WriteField({}, {})\n", quote(name), quote(value)));
                    continue;
                }
                files += 1;
                let number = if files == 1 { String::new() } else { files.to_string() };
                before.push_str(&format!(
                    "\tfile{number}, err := os.Open({value})\n\tif err != nil {{\n\t\tpanic(err)\n\t}}\n\tpart{number}, _ := form.CreateFormFile({}, {value})\n\tio.Copy(part{number}, file{number})\n",
                    quote(name),
                    value = quote(value),
                ));
            }
            if files > 0 {
                packages.push("os");
            }
            before.push_str("\tform.Close()\n");
            headers.push((quote("Content-Type"), "form.FormDataContentType()".into()));
            "&body"
        }
    };
    packages.sort_unstable();
    let packages: Vec<String> = packages
        .into_iter()
        .map(|name| format!("\t{}\n", quote(name)))
        .collect();
    let headers: Vec<String> = headers
        .into_iter()
        .map(|(name, value)| format!("\treq.Header.Set({name}, {value})\n"))
        .collect();
    format!(
        "package main\n\nimport (\n{})\n\nfunc main() {{\n{before}\treq, err := http.NewRequest({}, {}, {body})\n\tif err != nil {{\n\t\tpanic(err)\n\t}}\n{}\tres, err := http.DefaultClient.Do(req)\n\tif err != nil {{\n\t\tpanic(err)\n\t}}\n\tdefer res.Body.Close()\n\ttext, _ := io.ReadAll(res.Body)\n\tfmt.Println(res.Status, string(text))\n}}",
        packages.concat(),
        quote(&request.method),
        quote(&request.url),
        headers.concat(),
    )
}

pub fn php(request: &Request) -> String {
    let mut options = vec!["CURLOPT_RETURNTRANSFER => true".to_string()];
    if request.method != "GET" {
        options.insert(0, format!("CURLOPT_CUSTOMREQUEST => {}", single(&request.method)));
    }
    if !request.headers.is_empty() {
        let headers = request
            .headers
            .iter()
            .map(|(name, value)| format!("        {},\n", single(&format!("{name}: {value}"))));
        options.push(format!("CURLOPT_HTTPHEADER => [\n{}    ]", headers.collect::<String>()));
    }
    let list = |fields: Vec<(&String, String)>| {
        let fields = fields
            .into_iter()
            .map(|(name, value)| format!("        {} => {value},\n", single(name)));
        format!("[\n{}    ]", fields.collect::<String>())
    };
    let body = match &request.body {
        Body::None => None,
        Body::Json(value) => Some(format!("json_encode({})", literal(value, Language::Php, 1, false))),
        Body::Raw(text) => Some(single(text)),
        Body::Form(fields) => Some(format!(
            "http_build_query({})",
            list(fields.iter().map(|(name, value)| (name, single(value))).collect())
        )),
        Body::Multipart(fields) => Some(list(
            fields
                .iter()
                .map(|(name, value, is_file)| {
                    let value = single(value);
                    (
                        name,
                        if *is_file {
                            format!("new CURLFile({value})")
                        } else {
                            value
                        },
                    )
                })
                .collect(),
        )),
    };
    options.extend(body.map(|body| format!("CURLOPT_POSTFIELDS => {body}")));
    format!(
        "<?php\n\n$curl = curl_init({});\ncurl_setopt_array($curl, [\n    {},\n]);\n$response = curl_exec($curl);\necho curl_getinfo($curl, CURLINFO_RESPONSE_CODE), \" \", $response;",
        single(&request.url),
        options.join(",\n    ")
    )
}

pub fn ruby(request: &Request) -> String {
    let known = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "TRACE"];
    let made = if known.contains(&request.method.as_str()) {
        let name = format!("{}{}", &request.method[..1], request.method[1..].to_lowercase());
        format!("Net::HTTP::{name}.new(uri)")
    } else {
        format!(
            "Net::HTTPGenericRequest.new({}, true, true, uri)",
            interpolated(&request.method)
        )
    };
    let mut lines = vec![
        format!("uri = URI({})", interpolated(&request.url)),
        format!("request = {made}"),
    ];
    for (name, value) in &request.headers {
        lines.push(format!("request[{}] = {}", interpolated(name), interpolated(value)));
    }
    let mut packages = "require \"net/http\"\n".to_string();
    match &request.body {
        Body::None => {}
        Body::Json(value) => {
            packages.push_str("require \"json\"\n");
            lines.push(format!(
                "request.body = JSON.generate({})",
                literal(value, Language::Ruby, 0, false)
            ));
        }
        Body::Raw(text) => lines.push(format!("request.body = {}", interpolated(text))),
        Body::Form(fields) => {
            let fields = fields
                .iter()
                .map(|(name, value)| format!("  [{}, {}],\n", interpolated(name), interpolated(value)));
            lines.push(format!("request.set_form_data([\n{}])", fields.collect::<String>()));
        }
        Body::Multipart(fields) => {
            let fields = fields.iter().map(|(name, value, is_file)| {
                let value = interpolated(value);
                let value = if *is_file { format!("File.open({value})") } else { value };
                format!("  [{}, {value}],\n", interpolated(name))
            });
            lines.push(format!(
                "request.set_form([\n{}], \"multipart/form-data\")",
                fields.collect::<String>()
            ));
        }
    }
    format!(
        "{packages}\n{}\n\nresponse = Net::HTTP.start(uri.hostname, uri.port, use_ssl: uri.scheme == \"https\") do |http|\n  http.request(request)\nend\nputs response.code, response.body",
        lines.join("\n")
    )
}

/// Nothing for a form with files, which Java has no short way to send.
pub fn java(request: &Request) -> Option<String> {
    let mut headers: Vec<(&str, &str)> = request
        .headers
        .iter()
        .map(|(name, value)| (name.as_str(), value.as_str()))
        .collect();
    let text = |text: &str| {
        let is_long = text.contains('\n');
        if !is_long {
            return quote(text);
        }
        let safe = text.replace('\\', "\\\\").replace("\"\"\"", "\\\"\"\"");
        format!("\"\"\"\n            {}\"\"\"", safe.replace('\n', "\n            "))
    };
    let body = match &request.body {
        Body::None => "HttpRequest.BodyPublishers.noBody()".to_string(),
        Body::Json(value) => format!("HttpRequest.BodyPublishers.ofString({})", text(&pretty(value))),
        Body::Raw(raw) => format!("HttpRequest.BodyPublishers.ofString({})", text(raw)),
        Body::Form(fields) => {
            headers.push(("Content-Type", "application/x-www-form-urlencoded"));
            let fields: Vec<String> = fields
                .iter()
                .map(|(name, value)| format!("{}={}", encode(name), encode(value)))
                .collect();
            format!("HttpRequest.BodyPublishers.ofString({})", quote(&fields.join("&")))
        }
        Body::Multipart(_) => return None,
    };
    let headers = headers
        .into_iter()
        .map(|(name, value)| format!("            .header({}, {})\n", quote(name), quote(value)));
    Some(format!(
        "import java.net.URI;\nimport java.net.http.*;\n\nclass Main {{\n    public static void main(String[] args) throws Exception {{\n        var request = HttpRequest.newBuilder(URI.create({}))\n{}            .method({}, {body})\n            .build();\n        var response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());\n        System.out.println(response.statusCode() + \" \" + response.body());\n    }}\n}}",
        quote(&request.url),
        headers.collect::<String>(),
        quote(&request.method),
    ))
}

pub fn encode(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-_.~,:@*".contains(&byte) {
            out.push(char::from(byte));
        } else {
            let _ = write!(out, "%{byte:02X}");
        }
    }
    out
}

#[derive(Clone, Copy, PartialEq)]
enum Language {
    JavaScript,
    Python,
    Php,
    Ruby,
}

/// A value as source code. The unit of indentation is two spaces in JavaScript and Ruby, and four in Python and PHP.
fn literal(value: &Value, language: Language, level: usize, always_break: bool) -> String {
    let has_wide_indent = matches!(language, Language::Python | Language::Php);
    let unit = if has_wide_indent { "    " } else { "  " };
    let wrap = |open: char, items: Vec<String>, close: char| {
        let short: usize = items.iter().map(|item| item.len() + 2).sum();
        if items.is_empty() {
            return format!("{open}{close}");
        }
        if !always_break && short < LONG_LINE - level * unit.len() && !items.iter().any(|item| item.contains('\n')) {
            let pad = if open == '{' && !has_wide_indent { " " } else { "" };
            return format!("{open}{pad}{}{pad}{close}", items.join(", "));
        }
        let margin = unit.repeat(level + 1);
        format!(
            "{open}\n{margin}{},\n{}{close}",
            items.join(&format!(",\n{margin}")),
            unit.repeat(level)
        )
    };
    match value {
        Value::Object(map) if map.is_empty() && language == Language::Php => "new stdClass()".into(),
        Value::Object(map) => {
            let has_bare_keys = matches!(language, Language::JavaScript | Language::Ruby);
            let items = map.iter().map(|(key, value)| {
                let value = literal(value, language, level + 1, false);
                match language {
                    Language::Php => format!("{} => {value}", single(key)),
                    _ if has_bare_keys && is_identifier(key) => format!("{key}: {value}"),
                    Language::Ruby => format!("{}: {value}", interpolated(key)),
                    _ => format!("{}: {value}", quote(key)),
                }
            });
            let (open, close) = if language == Language::Php {
                ('[', ']')
            } else {
                ('{', '}')
            };
            wrap(open, items.collect(), close)
        }
        Value::Array(items) => wrap(
            '[',
            items
                .iter()
                .map(|item| literal(item, language, level + 1, false))
                .collect(),
            ']',
        ),
        Value::Bool(value) if language == Language::Python => if *value { "True" } else { "False" }.into(),
        Value::Null if language == Language::Python => "None".into(),
        Value::Null if language == Language::Ruby => "nil".into(),
        Value::String(text) if language == Language::Php => single(text),
        Value::String(text) if language == Language::Ruby => interpolated(text),
        other => other.to_string(),
    }
}

fn is_identifier(key: &str) -> bool {
    key.starts_with(|c: char| c.is_ascii_alphabetic() || c == '_')
        && key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn quote(text: &str) -> String {
    Value::String(text.to_string()).to_string()
}

/// PHP fills in variables between double quotes.
fn single(text: &str) -> String {
    format!("'{}'", text.replace('\\', "\\\\").replace('\'', "\\'"))
}

/// Ruby runs what stands in `#{}`.
fn interpolated(text: &str) -> String {
    quote(text).replace('#', "\\#")
}

/// Text between backticks, which keeps its line breaks, unless it has a backtick itself.
fn go_text(text: &str) -> String {
    if text.contains('`') || !text.contains('\n') {
        return quote(text);
    }
    format!("`{text}`")
}

fn shell(text: &str) -> String {
    if !text.contains(['"', '$', '`', '\\', '!', '\n']) {
        return format!("\"{text}\"");
    }
    format!("'{}'", text.replace('\'', "'\\''"))
}

pub fn pretty(value: &Value) -> String {
    serde_json::to_string_pretty(value).unwrap_or_default()
}

/// The fields of an example object as text, for form bodies.
pub fn flat(value: &Value) -> Vec<(String, String)> {
    let empty = Map::new();
    let map = value.as_object().unwrap_or(&empty);
    map.iter().map(|(key, value)| (key.clone(), plain(value))).collect()
}

pub fn plain(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(items) => items.iter().map(plain).collect::<Vec<_>>().join(","),
        other => other.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn request(body: Body) -> Request {
        Request {
            method: "POST".into(),
            url: "https://x.dev/pets?a=1&b=2".into(),
            headers: vec![("Authorization".into(), "Bearer YOUR_TOKEN".into())],
            body,
        }
    }

    #[test]
    fn three_languages() {
        let it = request(Body::Json(json!({"name": "It's", "ok": true, "tag": null})));
        assert_eq!(
            curl(&it),
            "curl -X POST \"https://x.dev/pets?a=1&b=2\" \\\n  -H \"Authorization: Bearer YOUR_TOKEN\" \\\n  -d '{\n  \"name\": \"It'\\''s\",\n  \"ok\": true,\n  \"tag\": null\n}'"
        );
        assert!(javascript(&it).contains("body: JSON.stringify({ name: \"It's\", ok: true, tag: null }),"));
        assert!(python(&it).contains("    json={\"name\": \"It's\", \"ok\": True, \"tag\": None},"));
    }

    #[test]
    fn text_cannot_become_code() {
        let it = request(Body::Json(json!({"a#b": "#{exit} $x \\ 'q' `", "n": {}})));
        assert!(
            ruby(&it).contains(r##"{ "a\#b": "\#{exit} $x \\ 'q' `", n: {} }"##),
            "{}",
            ruby(&it)
        );
        assert!(
            php(&it).contains(r"['a#b' => '#{exit} $x \\ \'q\' `', 'n' => new stdClass()]"),
            "{}",
            php(&it)
        );
        assert!(go(&it).contains("strings.NewReader(\"{\\n"));
        assert!(
            java(&it).unwrap().contains(r#"#{exit} $x \\\\ 'q'"#),
            "{}",
            java(&it).unwrap()
        );
    }

    #[test]
    fn files_are_sent_as_files() {
        let it = request(Body::Multipart(vec![
            ("photo".into(), "photo.jpg".into(), true),
            ("alt".into(), "Cat".into(), false),
        ]));
        assert!(curl(&it).contains("-F \"photo=@photo.jpg\""));
        assert!(python(&it).contains("files={\"photo\": open(\"photo.jpg\", \"rb\")}"));
        assert!(javascript(&it).contains("body.append(\"photo\", file);"));
        assert!(php(&it).contains("'photo' => new CURLFile('photo.jpg'),"));
        assert!(ruby(&it).contains("[\"photo\", File.open(\"photo.jpg\")],"));
        assert!(go(&it).contains("form.CreateFormFile(\"photo\", \"photo.jpg\")"));
        assert_eq!(java(&it), None);
    }
}
