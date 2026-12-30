//! Pages with a `date`, for the lists that `::posts` shows, and the pages about one tag or author that go with them.

use std::collections::{BTreeMap, HashMap, HashSet};

use rayon::prelude::*;
use serde::Serialize;
use serde_json::{Map, Value};

use crate::links::Target;
use crate::page::{Page, Picture};
use crate::reference::Words;
use crate::slug::theme_slug;
use crate::{feed, links, route};

/// Posts on one page of a blog, unless its index page says `postsPerPage`.
const PER_PAGE: u64 = 10;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Post {
    pub route: String,
    pub href: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    pub date: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub authors: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
    /// Smaller versions of the image, when it is a file of the site.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub picture: Option<Picture>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub draft: bool,
    /// Minutes it takes to read.
    pub minutes: usize,
    /// The pages of its tags and authors, by `tag:` or `author:` and the name as written.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub links: BTreeMap<String, String>,
}

/// The posts that a page gets. A large blog has hundreds of pages with a list, so the pages only name the posts.
#[derive(Debug, Clone, PartialEq)]
pub enum Shown {
    All,
    /// By their places in the list of the whole site.
    Some(Vec<usize>),
}

impl Serialize for Shown {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Shown::All => serializer.serialize_bool(true),
            Shown::Some(places) => places.serialize(serializer),
        }
    }
}

/// The page with `::posts` that starts a blog.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Blog {
    pub title: String,
    pub href: String,
}

/// A page that a blog gets without a file: about one tag or author, an overview, or an older part of the list.
#[derive(Debug, Clone, PartialEq)]
pub struct Archive {
    pub text: String,
    pub blog: Blog,
    pub fallback: bool,
    folder: String,
    view: View,
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum View {
    One(Kind, String),
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
enum Kind {
    Tag,
    Author,
}

impl Kind {
    fn name(self) -> &'static str {
        match self {
            Kind::Tag => "tag",
            Kind::Author => "author",
        }
    }

    fn folder(self) -> &'static str {
        match self {
            Kind::Tag => "tags",
            Kind::Author => "authors",
        }
    }

    fn title(self) -> &'static str {
        match self {
            Kind::Tag => "Tags",
            Kind::Author => "Authors",
        }
    }
}

/// The places in a list of posts, by the tags and authors of those posts.
pub struct ByName<'a> {
    posts: &'a [Post],
    places: HashMap<(Kind, String), Vec<usize>>,
}

impl<'a> ByName<'a> {
    pub fn new(posts: &'a [Post]) -> Self {
        let mut slugs: HashMap<&str, String> = HashMap::new();
        let mut places: HashMap<(Kind, String), Vec<usize>> = HashMap::new();
        for (place, post) in posts.iter().enumerate() {
            for (kind, name) in post.names() {
                let slug = slugs.entry(name).or_insert_with(|| theme_slug(name));
                let list = places.entry((kind, slug.clone())).or_default();
                if list.last() != Some(&place) {
                    list.push(place);
                }
            }
        }
        ByName { posts, places }
    }

    /// The posts on a page about one tag or author. Other pages pick their posts themselves.
    pub fn shown(&self, archive: &Archive) -> Shown {
        let View::One(kind, slug) = &archive.view else {
            return Shown::All;
        };
        let places = self.places.get(&(*kind, slug.clone())).into_iter().flatten().copied();
        Shown::Some(
            places
                .filter(|place| is_inside(&self.posts[*place].route, &archive.folder))
                .collect(),
        )
    }
}

impl Post {
    fn names(&self) -> impl Iterator<Item = (Kind, &str)> {
        let tags = self.tags.iter().map(|tag| (Kind::Tag, tag.as_str()));
        tags.chain(
            author_names(self.authors.as_ref())
                .into_iter()
                .map(|name| (Kind::Author, name)),
        )
    }
}

/// All pages with a date, the newest first.
pub fn list<'p>(pages: impl Iterator<Item = &'p Page>, base: &str) -> Vec<Post> {
    let pages: Vec<&Page> = pages.collect();
    let mut posts: Vec<Post> = pages.into_par_iter().filter_map(|page| post(page, base)).collect();
    posts.sort_by(|a, b| b.date.cmp(&a.date).then_with(|| a.title.cmp(&b.title)));
    posts
}

fn post(page: &Page, base: &str) -> Option<Post> {
    if page.frontmatter.get("unlisted") == Some(&Value::Bool(true)) {
        return None;
    }
    let image = page.frontmatter.get("image").and_then(Value::as_str);
    let authors = page
        .frontmatter
        .get("authors")
        .or_else(|| page.frontmatter.get("author"));
    Some(Post {
        route: page.route.clone(),
        href: route::with_base(base, &page.route),
        title: page.title.clone(),
        description: page
            .lead
            .clone()
            .or_else(|| page.description.clone())
            .or_else(|| page.excerpt.clone()),
        date: feed::page_date(page)?.to_string(),
        tags: tags(page.frontmatter.get("tags")),
        authors: authors.cloned(),
        image: image.map(|path| links::resolve(path, &page.source, base).href),
        picture: page.picture.clone(),
        draft: page.draft,
        minutes: page.reading.minutes,
        links: page.post_links.clone(),
    })
}

/// Whether lists of posts say the same about both versions of a page. A list itself never counts as the same.
pub fn is_same(old: Option<&Page>, new: Option<&Page>) -> bool {
    let (Some(old), Some(new)) = (old, new) else {
        return false;
    };
    let shown = |page| {
        let links = BTreeMap::new();
        post(page, "").map(|post| Post { links, ..post })
    };
    !old.uses.posts && !new.uses.posts && shown(old) == shown(new)
}

fn is_inside(route: &str, folder: &str) -> bool {
    route != folder && route.starts_with(folder)
}

/// What the site says about authors and tags, and the words for the titles of the pages that have no file.
pub struct About<'a> {
    pub names: BTreeMap<String, String>,
    pub tags: BTreeMap<String, Tag>,
    pub words: &'a Words,
}

/// How a tag is shown, from `data/tags.yml`.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Tag {
    pub label: Option<String>,
    pub description: Option<String>,
}

/// Full names by key, from `data/authors.yml`.
pub fn full_names(content: &crate::Content) -> BTreeMap<String, String> {
    field_of(content, "authors", "name")
}

/// One text of each entry of a file in `data`, by the key of the entry.
pub fn field_of(content: &crate::Content, file: &str, field: &str) -> BTreeMap<String, String> {
    let text = |entry: &Value| Some(entry.get(field)?.as_str()?.to_string());
    let entries = data(content, file).into_iter();
    entries.filter_map(|(key, entry)| Some((key, text(&entry)?))).collect()
}

impl<'a> About<'a> {
    pub fn read(content: &crate::Content, words: &'a Words) -> Self {
        let text = |author: &Value, field: &str| Some(author.get(field)?.as_str()?.to_string());
        let names = full_names(content);
        let tags = data(content, "tags").into_iter().map(|(key, tag)| {
            let about = Tag {
                label: text(&tag, "label"),
                description: text(&tag, "description"),
            };
            (theme_slug(&key), about)
        });
        About {
            names,
            tags: tags.collect(),
            words,
        }
    }
}

/// Whether a file says something about tags or authors, which have pages of their own.
pub fn is_about(source: &str) -> bool {
    let name = source.strip_prefix("data/").and_then(|name| name.split_once('.'));
    matches!(name, Some(("authors" | "tags", "yml" | "yaml" | "json")))
}

fn data(content: &crate::Content, name: &str) -> Map<String, Value> {
    let files = ["yml", "yaml", "json"].map(|end| format!("data/{name}.{end}"));
    let text = files.iter().find_map(|file| content.read(file).ok());
    text.and_then(|text| serde_norway::from_str(&text).ok())
        .unwrap_or_default()
}

/// Every page that the blogs get without a file, by the file it would have. A blog is an index page with `::posts`
/// and no options.
pub fn archives<'p>(
    pages: impl Iterator<Item = &'p Page> + Clone,
    about: &About,
    base: &str,
) -> BTreeMap<String, Archive> {
    let mut archives = BTreeMap::new();
    let blogs: Vec<&Page> = pages.clone().filter(|page| is_blog(page)).collect();
    if blogs.is_empty() {
        return archives;
    }
    let posts = list(pages.clone(), base);
    for blog in blogs {
        let folder = match route::parent_dir(&blog.source) {
            "" => String::new(),
            parent => format!("{parent}/"),
        };
        let inside: Vec<&Post> = posts
            .iter()
            .filter(|post| is_inside(&post.route, &blog.route))
            .collect();
        if inside.is_empty() {
            continue;
        }
        let here = self::blog(blog, base);
        let mut add = |file: String, view: View, text: String| {
            archives.entry(format!("{folder}{file}")).or_insert_with(|| Archive {
                text,
                blog: here.clone(),
                fallback: blog.fallback,
                folder: blog.route.clone(),
                view,
            });
        };
        let from = &blog.route;
        let view = |title: &str, name: &str| made(title, None, &format!("from=\"{from}\" view=\"{name}\""));
        add(
            "archive.md".into(),
            View::All,
            view(about.words.say("Archive"), "archive"),
        );
        for kind in [Kind::Tag, Kind::Author] {
            if inside.iter().any(|post| post.names().any(|own| own.0 == kind)) {
                let text = view(about.words.say(kind.title()), kind.folder());
                add(format!("{}/index.md", kind.folder()), View::All, text);
            }
        }
        let per = per_page(blog);
        let count = if per == 0 {
            1
        } else {
            (inside.len() as u64).div_ceil(per)
        };
        for number in 2..=count {
            let title = format!("{} ({number})", blog.title);
            let list = format!("from=\"{from}\" page={number} per={per}");
            add(format!("page/{number}.md"), View::All, made(&title, None, &list));
        }
        let mut seen = HashSet::new();
        for (kind, name) in inside.iter().flat_map(|post| post.names()) {
            if !seen.insert((kind, name)) {
                continue;
            }
            let slug = theme_slug(name);
            if slug.is_empty() || slug == "index" {
                continue;
            }
            let tag = about.tags.get(&slug).filter(|_| kind == Kind::Tag);
            let known = match kind {
                Kind::Tag => tag.and_then(|tag| tag.label.as_ref()),
                Kind::Author => about.names.get(name),
            };
            let written = name.replace(['"', '\n'], " ");
            let list = format!("from=\"{from}\" {}=\"{written}\"", kind.name());
            let description = tag.and_then(|tag| tag.description.as_deref());
            let text = made(known.map_or(name, String::as_str), description, &list);
            add(format!("{}/{slug}.md", kind.folder()), View::One(kind, slug), text);
        }
    }
    let taken: HashSet<&str> = pages.map(|page| page.route.as_str()).collect();
    archives.retain(|source, _| !taken.contains(route::route_for(source).as_str()));
    archives
}

/// How many posts a page of the blog shows. 0 shows all of them.
fn per_page(blog: &Page) -> u64 {
    match blog.frontmatter.get("postsPerPage") {
        Some(Value::Bool(false)) => 0,
        value => value.and_then(Value::as_u64).unwrap_or(PER_PAGE),
    }
}

pub fn is_blog(page: &Page) -> bool {
    page.uses.all_posts && route::is_index(&page.source)
}

fn made(title: &str, description: Option<&str>, list: &str) -> String {
    let description = description.map(|text| format!("\ndescription: {}", Value::from(text)));
    let description = description.unwrap_or_default();
    let title = Value::from(title);
    let frontmatter = format!("title: {title}{description}\nsidebar: false\nsearch: false\nllms: false");
    format!("---\n{frontmatter}\n---\n\n::posts{{{list}}}\n")
}

pub fn blog(page: &Page, base: &str) -> Blog {
    Blog {
        title: page.title.clone(),
        href: route::with_base(base, &page.route),
    }
}

/// The innermost blog around a page, when the page is a post. The blogs are with the address of their start page.
pub fn around(page: &Page, blogs: &[(String, Blog)], base: &str) -> Option<Blog> {
    post(page, base)?;
    let inside = blogs.iter().filter(|(route, _)| is_inside(&page.route, route));
    inside
        .max_by_key(|(route, _)| route.len())
        .map(|(_, blog)| blog.clone())
}

/// Addresses for the tags and authors of a post, in the innermost blog around it.
pub fn links(page: &Page, blogs: &[(String, Blog)], base: &str) -> BTreeMap<String, String> {
    let around = blogs
        .iter()
        .map(|(route, _)| route)
        .filter(|blog| is_inside(&page.route, blog));
    let Some(blog) = around.max_by_key(|blog| blog.len()) else {
        return BTreeMap::new();
    };
    let Some(post) = post(page, base) else {
        return BTreeMap::new();
    };
    let links = post.names().filter_map(|(kind, name)| {
        let slug = Some(theme_slug(name)).filter(|slug| !slug.is_empty() && slug != "index")?;
        let route = format!("{blog}{}/{slug}/", kind.folder());
        Some((format!("{}:{name}", kind.name()), route::with_base(base, &route)))
    });
    links.collect()
}

/// The address that the posts of a list start with: `from`, or the folder of the page itself.
pub fn folder(from: Option<&str>, source: &str, base: &str) -> String {
    match links::resolve(from.unwrap_or("./index.md"), source, base).target {
        Some(Target::Page { route, .. }) => route,
        _ => "/".into(),
    }
}

/// The same list as Markdown links.
pub fn markdown(posts: &[Post], props: &Map<String, Value>, from: &str, link: impl Fn(&str) -> String) -> String {
    let text = |name: &str| props.get(name).and_then(Value::as_str);
    let limit = props
        .get("limit")
        .and_then(|limit| limit.to_string().trim_matches('"').parse().ok())
        .unwrap_or(usize::MAX);
    let shown = posts.iter().filter(|post| {
        let has = |wanted: Kind| {
            let is_same = |name: &str| {
                post.names()
                    .any(|own| own.0 == wanted && theme_slug(own.1) == theme_slug(name))
            };
            text(wanted.name()).is_none_or(is_same)
        };
        is_inside(&post.route, from) && has(Kind::Tag) && has(Kind::Author)
    });
    let lines = shown.take(limit).map(|post| {
        let about = post.description.as_deref().map(|text| format!(": {text}"));
        let about = about.unwrap_or_default();
        format!("- [{}]({}) ({}){about}", post.title, link(&post.route), post.date)
    });
    lines.collect::<Vec<_>>().join("\n")
}

pub fn tags(value: Option<&Value>) -> Vec<String> {
    let names: Vec<&str> = match value {
        Some(Value::Array(items)) => items.iter().filter_map(Value::as_str).collect(),
        Some(Value::String(text)) => text.split(',').collect(),
        _ => Vec::new(),
    };
    let names = names.into_iter().map(str::trim).filter(|name| !name.is_empty());
    names.map(str::to_string).collect()
}

fn author_name(author: &Value) -> Option<&str> {
    author.as_str().or_else(|| author.get("name")?.as_str())
}

/// Keys or names, or the names of authors that the post describes itself.
pub fn author_names(value: Option<&Value>) -> Vec<&str> {
    let names: Vec<&str> = match value {
        Some(Value::Array(items)) => items.iter().filter_map(author_name).collect(),
        Some(Value::String(text)) => text.split(',').collect(),
        Some(author) => author_name(author).into_iter().collect(),
        None => Vec::new(),
    };
    names
        .into_iter()
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn authors_are_keys_names_or_objects() {
        let names = |value: Value| author_names(Some(&value)).join("|");
        assert_eq!(names("ada, Bo B".into()), "ada|Bo B");
        assert_eq!(names(serde_json::json!(["ada", { "name": "Cy" }, 3])), "ada|Cy");
        assert_eq!(names(serde_json::json!({ "name": "Cy" })), "Cy");
    }
}
