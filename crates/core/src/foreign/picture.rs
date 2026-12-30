//! `<picture>` with a version for dark pages, as READMEs on code hosts have it. The browser would choose by the setting
//! of the system, also when the reader picked the other theme on the site.

use crate::links;

/// Replaces the element that the text starts with. Returns how much of the text it was.
pub(super) fn picture(text: &str, out: &mut String) -> Option<usize> {
    let end = text.find("</picture>")? + "</picture>".len();
    let inner = &text[..end];
    let image = tag(inner, "<img")?;
    let source = |theme: &str| {
        let mut rest = inner;
        while let Some(at) = rest.find("<source") {
            let found = tag(&rest[at..], "<source")?;
            if value(found, "media").is_some_and(|media| media.contains(theme)) {
                return value(found, "srcset")?.split([' ', ',']).find(|part| !part.is_empty());
            }
            rest = &rest[at + found.len()..];
        }
        None
    };
    let src = value(image, "src").unwrap_or_default();
    let dark = source("dark");
    let light = source("light").unwrap_or(src);
    let is_own = |url: &str| !links::is_external(url) && !url.starts_with('/');
    let sources: Vec<&str> = inner
        .match_indices("srcset=\"")
        .map(|(at, name)| &inner[at + name.len()..])
        .collect();
    let Some(dark) = dark else {
        if !sources.iter().any(|url| is_own(url)) {
            return None;
        }
        out.push_str(image);
        return Some(end);
    };
    let version = |url: &str, class: &str| {
        let written = match src.is_empty() {
            true => image.replacen("<img", &format!("<img src=\"{url}\""), 1),
            false => image.replacen(src, url, 1),
        };
        match value(image, "class") {
            Some(own) => written.replacen(&format!("class=\"{own}"), &format!("class=\"{class} {own}"), 1),
            None => written.replacen("<img", &format!("<img class=\"{class}\""), 1),
        }
    };
    out.push_str(&version(light, "pc-only-light"));
    out.push_str(&version(dark, "pc-only-dark"));
    Some(end)
}

/// The first tag with this start, up to its closing bracket.
fn tag<'t>(text: &'t str, start: &str) -> Option<&'t str> {
    let rest = &text[text.find(start)?..];
    let mut quote = None;
    for (at, c) in rest.char_indices() {
        match quote {
            Some(open) if c == open => quote = None,
            Some(_) => {}
            None if c == '"' || c == '\'' => quote = Some(c),
            None if c == '>' => return Some(&rest[..=at]),
            None => {}
        }
    }
    None
}

fn value<'t>(tag: &'t str, name: &str) -> Option<&'t str> {
    let mut from = 0;
    while let Some(at) = tag[from..].find(name) {
        let start = from + at;
        from = start + name.len();
        let rest = tag[from..].trim_start().strip_prefix('=').map(str::trim_start);
        if let Some(rest) = rest.filter(|_| tag[..start].ends_with(char::is_whitespace)) {
            let quote = rest.chars().next().filter(|c| matches!(c, '"' | '\''))?;
            return rest[1..].split(quote).next();
        }
    }
    None
}
