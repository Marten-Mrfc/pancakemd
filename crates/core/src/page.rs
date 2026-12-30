use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde::Serialize;
use serde_json::{Map, Value};

use crate::changelog;
use crate::code::links::CodeLinks;
use crate::content::Content;
use crate::diagnostic::Diagnostic;
use crate::foreign;
use crate::frontmatter;
use crate::glossary;
use crate::images::{self, Image};
use crate::inline::{Variables, reading_minutes};
use crate::links::{self, Link, Target};
use crate::markdown::{self, Context, Fragment, Heading};
use crate::math::Math;
use crate::posts::{Blog, Shown};
use crate::reference::Words;
use crate::translation::{self, Translation};
use crate::typography::{self, Quotes};
use crate::{nav, route};

const EXCERPT_CHARS: usize = 160;
/// The most text above `<!-- truncate -->` that a list of posts shows.
const LEAD_CHARS: usize = 600;
const CODE_LINES_PER_MINUTE: usize = 30;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub source: String,
    /// Path from the content folder, for the README of the project, which is not in it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    /// The API description this page was made from.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<String>,
    pub route: String,
    pub category: Option<String>,
    pub title: String,
    pub title_source: TitleSource,
    pub description: Option<String>,
    /// Start of the first paragraph as plain text, for pages without a description.
    pub excerpt: Option<String>,
    pub draft: bool,
    pub frontmatter: Map<String, Value>,
    pub headings: Vec<Heading>,
    #[serde(serialize_with = "crate::held::body")]
    pub body: Fragment,
    pub last_updated: Option<i64>,
    /// When the page that this one translates was last changed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub original_updated: Option<i64>,
    /// The page has no translation, so this is the original.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub fallback: bool,
    /// The language at the end of the file name.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    /// The text runs from right to left.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub rtl: bool,
    /// Names from the git history, the latest first.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub contributors: Vec<String>,
    /// Address of the RSS feed with the news of this page or folder.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub feed: Option<String>,
    pub reading: Reading,
    /// Glossary terms used on this page, each once.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub terms: Vec<glossary::Entry>,
    /// The whole glossary, only for pages that show it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub glossary: Option<Vec<glossary::Entry>>,
    /// The terms that the glossary page defines itself.
    #[serde(skip)]
    pub defines: Vec<glossary::Defined>,
    /// Which of the posts of the site this page can show, only for pages that list them.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub posts: Option<Shown>,
    /// For a page with a date in a blog, the pages of its tags and authors by `tag:` or `author:` and the name.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub post_links: BTreeMap<String, String>,
    /// The blog that a page about one tag or author was made for. Such a page has no file.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub blog: Option<Blog>,
    /// The blog that this page lists: its index page, and the pages without a file.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub listing: Option<Blog>,
    /// The blog that this post is in.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub post: Option<Blog>,
    /// The text above `<!-- truncate -->`, which lists of posts show.
    #[serde(skip)]
    pub lead: Option<String>,
    /// Title and description of the pages named by a `to` attribute, by address.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub references: BTreeMap<String, Reference>,
    /// The pages directly in a folder, by address of the folder, only for pages that list them.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub lists: BTreeMap<String, Vec<Reference>>,
    #[serde(skip)]
    pub images: Vec<Image>,
    /// The picture of a page with a date, for lists of posts.
    #[serde(skip)]
    pub picture: Option<Picture>,
    #[serde(skip)]
    pub links: Vec<Link>,
    #[serde(skip)]
    pub anchors: HashSet<String>,
    #[serde(skip)]
    pub uses: Uses,
    #[serde(skip)]
    pub summary: Option<Fragment>,
    #[serde(skip)]
    pub diagnostics: Vec<Diagnostic>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum TitleSource {
    Frontmatter,
    Heading,
    File,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Reference {
    pub href: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<Value>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Reading {
    pub words: usize,
    pub minutes: usize,
}

/// What a page was built from besides its own file.
#[derive(Debug, Default)]
pub struct Uses {
    pub vars: BTreeSet<String>,
    pub includes: BTreeSet<String>,
    pub terms: BTreeSet<String>,
    pub any_term: bool,
    pub references: BTreeMap<String, String>,
    pub glossary: bool,
    pub posts: bool,
    pub lists: BTreeSet<String>,
    /// Has `::posts` without options, so the page is the start of a blog.
    pub all_posts: bool,
}

pub struct PageOptions<'o> {
    pub base: &'o str,
    pub vars: &'o Variables,
    pub glossary: &'o glossary::Index,
    pub highlight: bool,
    pub content: &'o Content,
    pub code_links: &'o CodeLinks,
    pub math: Option<&'o Math>,
    pub quotes: Option<Quotes>,
    pub images: bool,
    pub fields: Option<&'o [String]>,
    pub words: &'o Words,
    /// The page is made from an API description.
    pub is_generated: bool,
}

/// Whether the text has names such as `store.$state`. The `$` is not the start of a formula there.
fn has_dollar_names(text: &str) -> bool {
    text.split(".$")
        .skip(1)
        .any(|rest| rest.starts_with(|c: char| c.is_ascii_alphabetic()))
}

pub fn parse(source: &str, text: &str, options: &PageOptions) -> Page {
    let split = frontmatter::split(text);
    let written_title = split.text("title");
    let project = options.content.project.as_ref();
    let is_loose = project.is_some_and(|project| project.is_loose);
    let original = options
        .content
        .fallback
        .as_ref()
        .filter(|_| options.content.falls_back(source));
    let quotes = options
        .quotes
        .map(|own| original.map_or(own, |fallback| Quotes::of(&fallback.language)));
    let ctx = Context {
        source,
        base: options.base,
        vars: options.vars,
        glossary: options.glossary,
        highlight: options.highlight,
        code_links: options.code_links,
        math: options.math.filter(|_| !is_loose || !has_dollar_names(split.body)),
        quotes,
        route: &route::route_for(source),
        mdx: source.ends_with(".mdx"),
        content: options.content,
        words: options.words,
        images: options.images,
        title: written_title.as_deref().filter(|_| !is_loose),
        first_line: split.first_line,
        only_formatting: options.is_generated,
        marks_terms: options.glossary.is_auto() && split.data.get("autoTerms") != Some(&Value::Bool(false)),
    };
    let is_changelog = changelog::is_changelog(source) && split.data.get("changelog") != Some(&Value::Bool(false));
    let releases = is_changelog.then(|| changelog::convert(split.body, true)).flatten();
    let (mut body, mut found) =
        markdown::convert(&with_truncate_comment(releases.as_deref().unwrap_or(split.body)), &ctx);
    if is_loose {
        foreign::mend_anchors(&mut body, &mut found);
    }
    let mut diagnostics: Vec<Diagnostic> = split
        .check(options.fields)
        .into_iter()
        .filter(|d| !is_loose || !matches!(d.code, "frontmatter/unknown" | "frontmatter/type"))
        .map(|d| d.file(source))
        .collect();
    let written = split.text("description");
    let inline = markdown::Context {
        marks_terms: false,
        ..ctx
    };
    let summary = written.as_deref().filter(|_| glossary::is_entry(source)).map(|text| {
        let (summary, extra) = markdown::convert_inline(text, &inline);
        found.links.extend(extra.links);
        found.diagnostics.extend(extra.diagnostics);
        summary
    });
    let description = written.map(|text| without_marks(text, &inline));
    let seo_description = split.text("seoDescription").map(|text| without_marks(text, &inline));
    let mut defines = if glossary::is_home(source) {
        glossary::defined(&split.data)
    } else {
        Vec::new()
    };
    for term in &mut defines {
        let (summary, extra) = markdown::convert_inline(&term.description, &inline);
        found.links.extend(extra.links);
        found.diagnostics.extend(extra.diagnostics);
        term.summary = summary;
        term.description = without_marks(std::mem::take(&mut term.description), &inline);
    }
    let own = split.text("link").filter(|_| glossary::is_entry(source));
    for link in defines
        .iter()
        .filter_map(|term| term.link.as_deref())
        .chain(own.as_deref())
    {
        found
            .links
            .extend(links::resolve(link, source, options.base).target.map(|target| Link {
                target,
                raw: link.to_string(),
                file: source.to_string(),
                line: 0,
            }));
    }
    diagnostics.append(&mut found.diagnostics);
    let translation = is_loose
        .then(|| translation::of(&options.content.dir, source))
        .flatten();
    let mut data = split.data;
    let (written_title, heading) = match (written_title, found.title.take()) {
        (Some(title), Some(heading)) if is_loose && title.trim() != heading => {
            data.entry("seoTitle").or_insert(title.into());
            (None, Some(heading))
        }
        found => found,
    };
    let (title, title_source) = match (written_title, heading) {
        (Some(title), _) => {
            let polished = quotes.map(|quotes| typography::polish_text(&title, quotes));
            (polished.unwrap_or(title), TitleSource::Frontmatter)
        }
        (None, Some(title)) => (title, TitleSource::Heading),
        (None, None) => {
            let is_home = |is_loose| route::is_readme(source) || is_loose && route::is_index(source);
            let name = project.filter(|project| is_home(project.is_loose) && !source.contains('/'));
            let name = name.and_then(|project| project.name.clone());
            let title = || match &translation {
                Some(Translation { stem, name, .. }) => format!("{} ({name})", route::humanize(&format!("{stem}.md"))),
                None => title_from_path(source),
            };
            (name.unwrap_or_else(title), TitleSource::File)
        }
    };
    let lead = found.lead.as_deref().and_then(|lead| {
        let lead = lead.trim_start();
        shorten(lead.strip_prefix(title.as_str()).unwrap_or(lead), LEAD_CHARS)
    });
    if let Some(text) = seo_description.and_then(|text| shorten(&text, EXCERPT_CHARS)) {
        data.insert("seoDescription".into(), text.into());
    }
    if is_loose {
        drop_other_settings(&mut data);
    }
    date_from_name(source, &mut data);
    hide_unlisted(&mut data);
    let picture = data
        .get("image")
        .and_then(Value::as_str)
        .filter(|_| options.images && data.contains_key("date"))
        .and_then(|path| Picture::read(path, source, options, &mut found.images));
    Page {
        source: source.to_string(),
        file: options
            .content
            .project
            .as_ref()
            .filter(|_| options.content.is_front(source))
            .and_then(crate::project::Project::front_file),
        origin: None,
        route: route::route_for(source),
        category: category_of(source),
        title,
        title_source,
        description,
        excerpt: excerpt(&found.excerpt),
        draft: data.get("draft") == Some(&Value::Bool(true)),
        frontmatter: data,
        headings: found.headings,
        body,
        last_updated: None,
        original_updated: None,
        fallback: options.content.falls_back(source),
        language: translation.map(|translation| translation.code),
        rtl: found.runs_from_right,
        contributors: Vec::new(),
        feed: None,
        reading: Reading {
            words: found.words,
            minutes: reading_minutes(found.words) + found.code_lines / CODE_LINES_PER_MINUTE,
        },
        terms: Vec::new(),
        glossary: None,
        defines,
        posts: None,
        post_links: BTreeMap::new(),
        blog: None,
        listing: None,
        post: None,
        lead,
        references: BTreeMap::new(),
        lists: BTreeMap::new(),
        images: found.images,
        picture,
        links: found.links,
        anchors: found.anchors,
        uses: Uses {
            vars: found.vars,
            includes: found.includes,
            terms: found.terms,
            any_term: found.uses_terms,
            references: found.references,
            glossary: found.uses_glossary,
            posts: found.uses_posts,
            lists: found.lists,
            all_posts: found.lists_all_posts,
        },
        summary,
        diagnostics,
    }
}

/// A picture in all its sizes, for a component that draws it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Picture {
    pub srcset: String,
    pub width: u32,
    pub height: u32,
}

impl Picture {
    fn read(path: &str, source: &str, options: &PageOptions, images: &mut Vec<Image>) -> Option<Self> {
        let Some(Target::Asset(file)) = options.content.resolve(path, source, options.base).target else {
            return None;
        };
        let mut image = Image::read(options.content, &file)?;
        if image.width > images::THUMBNAIL {
            image.widths.insert(0, images::THUMBNAIL);
        }
        let picture = Picture {
            srcset: image.srcset(options.content.base_of(&file, options.base)),
            width: image.width,
            height: image.height,
        };
        images.push(image);
        Some(picture)
    }
}

impl Page {
    pub fn asset_links(&self) -> impl Iterator<Item = &str> {
        self.links.iter().filter_map(|link| match &link.target {
            Target::Asset(path) => Some(path.as_str()),
            _ => None,
        })
    }
}

pub fn category_of(source: &str) -> Option<String> {
    let (first, _) = source.split_once('/')?;
    Some(nav::category_id(first))
}

/// A description is shown as plain text in titles, lists and search engines, so its backticks and brackets go.
fn without_marks(text: String, ctx: &markdown::Context) -> String {
    if !text.contains(['`', '*', '[']) {
        return text;
    }
    let (_, found) = markdown::convert_inline(&text, ctx);
    match found.excerpt.trim() {
        "" => text,
        plain => plain.to_string(),
    }
}

/// MDX writes the marker as `{/* truncate */}`. It keeps its line, so messages still point at the right one.
fn with_truncate_comment(body: &str) -> Cow<'_, str> {
    if !body.contains("truncate */}") {
        return Cow::Borrowed(body);
    }
    let lines = body.split_inclusive('\n').map(|line| match line.trim() {
        "{/* truncate */}" => line.replacen(line.trim(), markdown::TRUNCATE, 1),
        _ => line.to_string(),
    });
    Cow::Owned(lines.collect())
}

/// A file or folder such as `2026-12-18-lamps` is a post of that day, unless the frontmatter says otherwise.
fn date_from_name(source: &str, data: &mut Map<String, Value>) {
    let mut names = route::stem(source).rsplit('/');
    let name = match names.next() {
        Some("index") => names.next(),
        name => name,
    };
    let date = name.and_then(|name| route::dated(name)).map(|(date, _)| date);
    if let Some(date) = date.filter(|_| !data.contains_key("date")) {
        data.insert("date".into(), date.into());
    }
}

/// `unlisted: true` keeps a page at its address and out of every list, unless a field says otherwise.
/// Layouts have other names in other tools. Just the Docs has a field for pages that are not in the sidebar.
fn drop_other_settings(data: &mut Map<String, Value>) {
    let layout = data.get("layout").and_then(Value::as_str);
    if layout.is_some_and(|name| !["docs", "wide", "centered", "minimal", "home"].contains(&name)) {
        data.remove("layout");
    }
    if data.get("nav_exclude") == Some(&Value::Bool(true)) {
        data.entry("sidebar").or_insert(Value::Bool(false));
    }
}

fn hide_unlisted(data: &mut Map<String, Value>) {
    if data.get("unlisted") != Some(&Value::Bool(true)) {
        return;
    }
    for name in ["sidebar", "search", "llms", "sitemap"] {
        data.entry(name).or_insert(Value::Bool(false));
    }
    data.entry("noindex").or_insert(Value::Bool(true));
}

fn excerpt(text: &str) -> Option<String> {
    shorten(text, EXCERPT_CHARS)
}

fn shorten(text: &str, most: usize) -> Option<String> {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        return None;
    }
    let Some((limit, _)) = text.char_indices().nth(most) else {
        return Some(text);
    };
    let end = text[..limit].rfind(' ').unwrap_or(limit);
    Some(format!("{}…", text[..end].trim_end_matches([',', '.', ';', ':'])))
}

/// The home page is called "Home" and other index pages carry the name of their folder.
pub fn title_from_path(source: &str) -> String {
    if !route::is_index(source) {
        let name = route::stem(source.rsplit('/').next().unwrap_or(source));
        return route::humanize(route::dated(name).map_or(name, |(_, rest)| rest));
    }
    let folder = route::parent_dir(source).rsplit('/').next().unwrap_or_default();
    if folder.is_empty() {
        return "Home".into();
    }
    route::humanize(route::dated(folder).map_or(folder, |(_, name)| name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles_from_paths() {
        assert_eq!(title_from_path("index.md"), "Home");
        assert_eq!(title_from_path("docs/02-first-steps/index.mdx"), "First steps");
        assert_eq!(title_from_path("docs/01-getting-started.md"), "Getting started");
    }

    #[test]
    fn excerpts_end_at_a_word() {
        assert_eq!(excerpt("  Short \n text "), Some("Short text".into()));
        let long = excerpt(&"word ".repeat(60)).unwrap();
        assert!(long.ends_with("word…") && long.chars().count() <= 161);
        assert_eq!(excerpt(""), None);
    }
}
