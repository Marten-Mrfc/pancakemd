//! Jupyter notebooks (`.ipynb`) as Markdown: text cells as they are, code with its results in an `:::output` below it.

use std::fmt::Write;
use std::sync::LazyLock;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use fancy_regex::{Captures, Regex};
use serde_json::Value;

use crate::slug::slugify;

/// Saves a picture and returns its address, or nothing when there is no place for it.
pub type Save<'s> = &'s dyn Fn(&[u8], &str) -> Option<String>;

/// Tags of Jupyter Book, and the older ones of nbconvert.
const HIDDEN: [&str; 2] = ["remove-cell", "remove_cell"];
const NO_INPUT: [&str; 4] = ["remove-input", "remove_input", "hide-input", "hide_input"];
const NO_OUTPUT: [&str; 4] = ["remove-output", "remove_output", "hide-output", "hide_output"];

/// Longer results scroll, and past this many lines the middle is left out.
const MOST_LINES: usize = 400;

pub fn is_notebook(path: &str) -> bool {
    path.ends_with(".ipynb")
}

/// The Markdown for a notebook of format 3 or 4. A file that is not a notebook says so on its page.
pub fn to_markdown(json: &str, save: Save) -> String {
    let Ok(book) = serde_json::from_str::<Value>(json) else {
        return ":::warning\nThis notebook is not valid JSON, so it cannot be shown.\n:::\n".into();
    };
    let lang = book["metadata"]["language_info"]["name"]
        .as_str()
        .or_else(|| book["metadata"]["kernelspec"]["language"].as_str())
        .unwrap_or("python")
        .to_lowercase();
    let old = &book["worksheets"][0]["cells"];
    let cells = book["cells"].as_array().or_else(|| old.as_array());
    let mut out = String::with_capacity(json.len() / 4);
    for (index, cell) in cells.into_iter().flatten().enumerate() {
        let tags: Vec<&str> = cell["metadata"]["tags"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(Value::as_str)
            .collect();
        let has = |names: &[&str]| tags.iter().any(|tag| names.contains(tag));
        if has(&HIDDEN) {
            continue;
        }
        let source = joined(&cell["source"])
            .or_else(|| joined(&cell["input"]))
            .unwrap_or_default();
        match cell["cell_type"].as_str() {
            Some("markdown") => {
                out.push_str(&with_usual_anchors(&with_attachments(
                    source,
                    &cell["attachments"],
                    save,
                )));
                out.push_str("\n\n");
            }
            Some("heading") => {
                let level = cell["level"].as_u64().unwrap_or(1).clamp(1, 6);
                let _ = write!(out, "{} {source}\n\n", "#".repeat(usize::try_from(level).unwrap_or(1)));
            }
            Some("raw") if index == 0 && source.starts_with("---") => {
                let _ = write!(out, "{}\n\n", source.trim_end());
            }
            Some("code") => {
                let is_hidden = cell["metadata"]["jupyter"]["source_hidden"] == Value::Bool(true);
                if !has(&NO_INPUT) && !is_hidden && !source.trim().is_empty() {
                    fence(&source, magic_lang(&source).unwrap_or(&lang), &mut out);
                }
                if !has(&NO_OUTPUT) {
                    outputs(cell["outputs"].as_array().map_or(&[], Vec::as_slice), save, &mut out);
                }
            }
            _ => {}
        }
    }
    out
}

/// A cell that starts with `%%bash` is not in the language of the notebook.
fn magic_lang(source: &str) -> Option<&'static str> {
    let name = source.lines().next()?.trim().strip_prefix("%%")?;
    match name.split_whitespace().next()? {
        "bash" | "sh" | "script" => Some("bash"),
        "html" | "HTML" => Some("html"),
        "javascript" | "js" => Some("js"),
        "sql" => Some("sql"),
        "R" => Some("r"),
        "writefile" => Some("text"),
        _ => None,
    }
}

/// Text in a notebook is a string, or a list of lines.
fn joined(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Array(lines) => Some(lines.iter().filter_map(Value::as_str).collect()),
        _ => None,
    }
}

fn fence(code: &str, info: &str, out: &mut String) {
    let longest = code
        .lines()
        .map(|line| line.trim_start().bytes().take_while(|b| *b == b'`').count())
        .max();
    let marks = "`".repeat(longest.unwrap_or(0).max(2) + 1);
    let _ = write!(out, "{marks}{info}\n{}\n{marks}\n\n", code.trim_end());
}

fn with_attachments(mut text: String, attachments: &Value, save: Save) -> String {
    for (name, kinds) in attachments.as_object().into_iter().flatten() {
        let picture = kinds.as_object().and_then(|kinds| kinds.iter().next());
        if let Some((kind, data)) = picture
            && let Some(address) = picture_address(kind, data, save)
        {
            text = text.replace(&format!("attachment:{name}"), &address);
        }
    }
    text
}

/// Jupyter makes `#Big-O-Notation` of a heading, where others write it small.
fn with_usual_anchors(text: &str) -> String {
    static LINK: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\]\(((?:[^)#\s:]*\.ipynb)?)#([^)\s]+)\)").expect("a valid pattern"));
    LINK.replace_all(text, |found: &Captures<str>| {
        format!("]({}#{})", &found[1], slugify(&crate::links::decode(&found[2])))
    })
    .into_owned()
}

fn outputs(list: &[Value], save: Save, out: &mut String) {
    let mut inner = String::new();
    let mut printed = String::new();
    for output in list {
        if output["output_type"] == "stream" {
            printed.push_str(&joined(&output["text"]).unwrap_or_default());
            continue;
        }
        text_result(&std::mem::take(&mut printed), &mut inner);
        if matches!(output["output_type"].as_str(), Some("error" | "pyerr")) {
            let trace = joined(&output["traceback"].as_array().map_or(Value::Null, |lines| {
                let lines: Vec<&str> = lines.iter().filter_map(Value::as_str).collect();
                Value::String(lines.join("\n"))
            }));
            text_result(&trace.unwrap_or_default(), &mut inner);
            continue;
        }
        let data = if output["data"].is_object() {
            &output["data"]
        } else {
            output
        };
        result(data, save, &mut inner);
    }
    text_result(&printed, &mut inner);
    if !inner.is_empty() {
        let _ = write!(out, ":::output\n{inner}:::\n\n");
    }
}

/// The best form of a result that a page can show. Widgets and scripts need the notebook itself.
fn result(data: &Value, save: Save, out: &mut String) {
    let html = data.get("text/html").or_else(|| data.get("html")).and_then(joined);
    if let Some(html) = html.filter(|html| !html.contains("<script") && !html.contains("<iframe")) {
        let _ = write!(out, "{}\n\n", plain_html(&html));
        return;
    }
    for (kind, old) in [
        ("image/svg+xml", "svg"),
        ("image/png", "png"),
        ("image/jpeg", "jpeg"),
        ("image/gif", "gif"),
    ] {
        let Some(picture) = data.get(kind).or_else(|| data.get(old)) else {
            continue;
        };
        if let Some(address) = picture_address(kind, picture, save) {
            let said = data.get("text/plain").and_then(joined).unwrap_or_default();
            let _ = write!(out, "![{}]({address})\n\n", alt(&said));
            return;
        }
    }
    if let Some(text) = data.get("text/markdown").and_then(joined) {
        let _ = write!(out, "{}\n\n", text.trim_end());
        return;
    }
    if let Some(text) = data.get("text/latex").or_else(|| data.get("latex")).and_then(joined) {
        let formula = text.trim().trim_matches('$').replace("\\displaystyle", "");
        let _ = write!(out, "$$\n{}\n$$\n\n", formula.trim());
        return;
    }
    let text = data.get("text/plain").or_else(|| data.get("text")).and_then(joined);
    text_result(&text.unwrap_or_default(), out);
}

/// What a drawing library says about a figure, such as `<Figure size 640x480 with 1 Axes>`, helps no reader.
fn alt(said: &str) -> String {
    if said.contains('<') || said.lines().count() != 1 {
        return "Result of the code above".into();
    }
    said.replace(['[', ']', '\\'], " ")
}

fn picture_address(kind: &str, data: &Value, save: Save) -> Option<String> {
    let text = joined(data)?;
    let extension = match kind {
        "image/svg+xml" => return save(text.as_bytes(), "svg"),
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        _ => return None,
    };
    let packed: String = text.split_whitespace().collect();
    save(&STANDARD.decode(packed).ok()?, extension)
}

fn text_result(text: &str, out: &mut String) {
    static CODES: LazyLock<Regex> = LazyLock::new(|| Regex::new("\u{1b}\\[[0-9;?]*[A-Za-z]").expect("a valid pattern"));
    let text = CODES.replace_all(text, "");
    let mut lines: Vec<&str> = text
        .trim_end()
        .split('\n')
        .map(|line| line.trim_end_matches('\r').rsplit('\r').next().unwrap_or(line))
        .collect();
    if lines.iter().all(|line| line.trim().is_empty()) {
        return;
    }
    if lines.len() > MOST_LINES {
        let half = MOST_LINES / 2;
        lines.splice(half..lines.len() - half, ["…"]);
    }
    fence(&lines.join("\n"), "text", out);
}

/// One line without styles, whose text is not read as Markdown.
fn plain_html(html: &str) -> String {
    static STYLE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?s)<style\b.*?</style>|<!--.*?-->").expect("a valid pattern"));
    static DRESS: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r#"\s(?:border|style|class|halign|valign)="[^"]*""#).expect("a valid pattern"));
    let html = STYLE.replace_all(html, "");
    let html = DRESS.replace_all(&html, "").replace("<th></th>", "<td></td>");
    let mut out = String::with_capacity(html.len());
    let mut in_tag = false;
    let mut after_space = true;
    for c in html.chars() {
        let is_space = c.is_whitespace();
        if is_space && after_space {
            continue;
        }
        after_space = is_space || c == '>';
        match c {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                out.push(c);
                continue;
            }
            _ => {}
        }
        match c {
            _ if is_space => out.push(' '),
            '*' | '_' | '`' | '[' | ']' | ':' | '$' | '~' | '=' | '{' | '}' | '|' | '\\' | '^' | '-' | '"' | '\''
                if !in_tag =>
            {
                let _ = write!(out, "&#{};", u32::from(c));
            }
            _ => out.push(c),
        }
    }
    out.trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn page(cells: Value) -> String {
        let book = json!({ "nbformat": 4, "metadata": { "language_info": { "name": "python" } }, "cells": cells });
        to_markdown(&book.to_string(), &|bytes, kind| {
            Some(format!("/{}.{kind}", bytes.len()))
        })
    }

    #[test]
    fn text_code_and_results() {
        let cells = json!([
            { "cell_type": "markdown", "source": ["# Lamps\n", "\n", "[Text](a.ipynb#Big-Oil)"] },
            { "cell_type": "code", "source": "print(1)", "outputs": [
                { "output_type": "stream", "text": ["1\n"] },
                { "output_type": "stream", "text": "2\r3\n" },
                { "output_type": "execute_result", "data": { "text/plain": "<Figure>", "image/png": "aGk=\n" } },
            ] },
            { "cell_type": "code", "source": "%%bash\nls", "outputs": [] },
            { "cell_type": "code", "source": "secret", "metadata": { "tags": ["remove-cell"] }, "outputs": [] },
        ]);
        assert_eq!(
            page(cells),
            "# Lamps\n\n[Text](a.ipynb#big-oil)\n\n```python\nprint(1)\n```\n\n:::output\n```text\n1\n3\n```\n\n\
             ![Result of the code above](/2.png)\n\n:::\n\n```bash\n%%bash\nls\n```\n\n"
        );
    }

    #[test]
    fn tables_errors_and_formulas() {
        let output = |data: Value| page(json!([{ "cell_type": "code", "source": "", "outputs": [data] }]));
        let table = "<style scoped>\n .a {}\n</style>\n<table border=\"1\" class=\"dataframe\">\n  <tr>\n    <td>a_b *c*</td>\n  </tr>\n</table>";
        assert_eq!(
            output(json!({ "output_type": "execute_result", "data": { "text/html": table, "text/plain": "x" } })),
            ":::output\n<table><tr><td>a&#95;b &#42;c&#42;</td></tr></table>\n\n:::\n\n"
        );
        assert_eq!(
            output(
                json!({ "output_type": "execute_result", "data": { "text/html": "<script>x</script>", "text/plain": "x" } })
            ),
            ":::output\n```text\nx\n```\n\n:::\n\n"
        );
        assert_eq!(
            output(json!({ "output_type": "error", "traceback": ["\u{1b}[0;31mName\u{1b}[0m", "Error"] })),
            ":::output\n```text\nName\nError\n```\n\n:::\n\n"
        );
        assert_eq!(
            output(json!({ "output_type": "display_data", "data": { "text/latex": "$\\displaystyle x^2$" } })),
            ":::output\n$$\nx^2\n$$\n\n:::\n\n"
        );
    }

    #[test]
    fn old_and_broken_notebooks() {
        let old = r##"{"nbformat":3,"worksheets":[{"cells":[
            {"cell_type":"heading","level":2,"source":"Hi"},
            {"cell_type":"code","input":["1"],"outputs":[{"output_type":"pyout","text":["1"]}]}]}]}"##;
        assert_eq!(
            to_markdown(old, &|_, _| None),
            "## Hi\n\n```python\n1\n```\n\n:::output\n```text\n1\n```\n\n:::\n\n"
        );
        assert!(to_markdown("{", &|_, _| None).starts_with(":::warning"));
    }
}
