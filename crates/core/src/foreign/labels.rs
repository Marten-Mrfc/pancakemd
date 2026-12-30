//! Names that a page gives to its headings, pictures and tables, for links from anywhere in the project: `(name)=` in
//! MyST, and `{#sec-name}` or `#| label: fig-name` in Quarto.

use std::collections::HashMap;

use super::callout::balanced;
use super::names::Names;
use crate::code::files;
use crate::content::Content;
use crate::frontmatter;
use crate::route;

#[derive(Debug, Clone, PartialEq)]
pub struct Label {
    pub file: String,
    /// The heading that has the name, if it is one.
    pub title: Option<String>,
    /// Whether the name is above the first heading, so that a link can go to the page.
    pub is_page: bool,
}

/// The names of all pages. The first page with a name keeps it.
pub fn collect(files: impl Iterator<Item = String>, content: &Content) -> HashMap<String, Label> {
    let mut files: Vec<String> = files.filter(|file| route::is_markdown(file)).collect();
    files.sort_unstable();
    let mut found = HashMap::new();
    for file in files {
        let text = files::read(content, &file).unwrap_or_default();
        for (name, title, is_page) in labels_in(frontmatter::body(&text)) {
            found.entry(name).or_insert_with(|| Label {
                file: file.clone(),
                title,
                is_page,
            });
        }
    }
    found
}

fn labels_in(body: &str) -> Vec<(String, Option<String>, bool)> {
    if ![")=", "{#", "label:", ":name:", ":label:"]
        .iter()
        .any(|mark| body.contains(mark))
    {
        return Vec::new();
    }
    let mut found: Vec<(String, Option<String>, bool)> = Vec::new();
    let mut open = Vec::new();
    let mut is_above = true;
    for line in body.lines() {
        let line = line.trim();
        if let Some(name) = target(line) {
            open.push(found.len());
            found.push((name.to_string(), None, is_above));
            continue;
        }
        if let Some(name) = option(line) {
            found.push((name.to_string(), None, false));
            continue;
        }
        let heading = line.starts_with('#').then(|| line.trim_start_matches('#').trim());
        let id = line.find("{#").and_then(|at| {
            let name = line[at + 2..].split([' ', '}']).next()?;
            Some((at, name)).filter(|(_, name)| !name.is_empty())
        });
        if let Some((at, name)) = id {
            let title = heading.map(|_| line[..at].trim_start_matches('#').trim().to_string());
            found.push((name.to_string(), title, false));
        }
        if let Some(heading) = heading {
            let title = heading.split(" {").next().unwrap_or(heading).to_string();
            open.drain(..).for_each(|i| found[i].1 = Some(title.clone()));
            is_above = false;
        } else if !line.is_empty() {
            open.clear();
        }
    }
    found
}

/// `(name)=` on a line of its own.
pub(super) fn target(line: &str) -> Option<&str> {
    let name = line.trim().strip_prefix('(')?.strip_suffix(")=")?;
    (!name.is_empty() && !name.contains(['(', ')'])).then_some(name)
}

/// `:name: x` and `:label: x` of MyST, and `#| label: x` of Quarto.
fn option(line: &str) -> Option<&str> {
    let name = [":name:", ":label:", "#| label:", "//| label:", "%%| label:"]
        .iter()
        .find_map(|mark| line.strip_prefix(mark))?
        .trim()
        .trim_matches('"');
    (!name.is_empty() && !name.contains(' ')).then_some(name)
}

/// What a page calls itself, ready to stand between brackets.
pub(super) fn title_of(file: &str, content: &Content) -> String {
    let text = files::read(content, file).unwrap_or_default();
    let body = frontmatter::body(&text);
    let head = &text[..text.len() - body.len()];
    let field = head.lines().find_map(|line| line.strip_prefix("title:"));
    let heading = || body.lines().find_map(|line| line.strip_prefix("# "));
    let title = field
        .or_else(heading)
        .map(|title| title.trim().trim_matches(['"', '\'']));
    let title = title.map(|title| title.split(" {").next().unwrap_or(title).trim());
    let name = || {
        let stem = route::stem(file);
        let own = stem
            .rsplit('/')
            .find(|part| !part.eq_ignore_ascii_case("index"))
            .unwrap_or(stem);
        route::humanize(own)
    };
    balanced(
        &title
            .filter(|title| !title.is_empty())
            .map_or_else(name, str::to_string),
    )
}

impl Names {
    /// The page and heading behind a name.
    pub fn label(&self, name: &str, content: &Content) -> Option<&Label> {
        self.labels.get_or_init(|| collect(self.files(), content)).get(name)
    }
}
