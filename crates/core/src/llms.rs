//! The files for agents: a `.md` copy of every page, `llms.txt` and `llms-full.txt`.

use std::borrow::Cow;
use std::collections::BTreeMap;
use std::fmt::Write;

use rayon::prelude::*;
use serde_json::{Map, Value};

use crate::export::{ExportOptions, File, Order, absolute, flag, is_category_index, listed, markdown_path, order_of};
use crate::links::Target;
use crate::page::{Page, TitleSource};
use crate::plain::{self, Host, Plain};
use crate::reference::options::Options;
use crate::slug::theme_slug;
use crate::{Engine, feed, frontmatter, glossary, posts};

/// Above this many pages, `llms.txt` lists the categories and each category gets its own file.
const SPLIT_ABOVE: usize = 200;
/// Assistants read about this much of one file, so a longer list is split too.
const LONGEST_LIST: usize = 50_000;
/// Files about the whole site, and about each category of a large one.
pub const NAMES: [&str; 2] = ["llms.txt", "llms-full.txt"];

/// The Markdown of one page. The head says what the page is, the body is its text.
struct Copy {
    path: String,
    head: String,
    body: String,
}

pub fn files(engine: &Engine, pages: &[&Page], options: &ExportOptions, order: &Order) -> Vec<File> {
    let site = Site::new(engine, pages, options, order);
    let copies: Vec<Copy> = pages.par_iter().filter_map(|page| site.copy(page)).collect();
    let mut out = vec![("llms-full.txt".into(), full(&copies))];
    let groups = by_category(pages);
    let whole = (pages.len() <= SPLIT_ABOVE)
        .then(|| site.index())
        .filter(|index| index.len() <= LONGEST_LIST);
    if whole.is_some() || groups.len() < 2 {
        out.push(("llms.txt".into(), whole.unwrap_or_else(|| site.index())));
    } else {
        out.push(("llms.txt".into(), site.index_of_categories(&groups)));
        for group in groups {
            let Some(category) = &group[0].category else { continue };
            let prefix = format!("{category}/");
            let own = copies.iter().filter(|copy| copy.path.starts_with(&prefix));
            out.push((format!("{category}/llms.txt"), site.category(&group)));
            out.push((format!("{category}/llms-full.txt"), full(own)));
        }
    }
    let pointer = site.pointer();
    out.par_extend(copies.into_par_iter().map(|copy| copy.into_file(&pointer)));
    out
}

/// Only the Markdown copy with this name.
pub fn file(engine: &Engine, name: &str, options: &ExportOptions) -> Option<File> {
    let path = name.strip_suffix(".md")?;
    let folder = path
        .strip_suffix("index")
        .filter(|rest| rest.is_empty() || rest.ends_with('/'));
    let at = |path: &str| engine.page(&format!("/{path}/").replace("//", "/"));
    let mut pages = [Some(path), folder].into_iter().flatten().filter_map(at);
    let page =
        pages.find(|page| options.markdown && listed(page) && flag(page, "llms") && markdown_path(page) == name)?;
    let order = order_of(options);
    let site = Site::new(engine, &[], options, &order);
    Some(site.copy(page)?.into_file(&site.pointer()))
}

struct Site<'s> {
    engine: &'s Engine,
    options: &'s ExportOptions,
    order: &'s Order<'s>,
    pages: &'s [&'s Page],
    /// Full names and titles of authors by key, and labels of tags, as the posts show them.
    names: BTreeMap<String, String>,
    titles: BTreeMap<String, String>,
    labels: BTreeMap<String, String>,
}

impl Copy {
    fn into_file(self, pointer: &str) -> File {
        let mut text = [self.head.as_str(), pointer, &self.body].concat();
        text.truncate(text.trim_end().len());
        text.push('\n');
        (self.path, text)
    }
}

impl<'s> Site<'s> {
    fn new(engine: &'s Engine, pages: &'s [&'s Page], options: &'s ExportOptions, order: &'s Order<'s>) -> Self {
        let labels = posts::field_of(engine.content(), "tags", "label").into_iter();
        Site {
            names: posts::full_names(engine.content()),
            titles: posts::field_of(engine.content(), "authors", "title"),
            labels: labels.map(|(key, label)| (theme_slug(&key), label)).collect(),
            engine,
            options,
            order,
            pages,
        }
    }
}

impl Site<'_> {
    fn pointer(&self) -> String {
        format!(
            "All pages of this documentation: [llms.txt]({})\n\n",
            self.url("llms.txt")
        )
    }

    fn url(&self, path: &str) -> String {
        absolute(self.options.site.as_deref(), self.engine.base(), path)
    }

    fn copy(&self, page: &Page) -> Option<Copy> {
        let text = self.engine.read(&page.source)?;
        let mut body = plain::to_markdown(
            frontmatter::body(&text),
            &Plain {
                source: &page.source,
                vars: Cow::Borrowed(self.engine.variables()),
                host: self,
                included: Vec::new(),
            },
        );
        let has_own_title = page.title_source == TitleSource::Heading;
        let own_title = has_own_title.then(|| body.lines().find(|line| line.starts_with("# ")));
        if let Some(line) = own_title.flatten() {
            body = body.replacen(line, "", 1).trim_start().to_string();
        }
        let mut head = format!("# {}\n\n", page.title);
        if let Some(description) = &page.description {
            let _ = write!(head, "> {}\n\n", one_line(description));
        }
        if let Some(note) = &self.options.note {
            let _ = write!(head, "**{note}**\n\n");
        }
        for fact in self.facts(page) {
            let _ = write!(head, "{fact}\n\n");
        }
        Some(Copy {
            path: markdown_path(page),
            head,
            body,
        })
    }

    /// What the page shows around its text: when a post is from and by whom, and other names of a term.
    fn facts(&self, page: &Page) -> Vec<String> {
        let mut facts = Vec::new();
        if let Some(date) = feed::page_date(page) {
            let authors = page
                .frontmatter
                .get("authors")
                .or_else(|| page.frontmatter.get("author"));
            let names: Vec<String> = posts::author_names(authors)
                .into_iter()
                .map(|key| {
                    let name = self.names.get(key).map_or(key, String::as_str);
                    let title = self.titles.get(key).map(|title| format!(" ({title})"));
                    format!("{name}{}", title.unwrap_or_default())
                })
                .collect();
            let mut line = format!("Published {date}");
            if !names.is_empty() {
                let _ = write!(line, " by {}", names.join(", "));
            }
            let tags = posts::tags(page.frontmatter.get("tags"));
            if !tags.is_empty() {
                let shown: Vec<&str> = tags
                    .iter()
                    .map(|tag| self.labels.get(&theme_slug(tag)).unwrap_or(tag).as_str())
                    .collect();
                let _ = write!(line, ". Tags: {}", shown.join(", "));
            }
            facts.push(line);
        }
        let aliases = glossary::aliases(&page.frontmatter);
        if glossary::is_entry(&page.source) && !aliases.is_empty() {
            facts.push(format!("Also called: {}", aliases.join(", ")));
        }
        facts
    }

    fn intro(&self, title: &str, description: Option<&str>) -> String {
        let mut out = format!("# {title}\n\n");
        if let Some(description) = description {
            let _ = write!(out, "> {}\n\n", one_line(description));
        }
        out
    }

    /// Pages next to the folders belong to the site itself.
    fn heading<'t>(&'t self, category: Option<&'t str>) -> &'t str {
        let Some(category) = category else {
            return &self.options.title;
        };
        let mut pages = self.pages.iter();
        let index = pages.find(|page| page.category.as_deref() == Some(category) && is_category_index(page));
        index.map_or(category, |page| page.title.as_str())
    }

    /// Which version this is, and where the other versions and languages are.
    fn about(&self, out: &mut String) {
        if let Some(note) = &self.options.note {
            let _ = write!(out, "\n**{note}**\n");
        }
        if self.options.others.is_empty() {
            return;
        }
        out.push_str("\nThe same documentation in other versions and languages:\n\n");
        for (label, base) in &self.options.others {
            let url = absolute(self.options.site.as_deref(), base, "llms.txt");
            let _ = writeln!(out, "- [{label}]({url})");
        }
    }

    fn index(&self) -> String {
        let mut out = self.intro(&self.options.title, self.options.description.as_deref());
        let _ = writeln!(
            out,
            "The links below are Markdown. [All pages in one file]({})",
            self.url("llms-full.txt")
        );
        self.about(&mut out);
        for (i, group) in self.pages.chunk_by(|a, b| a.category == b.category).enumerate() {
            let category = group[0].category.as_deref();
            if i > 0 || category.is_some() {
                let _ = write!(out, "\n## {}\n", self.heading(category));
            }
            out.push('\n');
            self.list(&mut out, group);
        }
        out
    }

    fn index_of_categories(&self, groups: &[Vec<&Page>]) -> String {
        let mut out = self.intro(&self.options.title, self.options.description.as_deref());
        self.about(&mut out);
        for (i, group) in groups.iter().enumerate() {
            let category = group[0].category.as_deref();
            let title = self.heading(category);
            if i > 0 || category.is_some() {
                let _ = write!(out, "\n## {title}\n\n");
            }
            let Some(category) = category else {
                self.list(&mut out, group);
                continue;
            };
            let count = group.len();
            if let Some(description) = group.iter().find(|p| is_category_index(p)).and_then(|p| describe(p)) {
                let _ = write!(out, "{}\n\n", one_line(description));
            }
            let index = self.url(&format!("{category}/llms.txt"));
            let full = self.url(&format!("{category}/llms-full.txt"));
            let _ = writeln!(
                out,
                "- [{title}: list of {count} pages]({index})\n- [{title}: all text]({full})"
            );
        }
        out
    }

    fn category(&self, group: &[&Page]) -> String {
        let index = group.iter().find(|p| is_category_index(p));
        let title = format!("{}: {}", self.options.title, self.heading(group[0].category.as_deref()));
        let mut out = self.intro(&title, index.and_then(|p| describe(p)));
        self.list(&mut out, group);
        out
    }

    fn list(&self, out: &mut String, pages: &[&Page]) {
        for page in pages.iter().filter(|page| !page.fallback) {
            let url = self.url(&markdown_path(page));
            let _ = write!(out, "- [{}]({url})", page.title);
            if let Some(description) = describe(page) {
                let _ = write!(out, ": {}", one_line(description));
            }
            out.push('\n');
        }
    }
}

impl Host for Site<'_> {
    fn link(&self, source: &str, url: &str) -> String {
        let tail = url.find(['?', '#']).map_or("", |i| &url[i..]);
        match self.engine.content().resolve(url, source, self.engine.base()).target {
            Some(Target::Asset(path)) => format!("{}{tail}", self.url(&path)),
            Some(Target::Page { route, .. }) => match self.engine.page(&route) {
                Some(page) if listed(page) && flag(page, "llms") => {
                    format!("{}{tail}", self.url(&markdown_path(page)))
                }
                _ => format!("{}{tail}", self.url(&route)),
            },
            _ => url.to_string(),
        }
    }

    fn page(&self, source: &str, url: &str) -> Option<(&str, Option<&str>)> {
        let Some(Target::Page { route, .. }) = self.engine.content().resolve(url, source, self.engine.base()).target
        else {
            return None;
        };
        self.engine
            .page(&route)
            .map(|page| (page.title.as_str(), describe(page)))
    }

    fn read(&self, path: &str) -> Option<String> {
        crate::code::files::read(self.engine.content(), path)
    }

    fn part(&self, path: &str) -> Option<String> {
        self.engine.content().part(path)
    }

    fn options(&self, source: &str, props: &Map<String, Value>) -> Option<String> {
        let options = Options::read(props, source)?;
        options
            .list(self.engine.content(), self.engine.words(), &mut Vec::new())
            .ok()
    }

    fn pages(&self, source: &str, props: &Map<String, Value>) -> Option<String> {
        let from = props.get("from").and_then(Value::as_str);
        let folder = posts::folder(from, source, self.engine.base());
        let mut pages = self.engine.below(&folder);
        pages.sort_by_key(|page| self.order.get(page.href.as_str()).copied().unwrap_or(usize::MAX));
        let lines = pages.into_iter().map(|page| {
            let link = self.link(source, &absolute(None, "/", &page.href));
            let about = page.description.map(|text| format!(": {text}")).unwrap_or_default();
            format!("- [{}]({link}){about}", page.title)
        });
        Some(lines.collect::<Vec<_>>().join("\n"))
    }

    fn glossary(&self, source: &str) -> Option<String> {
        let mut terms = self.engine.terms();
        terms.sort_by_key(|term| term.title.to_lowercase());
        let lines = terms.into_iter().map(|term| {
            let name = match &term.route {
                Some(route) => format!(
                    "[{}]({})",
                    term.title,
                    self.link(source, &absolute(None, self.engine.base(), route))
                ),
                None => term.title,
            };
            let also = match term.aliases.is_empty() {
                true => String::new(),
                false => format!(" (also {})", term.aliases.join(", ")),
            };
            let about = match term.description {
                Some(text) => format!(": {}", one_line(&text)),
                None => String::new(),
            };
            format!("- **{name}**{also}{about}")
        });
        Some(lines.collect::<Vec<_>>().join("\n"))
    }

    fn posts(&self, source: &str, props: &Map<String, Value>) -> Option<String> {
        let from = props.get("from").and_then(Value::as_str);
        let folder = posts::folder(from, source, self.engine.base());
        let posts = posts::list(self.engine.published().into_iter(), self.engine.base());
        let link = |route: &str| self.link(source, &absolute(None, self.engine.base(), route));
        Some(posts::markdown(&posts, props, &folder, link))
    }
}

fn describe(page: &Page) -> Option<&str> {
    page.description.as_deref().or(page.excerpt.as_deref())
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// One group per category, also when `nav` puts pages of other folders in between.
fn by_category<'p>(pages: &[&'p Page]) -> Vec<Vec<&'p Page>> {
    let mut groups: Vec<Vec<&Page>> = Vec::new();
    for page in pages {
        match groups.iter_mut().find(|group| group[0].category == page.category) {
            Some(group) => group.push(page),
            None => groups.push(vec![page]),
        }
    }
    groups
}

fn full<'c>(copies: impl IntoIterator<Item = &'c Copy>) -> String {
    let mut out = String::new();
    for (i, copy) in copies.into_iter().enumerate() {
        if i > 0 {
            out.push_str("\n---\n\n");
        }
        let start = out.len();
        out.push_str(&copy.head);
        out.push_str(&copy.body);
        out.truncate(start + out[start..].trim_end().len());
        out.push('\n');
    }
    out
}
