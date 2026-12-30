use super::text::kebab;
use crate::slug::Slugger;

const ITEM: &str = "<li>";

/// Gives every field in a rendered `:::fields` list an id, such as `body-driver-port`, and returns the ids.
pub fn give(html: &mut String, prefix: &str, slugger: &mut Slugger) -> Vec<String> {
    let mut ids = Vec::new();
    let mut out = String::with_capacity(html.len() + html.len() / 4);
    let mut path: Vec<String> = Vec::new();
    let mut rest = html.as_str();
    while let Some(at) = rest.find("<li>").into_iter().chain(rest.find("</li>")).min() {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        if let Some(after) = rest.strip_prefix("</li>") {
            path.pop();
            out.push_str("</li>");
            rest = after;
            continue;
        }
        rest = &rest[ITEM.len()..];
        let name = field_name(rest).map(|name| kebab(main_name(name))).unwrap_or_default();
        path.push(name.clone());
        if name.is_empty() {
            out.push_str(ITEM);
            continue;
        }
        let parts: Vec<&str> = std::iter::once(prefix.trim_end_matches('-'))
            .chain(path.iter().map(String::as_str))
            .filter(|part| !part.is_empty())
            .collect();
        let id = slugger.slug(&parts.join("-"));
        out.push_str(&format!("<li id=\"{id}\">"));
        ids.push(id);
    }
    out.push_str(rest);
    *html = out;
    ids
}

fn field_name(item: &str) -> Option<&str> {
    let item = item.trim_start();
    let item = item.strip_prefix("<p>").unwrap_or(item);
    let (name, _) = item.strip_prefix("<code>")?.split_once("</code>")?;
    Some(name)
}

/// The long name of a command-line option, such as `--port` of `-p, --port`.
fn main_name(name: &str) -> &str {
    let name = name.find("--").map_or(name, |at| &name[at..]);
    name.split(", ").next().unwrap_or(name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nested_fields_carry_the_whole_path() {
        let mut html = "<ul>\n<li><code>port</code> number</li>\n<li>\n<p><code>tls</code> object</p>\n<ul>\n<li><code>certFile</code> string</li>\n<li>text</li>\n</ul>\n</li>\n<li><code>port</code></li></ul>".to_string();
        let ids = give(&mut html, "server", &mut Slugger::default());
        assert_eq!(
            ids,
            ["server-port", "server-tls", "server-tls-cert-file", "server-port-1"]
        );
        assert!(html.contains("<li id=\"server-tls-cert-file\"><code>certFile</code>"));
        assert!(html.contains("<li>text</li>"));
    }
}
