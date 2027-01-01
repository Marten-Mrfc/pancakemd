pub mod cards;
mod changelog;
mod code;
pub mod content;
pub mod convert;
pub mod diagnostic;
mod directive;
#[cfg(test)]
mod edits;
pub mod export;
mod feed;
mod foreign;
mod frontmatter;
#[cfg(test)]
mod fuzz;
pub mod git;
pub mod glossary;
pub mod held;
mod highlight;
pub mod icon;
pub mod images;
mod inline;
mod jsx;
mod lines;
mod links;
mod literal;
mod llms;
pub mod markdown;
mod marks;
pub mod math;
pub mod nav;
mod notebook;
mod notion;
pub mod page;
pub mod page_cache;
pub mod page_file;
mod photo;
mod plain;
pub mod posts;
pub mod project;
mod reference;
pub mod route;
pub mod search;
mod slug;
mod translation;
mod typography;
mod variables;
pub mod video;

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::PathBuf;
use std::sync::{Arc, LazyLock, Mutex, OnceLock};
use std::thread;
use std::time::Instant;

use code::links::CodeLinks;
use rayon::prelude::*;
use serde::Serialize;
use serde_json::Value;

pub use code::coloured as coloured_code;
pub use code::palette::palette as code_theme;
pub use content::{Content, Fallback};
pub use diagnostic::{Diagnostic, Level};
pub use images::Image;
pub use inline::Variables;
pub use math::Math;
pub use nav::{Category, Nav, NavItem, Navigation};
pub use page::Page;
use page::TitleSource;
pub use reference::ApiOptions;
pub use typography::Quotes;

#[derive(Debug, Clone)]
pub struct Options {
    pub content: Content,
    pub base: String,
    pub variables: Option<PathBuf>,
    pub highlight: bool,
    pub git: Option<git::History>,
    /// Pages that explain a name, shown as links wherever code has that name.
    pub code_links: BTreeMap<String, String>,
    /// Reads `$x$` as a formula.
    pub math: Option<Arc<Math>>,
    /// Quotation marks for running text. Without them the text stays as it is written.
    pub quotes: Option<Quotes>,
    /// Marks the first use of each glossary term on a page.
    pub auto_terms: bool,
    pub images: bool,
    /// Keep pages with `draft: true`, for the dev server.
    pub drafts: bool,
    /// Frontmatter fields of the site itself. When set, other unknown fields are reported.
    pub fields: Option<Vec<String>>,
    pub api: reference::ApiOptions,
    /// First folders of addresses that another edition publishes, so links to them are not checked.
    pub elsewhere: Vec<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub pages: usize,
    pub assets: usize,
    pub drafts: usize,
    pub errors: usize,
    pub millis: f64,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    pub routes: Vec<String>,
    pub nav_changed: bool,
    /// The list of posts, which pages share, is different.
    pub posts_changed: bool,
    /// Problems on any page that were not there before this change.
    pub diagnostics: Vec<Diagnostic>,
    pub millis: f64,
}

#[derive(Debug, Serialize)]
pub struct Redirect<'p> {
    pub from: &'p str,
    pub to: &'p str,
    pub source: &'p str,
}

/// What is different since the last time the pages were connected.
enum Changed {
    /// Every page is new.
    All,
    /// Pages or files came, went or got another address. These pages were read again.
    Structure { read: Vec<String> },
    /// Only the text of these pages.
    Text { read: Vec<String>, same_anchors: bool },
}

impl Changed {
    /// The pages that were read again, or nothing when that is all of them.
    fn read(&self) -> Option<&[String]> {
        match self {
            Changed::All => None,
            Changed::Structure { read } | Changed::Text { read, .. } => Some(read),
        }
    }
}

pub(crate) struct PlainTerm {
    pub title: String,
    pub route: Option<String>,
    pub aliases: Vec<String>,
    pub description: Option<String>,
}

pub struct Engine {
    options: Options,
    /// The README outside of the content folder that is the first page.
    front_file: Option<String>,
    code_links: CodeLinks,
    vars: Variables,
    pages: BTreeMap<String, Page>,
    /// The sources of the published pages in order. Looked up when a build asks for a part of them.
    order: OnceLock<Vec<String>>,
    drafts: Vec<Page>,
    routes: HashMap<String, String>,
    assets: BTreeSet<String>,
    reference: reference::Reference,
    history: git::Log,
    original_history: git::Log,
    /// Pages about one tag or author of a blog, by the file they would have.
    archives: BTreeMap<String, posts::Archive>,
    /// Every page with a date, only on a site that lists them. The pages have places in this list.
    posts: Vec<posts::Post>,
    /// The list became different the last time the pages were connected.
    posts_changed: bool,
    glossary: glossary::Index,
    glossary_problems: Vec<Diagnostic>,
    problems: Vec<Diagnostic>,
    /// Two files with the same address.
    route_problems: Vec<Diagnostic>,
    /// Problems of the pages that have any, by source file.
    page_problems: BTreeMap<String, Vec<Diagnostic>>,
    /// Kept until a page or file is added or removed, which the number tells.
    suggestions: (u64, links::Suggestions),
    /// The addresses of all pages with a date.
    dated: Vec<String>,
    /// The start page of every blog, by its address.
    blogs: Vec<(String, posts::Blog)>,
}

/// Starts loading the grammars in the background, for a program that has more to do before it makes an engine.
pub fn warm_up() {
    thread::spawn(highlight::warm_up);
}

/// Notebooks have formulas on every site.
fn math_of(source: &str) -> Option<&'static Math> {
    static PLAIN: LazyLock<Option<Math>> = LazyLock::new(|| Math::new(&BTreeMap::new()).ok());
    PLAIN.as_ref().filter(|_| notebook::is_notebook(source))
}

impl Engine {
    /// Starts loading the grammars in the background, so they are nearly ready when the first page is parsed.
    pub fn new(options: Options) -> Self {
        if options.highlight {
            warm_up();
        }
        Engine {
            code_links: CodeLinks::new(&options.code_links, &options.base),
            front_file: options.content.project.as_ref().and_then(project::Project::front_file),
            options,
            vars: Variables::new(),
            pages: BTreeMap::new(),
            order: OnceLock::new(),
            drafts: Vec::new(),
            routes: HashMap::new(),
            assets: BTreeSet::new(),
            reference: reference::Reference::default(),
            history: git::Log::new(),
            original_history: git::Log::new(),
            archives: BTreeMap::new(),
            posts: Vec::new(),
            posts_changed: false,
            glossary: glossary::Index::default(),
            glossary_problems: Vec::new(),
            problems: Vec::new(),
            route_problems: Vec::new(),
            page_problems: BTreeMap::new(),
            suggestions: Default::default(),
            dated: Vec::new(),
            blogs: Vec::new(),
        }
    }

    pub fn load(&mut self) -> Result<Stats, String> {
        let started = Instant::now();
        self.vars = self.read_variables()?;
        let read = |history: &Option<git::History>| {
            let history = history.clone();
            history.map(|history| thread::spawn(move || history.read()))
        };
        let original = self.options.git.as_ref().and(self.options.content.fallback.as_ref());
        let original_history = read(&original.map(|fallback| git::History {
            cache: self.options.git.as_ref().and_then(|history| history.cache.clone()),
            ..git::History::of(&fallback.dir)
        }));
        let history = read(&self.options.git);
        let (mut sources, assets) = self
            .scan()
            .map_err(|e| format!("cannot read the content folder: {e}"))?;
        self.reference = reference::Reference::read(&self.options.content, assets.iter(), &self.options.api);
        sources.extend(self.reference.sources().cloned());
        sources.sort_unstable();
        sources.dedup();
        self.read_glossary(&sources);
        let pages: Vec<Page> = sources
            .par_iter()
            .filter_map(|source| self.parse_file(source))
            .collect();
        self.history = history.and_then(|handle| handle.join().ok()).unwrap_or_default();
        self.original_history = original_history
            .and_then(|handle| handle.join().ok())
            .unwrap_or_default();
        let (drafts, pages): (Vec<Page>, Vec<Page>) =
            pages.into_iter().partition(|page| page.draft && !self.options.drafts);
        self.drafts = drafts;
        self.pages = pages
            .into_iter()
            .map(|mut p| {
                self.set_history(&mut p);
                (p.source.clone(), p)
            })
            .collect();
        self.assets = assets;
        self.refresh_archives(&mut Vec::new());
        self.connect(&Changed::All);
        Ok(Stats {
            pages: self.routes.len(),
            assets: self.assets.len(),
            drafts: self.drafts.len(),
            errors: self.problems.len(),
            millis: elapsed(started),
        })
    }

    /// Rereads the variables file and rebuilds only the pages that use a changed variable.
    pub fn update_variables(&mut self) -> Result<Update, String> {
        let started = Instant::now();
        let vars = self.read_variables()?;
        let old = std::mem::replace(&mut self.vars, vars);
        let changed = |name: &String| old.get(name) != self.vars.get(name);
        let affected: BTreeSet<String> = self
            .pages
            .values()
            .filter(|page| page.uses.vars.iter().any(changed))
            .map(|page| page.source.clone())
            .collect();
        Ok(self.rebuild(affected, true, started))
    }

    /// Another name for the project, which is the title of a home page without one.
    pub fn rename(&mut self, name: &str) -> Update {
        let started = Instant::now();
        let project = self.options.content.project.as_mut();
        match project.filter(|project| project.name.as_deref() != Some(name)) {
            Some(project) => project.name = Some(name.to_string()),
            None => return Update::default(),
        }
        let pages = self.pages.values();
        let named = pages.filter(|page| page.title_source == TitleSource::File && !page.source.contains('/'));
        let named = named.map(|page| page.source.clone()).collect();
        self.rebuild(named, true, started)
    }

    /// Files outside of the content folder that pages take code from.
    pub fn outside_files(&self) -> BTreeSet<&str> {
        let includes = self.pages.values().flat_map(|page| &page.uses.includes);
        includes
            .map(String::as_str)
            .filter(|path| path.starts_with("../"))
            .chain(self.reference.outside_files())
            .chain(self.front_file.as_deref())
            .collect()
    }

    /// The text of a page, or of a file that pages include, in PancakeMD's own Markdown, whatever tool it was written for.
    pub fn text_of(&self, source: &str) -> Option<String> {
        match self.pages.contains_key(source) {
            true => self.content().read(source).ok(),
            false => self.content().part(source),
        }
    }

    /// The file that a link on a page leads to. With `by_name` the link is one between double brackets.
    pub fn linked(&self, written: &str, source: &str, by_name: bool) -> Option<String> {
        let content = self.content();
        if by_name {
            return match content.names().find(written, source)? {
                foreign::names::Found::File(file) => Some(file),
                _ => None,
            };
        }
        match content.resolve(written, source, &self.options.base).target? {
            links::Target::Page { route, .. } => self.routes.get(&route).cloned(),
            links::Target::Asset(file) => content.asset(&file).is_file().then_some(file),
            links::Target::Anchor(_) => None,
        }
    }

    /// Files that a page takes code, texts or types from, as paths from the content folder.
    pub fn used_files(&self, source: &str) -> Vec<&str> {
        let page = self.pages.get(source);
        page.map(|page| page.uses.includes.iter().map(String::as_str).collect())
            .unwrap_or_default()
    }

    /// Takes in changes to files or folders in the content folder: added, edited, renamed or removed. Many at once take
    /// little longer than one.
    pub fn update(&mut self, sources: &[impl AsRef<str>]) -> Update {
        let started = Instant::now();
        let sources = sources.iter().map(|source| source.as_ref().replace('\\', "/"));
        let sources: BTreeSet<String> = sources.filter(|source| self.is_followed(source)).collect();
        if sources.is_empty() {
            return Update::default();
        }
        let mut affected = BTreeSet::new();
        let mut same_files = true;
        let mut concerns_reference = false;
        let mut came_or_went = false;
        for source in &sources {
            concerns_reference |= self.reference.concerns(source);
            if source.starts_with("../") {
                if self.front_file.as_deref() == Some(source.as_str()) {
                    affected.insert(project::FRONT.to_string());
                }
                continue;
            }
            let path = self.options.content.path(source);
            if self.is_folder(source) {
                (same_files, concerns_reference, came_or_went) = (false, true, true);
                self.rescan(source, &mut affected);
                continue;
            }
            came_or_went |= path.is_file() != (self.pages.contains_key(source) || self.assets.contains(source));
            if route::is_page(source) {
                affected.insert(source.clone());
                affected.extend(self.options.content.readme_beside(source));
                continue;
            }
            let is_same = if path.is_file() {
                !self.assets.insert(source.clone())
            } else {
                !self.assets.remove(source)
            };
            same_files &= is_same && !posts::is_about(source);
        }
        if came_or_went {
            affected.extend(self.options.content.forget_names());
        }
        if concerns_reference {
            affected.extend(self.refresh_reference());
        }
        let uses_any = |page: &&Page| {
            let mut includes = page.uses.includes.iter();
            includes.any(|file| sources.contains(file)) || page.asset_links().any(|asset| sources.contains(asset))
        };
        affected.extend(self.pages.values().filter(uses_any).map(|page| page.source.clone()));
        self.rebuild(affected, same_files, started)
    }

    /// Whether a change to this file or folder can make a difference.
    fn is_followed(&self, source: &str) -> bool {
        let content = &self.options.content;
        if content::is_ignored(source) || content.is_excluded(source) {
            return false;
        }
        source.starts_with("../") || self.is_folder(source) || content.is_wanted(source)
    }

    fn is_folder(&self, source: &str) -> bool {
        self.options.content.path(source).is_dir() || self.is_known_folder(source)
    }

    /// Reads the API descriptions again and returns the pages that change by it.
    fn refresh_reference(&mut self) -> BTreeSet<String> {
        let new = reference::Reference::read(&self.options.content, self.assets.iter(), &self.options.api);
        let changed = new.difference(&self.reference);
        self.reference = new;
        changed
    }

    /// Makes the pages about tags and authors again. Returns the addresses of those that changed, and adds the pages that
    /// were made to `read`.
    fn refresh_archives(&mut self, read: &mut Vec<String>) -> Vec<String> {
        let written = self.pages.values().filter(|page| page.blog.is_none());
        let has_blog = written.clone().any(posts::is_blog);
        if !has_blog && self.archives.is_empty() {
            return Vec::new();
        }
        let about = posts::About::read(&self.options.content, &self.options.api.words);
        let new = posts::archives(written, &about, &self.options.base);
        let old = std::mem::replace(&mut self.archives, new);
        let gone = old.keys().filter(|source| !self.archives.contains_key(*source));
        let gone: Vec<String> = gone.cloned().collect();
        let changed = self.archives.iter().filter(|(source, archive)| {
            let is_there = self.pages.get(*source).is_some_and(|page| page.blog.is_some());
            !is_there || old.get(*source) != Some(archive)
        });
        let changed: Vec<Page> = changed
            .collect::<Vec<_>>()
            .into_par_iter()
            .filter_map(|(source, _)| self.parse_file(source))
            .collect();
        let mut routes = Vec::new();
        for source in gone {
            if self.pages.get(&source).is_some_and(|page| page.blog.is_some()) {
                routes.extend(self.pages.remove(&source).map(|page| page.route));
            }
        }
        for page in changed {
            routes.push(page.route.clone());
            read.push(page.source.clone());
            self.pages.insert(page.source.clone(), page);
        }
        routes
    }

    fn is_known_folder(&self, source: &str) -> bool {
        let inside = format!("{source}/");
        let starts = |name: Option<&String>| name.is_some_and(|name| name.starts_with(&inside));
        starts(self.pages.range(inside.clone()..).next().map(|(name, _)| name))
            || starts(self.assets.range(inside.clone()..).next())
    }

    fn rescan(&mut self, folder: &str, affected: &mut BTreeSet<String>) {
        let inside = format!("{folder}/");
        let Ok((sources, assets)) = self.scan() else { return };
        affected.extend(sources.into_iter().filter(|source| source.starts_with(&inside)));
        affected.extend(self.pages.keys().filter(|source| source.starts_with(&inside)).cloned());
        let moved: Vec<String> = self.assets.symmetric_difference(&assets).cloned().collect();
        self.assets = assets;
        for page in self.pages.values() {
            if page.asset_links().any(|asset| moved.iter().any(|m| m == asset)) {
                affected.insert(page.source.clone());
            }
        }
    }

    /// `same_files` tells that no other files than pages came or went.
    fn rebuild(&mut self, mut affected: BTreeSet<String>, same_files: bool, started: Instant) -> Update {
        let mut routes = BTreeSet::new();
        if affected
            .iter()
            .any(|source| glossary::is_entry(source) || glossary::is_home(source))
        {
            let old = std::mem::take(&mut self.glossary);
            let known: Vec<String> = self.pages.keys().chain(&affected).cloned().collect();
            self.read_glossary(&known);
            let users = self
                .pages
                .values()
                .filter(|page| page.uses.any_term || page.uses.glossary);
            if old == self.glossary {
                routes.extend(users.map(|page| page.route.clone()));
            } else if self.options.auto_terms {
                affected.extend(self.pages.keys().cloned());
            } else {
                affected.extend(users.map(|page| page.source.clone()));
            }
        }
        let pages: Vec<(String, Option<Page>)> = affected
            .into_par_iter()
            .map(|source| {
                let page = self.parse_file(&source);
                (source, page)
            })
            .collect();
        let mut nav_changed = false;
        let mut posts_changed = false;
        let mut read = Vec::new();
        let mut same_structure = same_files;
        let mut same_anchors = true;
        for (source, new) in pages {
            let drafts = self.drafts.len();
            self.drafts.retain(|page| page.source != source);
            let old = self.pages.remove(&source);
            let (new, draft) = match new {
                Some(page) if page.draft && !self.options.drafts => (None, Some(page)),
                other => (other, None),
            };
            let is_same = |a: &Page, b: &Page| (&a.route, a.fallback) == (&b.route, b.fallback);
            same_structure &= draft.is_none() && drafts == self.drafts.len();
            same_structure &= matches!((&old, &new), (Some(a), Some(b)) if is_same(a, b));
            same_structure &= ![&old, &new].into_iter().flatten().any(|page| page.uses.posts);
            same_anchors &= old.as_ref().map(|page| &page.anchors) == new.as_ref().map(|page| &page.anchors);
            self.drafts.extend(draft);
            nav_changed |= old.as_ref().map(nav::signature) != new.as_ref().map(nav::signature);
            routes.extend([&old, &new].into_iter().flatten().map(|page| page.route.clone()));
            let concerns_posts = |page: &Page| feed::page_date(page).is_some() || page.uses.all_posts;
            posts_changed |=
                [&old, &new].into_iter().flatten().any(concerns_posts) && !posts::is_same(old.as_ref(), new.as_ref());
            if let Some(page) = new {
                read.push(source.clone());
                self.pages.insert(source, page);
            }
        }
        if posts_changed || !same_structure {
            routes.extend(self.refresh_archives(&mut read));
        }
        if posts_changed {
            let lists = self.pages.values().filter(|page| page.uses.posts);
            routes.extend(lists.map(|page| page.route.clone()));
        }
        let referring = self.pages.values().filter(|page| {
            let lists = |folder: &String| routes.iter().any(|route| route.starts_with(folder.as_str()));
            page.uses.references.values().any(|r| routes.contains(r)) || page.uses.lists.iter().any(lists)
        });
        let referring: Vec<String> = referring.map(|page| page.route.clone()).collect();
        routes.extend(referring);
        let before: HashSet<Diagnostic> = std::mem::take(&mut self.problems).into_iter().collect();
        self.connect(&match (same_structure, posts_changed) {
            (true, false) => Changed::Text { read, same_anchors },
            _ => Changed::Structure { read },
        });
        Update {
            routes: routes.into_iter().collect(),
            nav_changed,
            posts_changed: self.posts_changed,
            diagnostics: self.problems.iter().filter(|p| !before.contains(p)).cloned().collect(),
            millis: elapsed(started),
        }
    }

    /// Everything that needs other pages: routes, glossary entries and link checks. Most changes make a difference to the
    /// pages that were read again and to none of the others, of which a site can have ten thousand.
    fn connect(&mut self, changed: &Changed) {
        if !matches!(changed, Changed::Text { .. }) {
            self.connect_routes();
        }
        self.connect_glossary(changed);
        self.connect_references();
        self.connect_feeds(changed);
        self.connect_posts(changed);
        self.connect_lists();
        self.check_links(changed);
        self.order = OnceLock::new();
    }

    /// Changes the pages that were read again, or all of them when that is `None`.
    fn change_pages(&mut self, read: Option<&[String]>, change: impl Fn(&mut Page) + Sync) {
        let Some(read) = read else {
            self.pages.par_iter_mut().for_each(|(_, page)| change(page));
            return;
        };
        for source in read {
            self.pages.get_mut(source).into_iter().for_each(&change);
        }
    }

    fn connect_routes(&mut self) {
        let mut problems = Vec::new();
        self.routes.clear();
        let (originals, own): (Vec<&Page>, Vec<&Page>) = self.pages.values().partition(|page| page.fallback);
        for page in own {
            let Some(first) = self.routes.get(&page.route) else {
                self.routes.insert(page.route.clone(), page.source.clone());
                continue;
            };
            let message = format!("{} and {first} would both become {}", page.source, page.route);
            problems.push(
                Diagnostic::error("route/duplicate", message)
                    .file(&page.source)
                    .hint(format!("Only {first} is published. Rename one of the two files.")),
            );
        }
        for page in originals {
            if !self.routes.contains_key(&page.route) {
                self.routes.insert(page.route.clone(), page.source.clone());
            }
        }
        self.route_problems = problems;
        let names = self.names();
        if self.suggestions.0 != names {
            self.suggestions = (names, links::Suggestions::default());
        }
    }

    fn check_links(&mut self, changed: &Changed) {
        let mut page_problems = std::mem::take(&mut self.page_problems);
        let suggestions = Mutex::new(std::mem::take(&mut self.suggestions.1));
        let checked: Vec<&Page> = match changed {
            Changed::Text {
                read,
                same_anchors: true,
            } => read.iter().filter_map(|source| self.pages.get(source)).collect(),
            Changed::Text { read, .. } => {
                let read: HashSet<&str> = read
                    .iter()
                    .filter_map(|source| Some(self.pages.get(source)?.route.as_str()))
                    .collect();
                let leads_there = |page: &&Page| {
                    let mut routes = page.links.iter().filter_map(links::Link::route);
                    read.contains(page.route.as_str()) || routes.any(|route| read.contains(route))
                };
                self.pages.values().filter(leads_there).collect()
            }
            _ => {
                page_problems.clear();
                self.pages.values().collect()
            }
        };
        let site = links::Site {
            page: &|route| self.page(route),
            routes: &self.routes,
            assets: &self.assets,
            drafts: self.drafts.iter().map(|page| page.route.as_str()).collect(),
            elsewhere: &self.options.elsewhere,
            suggestions,
            is_loose: self
                .options
                .content
                .project
                .as_ref()
                .is_some_and(|project| project.is_loose),
            known: links::Known::default(),
        };
        let own = checked.into_par_iter().filter(|page| !page.fallback);
        let found: Vec<(&Page, Vec<Diagnostic>)> = own.map(|page| (page, self.problems_of(page, &site))).collect();
        for (page, problems) in found {
            if problems.is_empty() {
                page_problems.remove(&page.source);
            } else {
                page_problems.insert(page.source.clone(), problems);
            }
        }
        let in_config = self
            .pages
            .values()
            .next()
            .map(|page| site.check_links(page, &self.code_links.targets));
        let suggestions = site.suggestions.into_inner().unwrap_or_default();
        self.suggestions.1 = suggestions;
        self.page_problems = page_problems;
        let mut seen = HashSet::new();
        let general = self.glossary_problems.iter().chain(&self.reference.problems);
        self.problems = general
            .chain(&self.route_problems)
            .chain(self.page_problems.values().flatten())
            .chain(in_config.iter().flatten())
            .filter(|problem| seen.insert(*problem))
            .cloned()
            .collect();
    }

    /// The problems in a page and with its links, in the order of the file.
    fn problems_of(&self, page: &Page, site: &links::Site) -> Vec<Diagnostic> {
        let mut problems = page.diagnostics.clone();
        problems.extend(site.check(page));
        if self.options.content.is_front(&page.source)
            && let Some(front) = &self.front_file
        {
            for problem in problems.iter_mut().filter(|p| p.file == page.source) {
                problem.file.clone_from(front);
            }
        }
        if let Some(origin) = &page.origin {
            for problem in problems.iter_mut().filter(|p| p.file == page.source) {
                problem.file.clone_from(origin);
                problem.line = None;
                problem.message = format!("{} (on {})", problem.message, page.route);
            }
        }
        problems.sort_by(|a, b| (&a.file, a.line).cmp(&(&b.file, b.line)));
        problems
    }

    /// Changes when a page or file is added, removed or renamed.
    fn names(&self) -> u64 {
        let mut hasher = DefaultHasher::new();
        for page in self.pages.values() {
            (&page.source, &page.route).hash(&mut hasher);
        }
        self.assets.hash(&mut hasher);
        hasher.finish()
    }

    fn connect_references(&mut self) {
        let users = self.pages.values().filter(|page| !page.uses.references.is_empty());
        let found: Vec<(String, BTreeMap<String, page::Reference>)> = users
            .map(|page| {
                let references = page.uses.references.iter().filter_map(|(href, route)| {
                    let target = self.page(route)?;
                    let reference = page::Reference {
                        href: href.clone(),
                        title: target.title.clone(),
                        description: target.description.clone().or_else(|| target.excerpt.clone()),
                        icon: target.frontmatter.get("icon").cloned(),
                    };
                    Some((href.clone(), reference))
                });
                (page.source.clone(), references.collect())
            })
            .collect();
        for (source, references) in found {
            if let Some(page) = self.pages.get_mut(&source) {
                page.references = references;
            }
        }
    }

    fn connect_feeds(&mut self, changed: &Changed) {
        let mut dated = std::mem::take(&mut self.dated);
        let mut read = changed.read();
        if !matches!(changed, Changed::Text { .. }) {
            let pages = self
                .pages
                .values()
                .filter(|page| !page.fallback && feed::page_date(page).is_some());
            let now: Vec<String> = pages.map(|page| page.route.clone()).collect();
            read = read.filter(|_| now == dated);
            dated = now;
        }
        self.change_pages(read, |page| page.feed = feed::address(page, &dated));
        self.dated = dated;
    }

    fn connect_posts(&mut self, changed: &Changed) {
        let base = self.options.base.clone();
        let is_text = matches!(changed, Changed::Text { .. });
        let mut blogs = std::mem::take(&mut self.blogs);
        let mut read = changed.read();
        if !is_text {
            let pages = self.pages.values().filter(|page| posts::is_blog(page));
            let now: Vec<(String, posts::Blog)> = pages
                .map(|page| (page.route.clone(), posts::blog(page, &base)))
                .collect();
            read = read.filter(|_| now == blogs);
            blogs = now;
        }
        self.change_pages(read, |page| {
            let own = || posts::is_blog(page).then(|| posts::blog(page, &base));
            page.listing = page.blog.clone().or_else(own);
            if feed::page_date(page).is_some() {
                page.post = posts::around(page, &blogs, &base);
                page.post_links = posts::links(page, &blogs, &base);
            }
        });
        self.blogs = blogs;
        if is_text {
            self.posts_changed = false;
            return;
        }
        if !self.pages.values().any(|page| page.uses.posts) {
            self.posts_changed = !self.posts.is_empty();
            self.posts.clear();
            return;
        }
        let posts = posts::list(self.pages.values(), &base);
        let by_name = posts::ByName::new(&posts);
        for page in self.pages.values_mut().filter(|page| page.uses.posts) {
            let archive = self.archives.get(&page.source).filter(|_| page.blog.is_some());
            page.posts = Some(archive.map_or(posts::Shown::All, |archive| by_name.shown(archive)));
        }
        self.posts_changed = self.posts != posts;
        self.posts = posts;
    }

    fn connect_lists(&mut self) {
        let users = self.pages.values().filter(|page| !page.uses.lists.is_empty());
        let found: Vec<(String, BTreeMap<String, Vec<page::Reference>>)> = users
            .map(|page| {
                let folders = page.uses.lists.iter();
                let lists = folders.map(|folder| (folder.clone(), self.below(folder)));
                (page.source.clone(), lists.collect())
            })
            .collect();
        for (source, lists) in found {
            if let Some(page) = self.pages.get_mut(&source) {
                page.lists = lists;
            }
        }
    }

    /// The pages directly in a folder.
    pub fn below(&self, folder: &str) -> Vec<page::Reference> {
        nav::below(self.published().into_iter(), folder, &self.options.base)
    }

    fn connect_glossary(&mut self, changed: &Changed) {
        if self.glossary.is_empty() {
            self.change_pages(changed.read(), |page| {
                page.terms.clear();
                page.glossary = page.uses.glossary.then(Vec::new);
            });
            return;
        }
        let is_about = |source: &String| glossary::is_entry(source) || glossary::is_home(source);
        let read = match changed {
            Changed::Text { read, .. } if !read.iter().any(is_about) => Some(read.as_slice()),
            _ => None,
        };
        let entries = glossary::entries(&self.pages, &self.options.base);
        self.change_pages(read, |page| {
            let terms = page.uses.terms.iter();
            page.terms = terms.filter_map(|id| entries.get(id)).cloned().collect();
            page.glossary = None;
        });
        if self.pages.values().any(|page| page.uses.glossary) {
            let all = self.glossary_list(&entries);
            for page in self.pages.values_mut().filter(|page| page.uses.glossary) {
                page.glossary = Some(all.clone());
            }
        }
    }

    fn glossary_list(&self, entries: &BTreeMap<String, glossary::Entry>) -> Vec<glossary::Entry> {
        let mut usage: HashMap<&str, Vec<glossary::Usage>> = HashMap::new();
        for page in self.pages.values() {
            for id in &page.uses.terms {
                usage.entry(id).or_default().push(glossary::Usage {
                    title: page.title.clone(),
                    href: route::with_base(&self.options.base, &page.route),
                });
            }
        }
        let listed = self
            .pages
            .values()
            .filter(|page| glossary::is_home(&page.source))
            .flat_map(|page| page.defines.iter().map(|term| (term.id.clone(), term.aliases.clone())));
        let own = self
            .pages
            .values()
            .filter(|page| glossary::is_entry(&page.source))
            .map(|page| (glossary::id_of(&page.source), glossary::aliases(&page.frontmatter)));
        let aliases: HashMap<String, Vec<String>> = listed.chain(own).collect();
        let mut list: Vec<glossary::Entry> = entries
            .values()
            .map(|entry| glossary::Entry {
                aliases: Some(aliases.get(&entry.id).cloned().unwrap_or_default()),
                used_by: Some(usage.remove(entry.id.as_str()).unwrap_or_default()),
                ..entry.clone()
            })
            .collect();
        list.sort_by_key(|entry| entry.title.to_lowercase());
        list
    }

    pub fn navigation(&self) -> Navigation {
        nav::build(&self.published(), &self.options.base)
    }

    pub fn diagnostics(&self) -> &[Diagnostic] {
        &self.problems
    }

    pub fn page(&self, route: &str) -> Option<&Page> {
        self.routes.get(route).and_then(|s| self.pages.get(s))
    }

    /// The address of the page that a file is published as.
    pub fn route_of(&self, source: &str) -> Option<&str> {
        let route = self.pages.get(source)?.route.as_str();
        (self.routes.get(route)? == source).then_some(route)
    }

    /// Pages that own their route, in source order.
    fn published(&self) -> Vec<&Page> {
        let owns_route = |page: &&Page| self.routes.get(&page.route) == Some(&page.source);
        self.pages.par_iter().map(|(_, page)| page).filter(owns_route).collect()
    }

    /// Every glossary term as plain text, for the copies that agents read. A term without a route has no page.
    pub(crate) fn terms(&self) -> Vec<PlainTerm> {
        let mut terms = Vec::new();
        for page in self.published() {
            if glossary::is_entry(&page.source) {
                terms.push(PlainTerm {
                    title: page.title.clone(),
                    route: Some(page.route.clone()),
                    aliases: glossary::aliases(&page.frontmatter),
                    description: page.description.clone().or_else(|| page.excerpt.clone()),
                });
            }
            if glossary::is_home(&page.source) {
                terms.extend(page.defines.iter().map(|term| PlainTerm {
                    title: term.title.clone(),
                    route: None,
                    aliases: term.aliases.clone(),
                    description: Some(term.description.clone()),
                }));
            }
        }
        terms
    }

    pub fn pages(&self) -> Vec<&Page> {
        self.published()
    }

    /// The pages in these places of `pages`, with the place of each. Finding out which pages are published takes long on a large site, and
    /// a build asks for a few pages at a time.
    pub fn pages_at(&self, places: Vec<usize>) -> impl Iterator<Item = (usize, &Page)> {
        let order = self
            .order
            .get_or_init(|| self.published().into_iter().map(|page| page.source.clone()).collect());
        let places = places.into_iter();
        places.filter_map(|place| Some((place, self.pages.get(order.get(place)?)?)))
    }

    /// Every page with a date, the newest first. Empty on a site that lists them nowhere.
    pub fn posts(&self) -> &[posts::Post] {
        &self.posts
    }

    /// Whether a code block shows what TypeScript knows about it.
    pub fn shows_types(&self) -> bool {
        let is_typed = |component: &markdown::Component| component.props.contains_key(code::HIDDEN);
        self.pages().iter().any(|page| page.body.has(&is_typed))
    }

    /// Files to publish: everything except what only drafts use.
    pub fn assets(&self) -> Vec<&str> {
        let mut hidden: HashSet<&str> = self.drafts.iter().flat_map(Page::asset_links).collect();
        if !hidden.is_empty() {
            for asset in self.pages.values().flat_map(Page::asset_links) {
                hidden.remove(asset);
            }
        }
        let outside: BTreeSet<&str> = self
            .pages
            .values()
            .flat_map(Page::asset_links)
            .filter(|asset| asset.starts_with(project::OUTSIDE))
            .collect();
        self.assets
            .iter()
            .map(String::as_str)
            .chain(outside)
            .filter(|a| !hidden.contains(a) && !self.options.content.falls_back(a) && !self.reference.is_private(a))
            .collect()
    }

    /// Files of the original that pages of this translation use, which the original has to publish.
    pub fn original_assets(&self) -> Vec<&str> {
        let used: HashSet<&str> = self.pages.values().flat_map(Page::asset_links).collect();
        let content = &self.options.content;
        used.into_iter().filter(|asset| content.falls_back(asset)).collect()
    }

    /// Files that no page mentions, so they are probably notes or design sources.
    pub fn unused_assets(&self) -> Vec<&str> {
        let used: HashSet<&str> = self.pages.values().flat_map(Page::asset_links).collect();
        let candidates: Vec<&str> = self
            .assets()
            .into_iter()
            .filter(|asset| !asset.starts_with(route::PUBLIC) && !used.contains(asset))
            .collect();
        if candidates.is_empty() {
            return candidates;
        }
        let Ok((sources, _)) = self.scan() else {
            return Vec::new();
        };
        let name_of = |asset: &str| asset.rsplit('/').next().unwrap_or(asset).to_string();
        let names: Vec<String> = candidates
            .iter()
            .map(|asset| name_of(asset))
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        // All names in one pass, because a large folder has thousands of files and thousands of pages.
        let Ok(search) = aho_corasick::AhoCorasick::new(&names) else {
            return Vec::new();
        };
        let mentioned: HashSet<&str> = sources
            .par_iter()
            .filter_map(|source| std::fs::read_to_string(self.options.content.path(source)).ok())
            .flat_map_iter(|text| {
                let text = links::decode(&text);
                let found: HashSet<usize> = search
                    .find_overlapping_iter(&*text)
                    .map(|found| found.pattern().as_usize())
                    .collect();
                found.into_iter().map(|at| names[at].as_str())
            })
            .collect();
        candidates
            .into_iter()
            .filter(|asset| !mentioned.contains(name_of(asset).as_str()))
            .collect()
    }

    /// Old addresses from `redirectFrom`, each with the page that replaced it.
    pub fn redirects(&self) -> Vec<Redirect<'_>> {
        self.published()
            .into_iter()
            .flat_map(|page| {
                let from: Vec<&str> = match page.frontmatter.get("redirectFrom") {
                    Some(Value::String(from)) => vec![from.as_str()],
                    Some(Value::Array(list)) => list.iter().filter_map(Value::as_str).collect(),
                    _ => Vec::new(),
                };
                from.into_iter().map(|from| Redirect {
                    from,
                    to: &page.route,
                    source: &page.source,
                })
            })
            .collect()
    }

    /// Every picture once, with the widths of all places that show it.
    pub fn images(&self) -> Vec<Image> {
        let mut all: BTreeMap<&str, Image> = BTreeMap::new();
        for image in self.pages.values().flat_map(|page| &page.images) {
            let known = all.entry(&image.source).or_insert_with(|| image.clone());
            if known.widths != image.widths {
                known.widths.extend(&image.widths);
                known.widths.sort_unstable();
                known.widths.dedup();
            }
        }
        all.into_values().collect()
    }

    pub fn export(&self, options: &export::ExportOptions) -> Vec<export::File> {
        export::files(self, options)
    }

    pub fn content(&self) -> &Content {
        &self.options.content
    }

    pub fn variables(&self) -> &Variables {
        &self.vars
    }

    pub fn source_page(&self, source: &str) -> Option<&Page> {
        self.pages.get(source)
    }

    pub fn base(&self) -> &str {
        &self.options.base
    }

    /// The text of a file in the content folder, or of a page made from an API description. A real file wins.
    pub fn read(&self, source: &str) -> Option<String> {
        let file = self.options.content.read(source).ok();
        file.or_else(|| Some(self.reference.page(source)?.text.clone()))
            .or_else(|| Some(self.archives.get(source)?.text.clone()))
    }

    fn parse_file(&self, source: &str) -> Option<Page> {
        if self.options.content.is_partial(source) || self.options.content.is_shadowed(source) {
            return None;
        }
        let file = self.options.content.read(source).ok();
        let generated = self.reference.page(source).filter(|_| file.is_none());
        let archive = self.archives.get(source).filter(|_| file.is_none());
        let text = file
            .or_else(|| generated.map(|page| page.text.clone()))
            .or_else(|| archive.map(|archive| archive.text.clone()))?;
        let options = page::PageOptions {
            base: &self.options.base,
            vars: &self.vars,
            glossary: &self.glossary,
            highlight: self.options.highlight,
            content: &self.options.content,
            code_links: &self.code_links,
            math: self.options.math.as_deref().or_else(|| math_of(source)),
            quotes: self.options.quotes,
            images: self.options.images,
            fields: self.options.fields.as_deref(),
            words: self.words(),
            is_generated: generated.is_some(),
        };
        let mut page = page::parse(source, &text, &options);
        marks::clean_page(&mut page);
        if !route::is_markdown(source) {
            page.diagnostics.iter_mut().for_each(|problem| problem.line = None);
        }
        if let Some(generated) = generated {
            page.fallback = self.options.content.falls_back(&generated.origin);
            page.origin = Some(generated.origin.clone());
        }
        if let Some(archive) = archive.filter(|_| generated.is_none()) {
            page.fallback = archive.fallback;
            page.blog = Some(archive.blog.clone());
            return Some(page);
        }
        self.set_history(&mut page);
        Some(page)
    }

    pub(crate) fn words(&self) -> &reference::Words {
        &self.options.api.words
    }

    fn set_history(&self, page: &mut Page) {
        let file = page.origin.as_ref().unwrap_or(&page.source);
        let original = self.original_history.get(file);
        let own = if page.fallback {
            original
        } else {
            self.history.get(file)
        };
        page.last_updated = own.map(|edits| edits.last);
        page.contributors = own.map(|edits| edits.authors.clone()).unwrap_or_default();
        let reviewed = page.frontmatter.get("reviewed").and_then(Value::as_str);
        let reviewed = reviewed.filter(|day| changelog::is_date(day));
        let is_reviewed = |last: i64| reviewed.is_some_and(|day| git::iso_date(last).as_str() <= day);
        page.original_updated = original
            .filter(|edits| !page.fallback && !is_reviewed(edits.last))
            .map(|edits| edits.last);
    }

    /// About how many pages the site gets, without reading files.
    pub fn page_files(&self) -> usize {
        let Ok((sources, assets)) = self.scan() else {
            return 0;
        };
        sources.len() + reference::expected_pages(&self.options.content, assets.iter())
    }

    fn scan(&self) -> std::io::Result<(Vec<String>, BTreeSet<String>)> {
        let files = self.options.content.files()?;
        let (sources, assets): (Vec<String>, Vec<String>) = files.into_iter().partition(|f| route::is_page(f));
        Ok((sources, assets.into_iter().collect()))
    }

    fn read_glossary(&mut self, sources: &[String]) {
        let mut sources: Vec<&String> = sources
            .iter()
            .filter(|source| {
                (glossary::is_entry(source) || glossary::is_home(source)) && !self.options.content.is_partial(source)
            })
            .collect();
        sources.sort();
        sources.dedup();
        let mut terms = Vec::new();
        let mut listed = Vec::new();
        for source in sources {
            let Ok(text) = self.options.content.read(source) else {
                continue;
            };
            let split = frontmatter::split(&text);
            if !self.options.drafts && split.data.get("draft") == Some(&Value::Bool(true)) {
                continue;
            }
            if glossary::is_home(source) {
                let defined = glossary::defined(&split.data);
                listed.extend(defined.into_iter().map(|term| glossary::Term::of_list(source, term)));
                continue;
            }
            let heading = || split.body.lines().find_map(|line| line.strip_prefix("# "));
            let title = split
                .text("title")
                .or_else(|| heading().map(|h| h.trim().to_string()))
                .unwrap_or_else(|| page::title_from_path(source));
            terms.push(glossary::Term::of_page(source, title, &split.data));
        }
        terms.append(&mut listed);
        (self.glossary, self.glossary_problems) = glossary::Index::build(terms.into_iter(), self.options.auto_terms);
    }

    fn read_variables(&self) -> Result<Variables, String> {
        match &self.options.variables {
            Some(path) => variables::read(path, &self.options.content),
            None => Ok(Variables::new()),
        }
    }
}

fn elapsed(started: Instant) -> f64 {
    started.elapsed().as_secs_f64() * 1000.0
}
