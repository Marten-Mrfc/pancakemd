//! HTML in the text of an API description. Such a file often comes from another team or program, so its HTML may format
//! text and nothing else.

use super::text::TAGS;
use crate::images::escape;
use crate::links::is_script;

const ATTRIBUTES: [&str; 14] = [
    "href", "src", "alt", "title", "width", "height", "align", "colspan", "rowspan", "start", "open", "lang", "dir",
    "scope",
];

/// Keeps the tags and attributes that only format. Another tag becomes text, and comments disappear.
pub fn formatting(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    while let Some(start) = rest.find('<') {
        out.push_str(&rest[..start]);
        rest = &rest[start..];
        if let Some(comment) = rest.strip_prefix("<!--") {
            rest = comment.split_once("-->").map_or("", |(_, after)| after);
            continue;
        }
        let Some(length) = tag(rest, &mut out) else {
            out.push_str("&lt;");
            rest = &rest[1..];
            continue;
        };
        rest = &rest[length..];
    }
    out.push_str(rest);
    out
}

/// Writes the tag at the start of the text again with what is allowed of it. Returns its length.
fn tag(text: &str, out: &mut String) -> Option<usize> {
    let slash = if text.starts_with("</") { "/" } else { "" };
    let inside = &text[1 + slash.len()..];
    let length = inside
        .find(|c: char| !c.is_ascii_alphanumeric())
        .unwrap_or(inside.len());
    let name = inside[..length].to_ascii_lowercase();
    if !TAGS.contains(&name.as_str()) {
        return None;
    }
    let mut kept = String::new();
    let mut rest = &inside[length..];
    loop {
        rest = rest.trim_start_matches(|c: char| c.is_ascii_whitespace() || c == '/');
        if let Some(after) = rest.strip_prefix('>') {
            out.push_str(&format!("<{slash}{name}{kept}>"));
            return Some(text.len() - after.len());
        }
        let end = rest.find(|c: char| c.is_ascii_whitespace() || "=/>".contains(c))?;
        let attribute = rest[..end].to_ascii_lowercase();
        rest = rest[end..].trim_start();
        let mut value = "";
        if let Some(after) = rest.strip_prefix('=') {
            (value, rest) = attribute_value(after.trim_start())?;
        }
        if slash.is_empty() && ATTRIBUTES.contains(&attribute.as_str()) && is_allowed(&attribute, value) {
            kept.push_str(&format!(" {attribute}=\"{}\"", escape(value).replace("&amp;", "&")));
        }
    }
}

fn attribute_value(text: &str) -> Option<(&str, &str)> {
    if let Some(quote) = text.chars().next().filter(|c| matches!(c, '"' | '\'')) {
        return text[1..].split_once(quote);
    }
    Some(text.split_at(text.find(|c: char| c.is_ascii_whitespace() || c == '>')?))
}

/// An address may not hide its scheme behind a character reference, such as `java&#115;cript:`.
fn is_allowed(attribute: &str, value: &str) -> bool {
    if !matches!(attribute, "href" | "src") {
        return true;
    }
    let start = value.split(['/', '?', '#']).next().unwrap_or_default();
    !is_script(value) && !start.contains('&') && !value.trim_start().starts_with("&#")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formatting_stays() {
        for html in [
            "a <b>bold</b> <br> word",
            "<a href=\"https://example.com/?a=1&amp;b=2\" title=\"x\">y</a>",
            "<img src=\"./lamp.png\" alt=\"A lamp\" width=\"20\">",
            "1 > 0 & more",
        ] {
            assert_eq!(formatting(html), html);
        }
        assert_eq!(formatting("<BR/><details open>"), "<br><details open=\"\">");
    }

    #[test]
    fn what_can_run_goes() {
        for (html, kept) in [
            ("<img src=x onerror=run()>", "<img src=\"x\">"),
            ("<img/src=x/onerror=run()>", "<img src=\"x/onerror=run()\">"),
            ("<b\nonclick = 'run()' title=a>", "<b title=\"a\">"),
            ("<a href=\" java\tscript:run()\">", "<a>"),
            ("<a href=\"java&#115;cript:run()\">", "<a>"),
            ("<a href=\"javascript&colon;run()\">", "<a>"),
            ("<p title='\"><script>'>", "<p title=\"&quot;&gt;&lt;script&gt;\">"),
            ("<script>run()</script>", "&lt;script>run()&lt;/script>"),
            ("<svg onload=run()>", "&lt;svg onload=run()>"),
            ("<img src=x onerror=run() ", "&lt;img src=x onerror=run() "),
            ("a <!-- <b> --> c", "a  c"),
            ("a <!-- b", "a "),
            ("<p style=\"position:fixed\" =x>", "<p>"),
        ] {
            assert_eq!(formatting(html), kept, "{html}");
        }
    }
}
