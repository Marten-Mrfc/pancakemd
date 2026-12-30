use std::cmp::Ordering;
use std::collections::HashMap;
use std::fmt::Write;

use serde::Deserialize;
use serde_json::Value;

use crate::git::iso_date;
use crate::images::escape;
use crate::page::Page;
use crate::{Engine, feed, llms, route, search};

const SITEMAP: &str = "sitemap.xml";

pub const NOT_FOUND_ROUTE: &str = "/404/";

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportOptions {
    pub title: String,
    pub description: Option<String>,
    pub site: Option<String>,
    pub search: Option<search::SearchOptions>,
    pub markdown: bool,
    /// Default true, when there is a `site`.
    pub sitemap: Option<bool>,
    /// Addresses of the pages in the order of the sidebars.
    #[serde(default)]
    pub order: Vec<String>,
    /// What a reader of the Markdown must know about all of it, such as that it is about an old version.
    pub note: Option<String>,
    /// Name and base path of the other versions and languages.
    #[serde(default)]
    pub others: Vec<(String, String)>,
}

/// Where each page stands in the sidebars, by its address.
pub type Order<'o> = HashMap<&'o str, usize>;

pub type File = (String, String);

/// Files that are made together, for a dev server that needs only some of them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Part {
    Search,
    /// The Markdown of one page.
    Copy(String),
    /// What is about the whole site: `llms.txt`, feeds and the sitemap.
    Lists,
}

impl Part {
    /// The part that has a file with this name, without looking whether there is one.
    pub fn of(name: &str) -> Option<Self> {
        if name.starts_with(search::FOLDER) {
            return (name.ends_with(".json") || name == search::WORDS).then_some(Part::Search);
        }
        if name.ends_with(".md") {
            return Some(Part::Copy(name.to_string()));
        }
        let file = name.rsplit('/').next().unwrap_or(name);
        let is_list = llms::NAMES.contains(&file) || feed::NAMES.contains(&file) || name == SITEMAP;
        is_list.then_some(Part::Lists)
    }

    /// The same for all files of a part.
    pub fn name(&self) -> &str {
        match self {
            Part::Search => search::FOLDER,
            Part::Copy(name) => name,
            Part::Lists => "",
        }
    }

    pub fn files(&self, engine: &Engine, mut options: ExportOptions) -> Vec<File> {
        match self {
            Part::Search => {
                (options.markdown, options.site) = (false, None);
                files(engine, &options)
            }
            Part::Copy(name) => llms::file(engine, name, &options).into_iter().collect(),
            Part::Lists => {
                options.search = None;
                files(engine, &options)
            }
        }
    }
}

pub fn files(engine: &Engine, options: &ExportOptions) -> Vec<File> {
    let mut pages: Vec<&Page> = engine.pages().into_iter().filter(|p| listed(p)).collect();
    pages.sort_by(|a, b| {
        let category = a.category.cmp(&b.category);
        let index_first = || is_category_index(b).cmp(&is_category_index(a));
        category.then_with(index_first).then_with(|| a.source.cmp(&b.source))
    });
    let mut out = Vec::new();
    if let Some(search) = &options.search {
        let searchable: Vec<&Page> = pages.iter().copied().filter(|p| flag(p, "search")).collect();
        out.extend(search::files(&searchable, search));
    }
    if options.markdown {
        let order = order_of(options);
        let mut pages: Vec<&Page> = pages.iter().copied().filter(|p| flag(p, "llms")).collect();
        in_order(&mut pages, &order, engine.base());
        out.extend(llms::files(engine, &pages, options, &order));
    }
    out.extend(feed::files(&pages, options, engine.base()));
    if let Some(site) = &options.site
        && options.sitemap != Some(false)
    {
        out.push((SITEMAP.into(), sitemap(&pages, engine.base(), site)));
    }
    out
}

pub fn order_of(options: &ExportOptions) -> Order<'_> {
    let places = options.order.iter().enumerate();
    places.map(|(i, href)| (href.as_str(), i)).collect()
}

/// The order of the sidebars. A page that is in none of them comes after the others of its folder, but the page of a
/// folder itself comes before them.
fn in_order(pages: &mut [&Page], order: &Order, base: &str) {
    let place = |page: &Page| order.get(route::with_base(base, &page.route).as_str()).copied();
    let mut spans: HashMap<Option<String>, (usize, usize)> = HashMap::new();
    for page in pages.iter() {
        if let Some(at) = place(page) {
            let span = spans.entry(page.category.clone()).or_insert((at, at));
            *span = (span.0.min(at), span.1.max(at));
        }
    }
    pages.sort_by_cached_key(|page| {
        if let Some(at) = place(page) {
            return (at, Ordering::Equal);
        }
        if page.route == "/" {
            return (0, Ordering::Less);
        }
        match spans.get(&page.category) {
            Some((first, _)) if is_category_index(page) => (*first, Ordering::Less),
            Some((_, last)) => (*last, Ordering::Greater),
            None => (usize::MAX, Ordering::Equal),
        }
    });
}

/// The file with the Markdown of a page, next to its address.
pub fn markdown_path(page: &Page) -> String {
    markdown_beside(&page.route, &page.source)
}

fn markdown_beside(route: &str, source: &str) -> String {
    let path = route.trim_matches('/');
    if path.is_empty() {
        return "index.md".into();
    }
    if route::is_index(source) {
        return format!("{path}/index.md");
    }
    format!("{path}.md")
}

pub fn is_category_index(page: &Page) -> bool {
    page.category.is_some()
        && page.source.matches('/').count() == 1
        && page
            .source
            .rsplit('/')
            .next()
            .is_some_and(|name| name.starts_with("index."))
}

pub fn listed(page: &Page) -> bool {
    page.route != NOT_FOUND_ROUTE && page.frontmatter.get("draft") != Some(&Value::Bool(true))
}

/// Pages that ask search engines to look elsewhere do not belong in a sitemap.
fn is_original(page: &Page) -> bool {
    page.frontmatter.get("noindex") != Some(&Value::Bool(true)) && !page.frontmatter.contains_key("canonical")
}

pub fn flag(page: &Page, name: &str) -> bool {
    page.frontmatter.get(name) != Some(&Value::Bool(false))
}

pub fn absolute(site: Option<&str>, base: &str, path: &str) -> String {
    let local = encode(&route::with_base(base, path));
    match site {
        Some(site) => format!("{}{local}", site.trim_end_matches('/')),
        None => local,
    }
}

/// Percent-encodes what may not stand in the path of an address, or would end a Markdown link.
fn encode(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for byte in path.bytes() {
        if byte.is_ascii_graphic() && !b"\"<>()[]\\^`{}|".contains(&byte) {
            out.push(char::from(byte));
        } else {
            let _ = write!(out, "%{byte:02X}");
        }
    }
    out
}

fn sitemap(pages: &[&Page], base: &str, site: &str) -> String {
    let mut out = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n",
    );
    for page in pages
        .iter()
        .filter(|p| flag(p, "sitemap") && is_original(p) && !p.fallback)
    {
        let loc = escape(&absolute(Some(site), base, &page.route));
        let _ = write!(out, "<url><loc>{loc}</loc>");
        if let Some(millis) = page.last_updated {
            let _ = write!(out, "<lastmod>{}</lastmod>", iso_date(millis));
        }
        out.push_str("</url>\n");
    }
    out.push_str("</urlset>\n");
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn markdown_paths_sit_next_to_routes() {
        let path = |source: &str| markdown_beside(&route::route_for(source), source);
        assert_eq!(path("index.mdx"), "index.md");
        assert_eq!(path("docs/index.md"), "docs/index.md");
        assert_eq!(path("docs/01-syntax.mdx"), "docs/syntax.md");
    }

    fn options() -> ExportOptions {
        ExportOptions {
            title: "Lamps".into(),
            site: Some("https://x.dev".into()),
            search: Some(search::SearchOptions::default()),
            markdown: true,
            ..ExportOptions::default()
        }
    }

    #[test]
    fn a_part_has_the_same_files_as_the_whole() {
        let content = concat!(env!("CARGO_MANIFEST_DIR"), "/../../examples/kitchen-sink/content");
        let mut engine = Engine::new(crate::Options {
            content: crate::Content::new(content),
            base: "/".into(),
            variables: None,
            highlight: false,
            code_links: std::collections::BTreeMap::new(),
            math: None,
            quotes: None,
            git: None,
            images: false,
            drafts: false,
            fields: None,
            auto_terms: true,
            elsewhere: Vec::new(),
            api: crate::ApiOptions::default(),
        });
        engine.load().unwrap();
        let all = files(&engine, &options());
        let mut parts: HashMap<String, HashMap<String, String>> = HashMap::new();
        for (name, text) in &all {
            let part = Part::of(name).unwrap_or_else(|| panic!("nothing makes {name}"));
            let make = || part.files(&engine, options()).into_iter().collect();
            let made = parts.entry(part.name().to_string()).or_insert_with(make);
            assert_eq!(made.get(name), Some(text), "{name}");
        }
        for name in ["search/words.txt", "llms.txt", "sitemap.xml", "index.md"] {
            assert!(all.iter().any(|(other, _)| other == name), "no {name}");
        }
        assert!(all.iter().any(|(name, _)| name.ends_with("/feed.json")));
        assert_eq!(Part::of("guide/lamp.png"), None);
        assert_eq!(Part::of("data/lamps.json"), None);
    }

    #[test]
    fn absolute_urls_use_site_and_base() {
        assert_eq!(
            absolute(Some("https://x.dev/"), "/v1/", "/docs/"),
            "https://x.dev/v1/docs/"
        );
        assert_eq!(absolute(None, "/", "docs.md"), "/docs.md");
        assert_eq!(absolute(None, "/", "a b/é(1).md"), "/a%20b/%C3%A9%281%29.md");
    }
}
