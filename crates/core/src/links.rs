use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::{Mutex, OnceLock};

use crate::diagnostic::{Diagnostic, closest, is_clear};
use crate::foreign;
use crate::page::Page;
use crate::route;
use crate::slug::slugify;

const GENERATED: [&str; 7] = [
    "llms.txt",
    "llms-full.txt",
    "sitemap.xml",
    "robots.txt",
    "404.html",
    "feed.xml",
    "rss.xml",
];

#[derive(Debug, Clone, PartialEq)]
pub enum Target {
    Page { route: String, anchor: Option<String> },
    Anchor(String),
    Asset(String),
}

/// A link or file reference as written, kept so that it can be checked once every page is known.
#[derive(Debug, Clone)]
pub struct Link {
    pub target: Target,
    pub raw: String,
    pub file: String,
    pub line: u32,
}

impl Link {
    pub fn route(&self) -> Option<&str> {
        match &self.target {
            Target::Page { route, .. } => Some(route),
            _ => None,
        }
    }
}

pub struct Resolved {
    pub href: String,
    pub target: Option<Target>,
}

/// Turns an address in a source file into the address on the site.
pub fn resolve(url: &str, source: &str, base: &str) -> Resolved {
    if let Some(anchor) = url.strip_prefix('#') {
        return Resolved {
            href: url.to_string(),
            target: Some(Target::Anchor(decode(anchor))),
        };
    }
    if is_external(url) {
        return Resolved {
            href: url.to_string(),
            target: None,
        };
    }
    let split = url.find(['?', '#']).unwrap_or(url.len());
    let (path, suffix) = url.split_at(split);
    if path.is_empty() {
        return Resolved {
            href: url.to_string(),
            target: None,
        };
    }
    let path = decode(path);
    let file = match path.strip_prefix('/') {
        Some(rooted) => route::resolve("", without_base(rooted, base)),
        None => route::resolve(route::parent_dir(source), &path),
    };
    if path.ends_with('/') {
        return page(&file, suffix, base);
    }
    resolve_file(&file, suffix, base)
}

/// The address of a file in the content folder. `suffix` is what comes after the path, such as `#install`.
pub fn resolve_file(file: &str, suffix: &str, base: &str) -> Resolved {
    if route::is_source(file) || !has_extension(file) {
        return page(file, suffix, base);
    }
    let file = file.strip_prefix(route::PUBLIC).unwrap_or(file).to_string();
    Resolved {
        href: format!("{}{suffix}", encode(&route::with_base(base, &file))),
        target: Some(Target::Asset(file)),
    }
}

fn page(file: &str, suffix: &str, base: &str) -> Resolved {
    if file.ends_with(".ipynb")
        && let Some((_, id)) = suffix.split_once('#')
        && id.contains(|c: char| c.is_ascii_uppercase() || c == ':')
    {
        return page(file, &format!("#{}", slugify(&decode(id))), base);
    }
    let route = route::route_for(file);
    let anchor = suffix.split_once('#').map(|(_, a)| decode(a)).filter(|a| !a.is_empty());
    Resolved {
        href: format!("{}{suffix}", encode(&route::with_base(base, &route))),
        target: Some(Target::Page { route, anchor }),
    }
}

fn without_base<'p>(rooted: &'p str, base: &str) -> &'p str {
    let base = base.trim_matches('/');
    if base.is_empty() {
        return rooted;
    }
    match rooted.strip_prefix(base) {
        Some("") => "",
        Some(rest) => rest.strip_prefix('/').unwrap_or(rooted),
        None => rooted,
    }
}

/// Whether a browser would run this address as code. It skips spaces and line breaks in the name of the scheme.
pub fn is_script(url: &str) -> bool {
    let start: String = url
        .chars()
        .filter(|c| !c.is_ascii_whitespace() && !c.is_ascii_control())
        .take("javascript:".len())
        .collect();
    let start = start.to_ascii_lowercase();
    start.starts_with("javascript:") || start.starts_with("vbscript:")
}

pub fn is_external(url: &str) -> bool {
    if url.is_empty() || url.starts_with("//") || url.starts_with('@') {
        return true;
    }
    let scheme = url.split([':', '/', '?', '#']).next().unwrap_or_default();
    url[scheme.len()..].starts_with(':')
        && scheme.starts_with(|c: char| c.is_ascii_alphabetic())
        && scheme
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'))
}

fn has_extension(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.rsplit_once('.').is_some_and(|(stem, extension)| {
        !stem.is_empty()
            && (1..=8).contains(&extension.len())
            && extension.starts_with(|c: char| c.is_ascii_alphabetic())
            && extension.chars().all(|c| c.is_ascii_alphanumeric())
            || matches!(extension, "7z" | "3gp")
    })
}

pub fn decode(text: &str) -> String {
    if !text.contains('%') {
        return text.to_string();
    }
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = (bytes[i] == b'%')
            .then(|| text.get(i + 1..i + 3))
            .flatten()
            .and_then(|h| u8::from_str_radix(h, 16).ok());
        out.push(hex.unwrap_or(bytes[i]));
        i += if hex.is_some() { 3 } else { 1 };
    }
    String::from_utf8(out).unwrap_or_else(|_| text.to_string())
}

pub fn encode(path: &str) -> String {
    path.replace('%', "%25")
        .replace(' ', "%20")
        .replace('#', "%23")
        .replace('?', "%3F")
}

pub struct Site<'s> {
    /// The page with an address.
    pub page: &'s (dyn Fn(&str) -> Option<&'s Page> + Sync),
    /// The source file of every route.
    pub routes: &'s HashMap<String, String>,
    pub assets: &'s BTreeSet<String>,
    pub drafts: HashSet<&'s str>,
    /// First folders of addresses that belong to another language or version.
    pub elsewhere: &'s [String],
    pub suggestions: Mutex<Suggestions>,
    /// The pages were not made for this site. A script finds headings whose id other tools write differently.
    pub is_loose: bool,
    /// Addresses and files in order, for the first broken link.
    pub known: Known<'s>,
}

#[derive(Default)]
pub struct Known<'s> {
    routes: OnceLock<Vec<&'s str>>,
    files: OnceLock<Vec<&'s str>>,
}

/// For every broken link the page or file that it probably means. Looking them up is slow on a large site.
pub type Suggestions = HashMap<String, Option<Suggestion>>;

#[derive(Clone)]
pub struct Suggestion {
    path: String,
    /// It can hardly be anything else.
    is_clear: bool,
}

impl Site<'_> {
    pub fn check(&self, page: &Page) -> Vec<Diagnostic> {
        page.links
            .iter()
            .filter_map(|link| self.check_link(page, link))
            .collect()
    }

    /// Links that are not on a page, such as those in the config.
    pub fn check_links(&self, page: &Page, links: &[Link]) -> Vec<Diagnostic> {
        links.iter().filter_map(|link| self.check_link(page, link)).collect()
    }

    fn check_link(&self, page: &Page, link: &Link) -> Option<Diagnostic> {
        let problem = match &link.target {
            Target::Anchor(anchor) => self.check_anchor(page, anchor, link)?,
            Target::Asset(path) => self.check_asset(path, link)?,
            Target::Page { route, anchor } => match (self.page)(route) {
                Some(target) => self.check_anchor(target, anchor.as_deref()?, link)?,
                None => self.missing_page(route, link)?,
            },
        };
        let problem = problem.file(&link.file);
        Some(if link.line == 0 { problem } else { problem.at(link.line) })
    }

    fn check_asset(&self, path: &str, link: &Link) -> Option<Diagnostic> {
        let is_public = || self.assets.contains(format!("{}{path}", route::PUBLIC).as_str());
        // Such a file was looked up when the page was read.
        let is_outside = path.starts_with(crate::project::OUTSIDE);
        if self.assets.contains(path)
            || is_outside
            || is_public()
            || GENERATED.contains(&path)
            || self.is_elsewhere(path)
        {
            return None;
        }
        let files = || {
            self.known
                .files
                .get_or_init(|| self.assets.iter().map(String::as_str).collect())
        };
        let suggestion = self.suggestion(path, || suggest_path(path, files()));
        let problem = Diagnostic::warning("link/missing-file", format!("{} does not exist", link.raw));
        Some(with_suggestion(problem, link, suggestion))
    }

    /// Looked up without holding on to the list, because pages are checked at the same time.
    fn suggestion(&self, wrong: &str, find: impl FnOnce() -> Option<Suggestion>) -> Option<Suggestion> {
        let known = self.suggestions.lock().ok()?.get(wrong).cloned();
        if let Some(known) = known {
            return known;
        }
        let found = find();
        self.suggestions.lock().ok()?.insert(wrong.to_string(), found.clone());
        found
    }

    fn is_elsewhere(&self, path: &str) -> bool {
        let top = path.trim_start_matches('/').split('/').next();
        self.elsewhere.iter().any(|folder| Some(folder.as_str()) == top)
    }

    fn check_anchor(&self, page: &Page, anchor: &str, link: &Link) -> Option<Diagnostic> {
        if anchor.is_empty() || anchor == "top" || anchor.starts_with(":~:") || page.anchors.contains(anchor) {
            return None;
        }
        let element = anchor.split('=').next().unwrap_or(anchor);
        if page.anchors.contains(element) {
            return None;
        }
        if self.is_loose {
            let wanted = foreign::anchor_key(anchor);
            if page.anchors.iter().any(|id| foreign::anchor_key(id) == wanted) {
                return None;
            }
        }
        let mut known: Vec<&str> = page.anchors.iter().map(String::as_str).collect();
        known.sort_unstable();
        let message = if matches!(link.target, Target::Anchor(_)) {
            format!("links to #{anchor}, but this page has no such heading or id")
        } else {
            format!(
                "links to {}, but {} has no heading or id #{anchor}",
                link.raw, page.source
            )
        };
        let suggestion = closest(anchor, known.iter().copied()).or_else(|| {
            known
                .iter()
                .copied()
                .find(|k| k.starts_with(anchor) || anchor.starts_with(k))
        });
        let problem = Diagnostic::warning("link/missing-anchor", message);
        let clear = suggestion.filter(|meant| is_clear(anchor, meant, known.iter().copied()));
        let problem = match (clear, link.raw.split_once('#')) {
            (Some(meant), Some((path, _))) => problem.fix(&link.raw, format!("{path}#{meant}")),
            _ => problem,
        };
        Some(problem.did_you_mean(suggestion.map(|s| format!("#{s}"))))
    }

    fn missing_page(&self, route: &str, link: &Link) -> Option<Diagnostic> {
        if self.drafts.contains(route) {
            let message = format!("links to {}, which is a draft and not part of the build", link.raw);
            return Some(Diagnostic::warning("link/draft", message));
        }
        if route == "/404/" || self.is_elsewhere(route) {
            return None;
        }
        let routes = || {
            let mut routes: Vec<&str> = self.routes.keys().map(|route| route.trim_matches('/')).collect();
            routes.sort_unstable();
            routes
        };
        let suggestion = self.suggestion(route, || {
            let found = suggest_path(route.trim_matches('/'), self.known.routes.get_or_init(routes))?;
            let path = self.routes.get(format!("/{}/", found.path).as_str())?.clone();
            Some(Suggestion { path, ..found })
        });
        let message = format!("links to {}, which does not exist", link.raw);
        let problem = Diagnostic::warning("link/missing-page", message);
        Some(with_suggestion(problem, link, suggestion))
    }
}

fn with_suggestion(problem: Diagnostic, link: &Link, suggestion: Option<Suggestion>) -> Diagnostic {
    let Some(Suggestion { path, is_clear }) = suggestion else {
        return problem;
    };
    let meant = relative(link, &path);
    let needs_care = meant.contains(|c: char| c.is_whitespace() || "()<>\"'%".contains(c));
    let problem = if is_clear && !needs_care {
        let rest = link.raw.find(['?', '#']).map_or("", |at| &link.raw[at..]);
        problem.fix(&link.raw, format!("{meant}{rest}"))
    } else {
        problem
    };
    problem.did_you_mean(Some(meant))
}

/// The known path that was probably meant. The known ones must be in order.
fn suggest_path(path: &str, known: &[&str]) -> Option<Suggestion> {
    let name = path.rsplit('/').next().unwrap_or(path);
    let has_name = |known: &&&str| {
        known
            .strip_suffix(name)
            .is_some_and(|before| before.is_empty() || before.ends_with('/'))
    };
    let same_name: Vec<&&str> = known.iter().filter(has_name).take(4).collect();
    if let [first, rest @ ..] = same_name.as_slice()
        && !name.is_empty()
        && rest.len() < 3
    {
        return Some(Suggestion {
            path: (**first).to_string(),
            is_clear: rest.is_empty(),
        });
    }
    closest(path, known.iter().copied()).map(|found| Suggestion {
        path: found.to_string(),
        is_clear: is_clear(path, found, known.iter().copied()),
    })
}

fn relative(link: &Link, target: &str) -> String {
    if link.raw.starts_with('/') {
        return if route::is_source(target) {
            route::route_for(target)
        } else {
            format!("/{target}")
        };
    }
    let from: Vec<&str> = link.file.split('/').collect();
    let to: Vec<&str> = target.split('/').collect();
    let from = &from[..from.len() - 1];
    let shared = from.iter().zip(&to[..to.len() - 1]).take_while(|(a, b)| a == b).count();
    let up = "../".repeat(from.len() - shared);
    let start = if up.is_empty() { "./" } else { up.as_str() };
    format!("{start}{}", to[shared..].join("/"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn href(url: &str) -> String {
        resolve(url, "docs/guide/page.md", "/v1/").href
    }

    #[test]
    fn resolves_every_way_to_write_a_link() {
        assert_eq!(href("./02-setup.md#a"), "/v1/docs/guide/setup/#a");
        assert_eq!(href("setup.mdx?x=1"), "/v1/docs/guide/setup/?x=1");
        assert_eq!(href("../index.md"), "/v1/docs/");
        assert_eq!(href("/docs/01-intro"), "/v1/docs/intro/");
        assert_eq!(href("/v1/docs/intro/"), "/v1/docs/intro/");
        assert_eq!(href("/v1"), "/v1/");
        assert_eq!(href("/"), "/v1/");
        assert_eq!(href("./my%20file.pdf"), "/v1/docs/guide/my%20file.pdf");
        assert_eq!(href("./release-v1.2"), "/v1/docs/guide/release-v1.2/");
        assert_eq!(href("/docs/site.config.js/#a"), "/v1/docs/site.config.js/#a");
        assert_eq!(href("//cdn.dev/x.js"), "//cdn.dev/x.js");
        assert_eq!(href("tel:+31"), "tel:+31");
        assert_eq!(href("?tab=a"), "?tab=a");
        assert_eq!(href("#x"), "#x");
    }

    #[test]
    fn suggestions_are_written_like_the_link() {
        let link = |raw: &str| Link {
            target: Target::Anchor(String::new()),
            raw: raw.into(),
            file: "docs/a/page.md".into(),
            line: 1,
        };
        assert_eq!(relative(&link("./x.md"), "docs/a/setup.md"), "./setup.md");
        assert_eq!(relative(&link("./x.md"), "docs/b/setup.md"), "../b/setup.md");
        assert_eq!(relative(&link("/x"), "docs/01-setup.md"), "/docs/setup/");
        assert_eq!(
            suggest_path("a/setup", &["a/step", "b/setup"]).map(|s| (s.path, s.is_clear)),
            Some(("b/setup".into(), true))
        );
    }
}
