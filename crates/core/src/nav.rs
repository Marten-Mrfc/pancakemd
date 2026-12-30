use std::cmp::Ordering;
use std::collections::{BTreeMap, BTreeSet};

use rayon::prelude::*;
use serde::ser::SerializeMap;
use serde::{Serialize, Serializer};
use serde_json::Value;

use crate::page::{Page, Reference};
use crate::{feed, posts, route, translation};

/// With fewer folders the names can be words, such as `it`.
const LANGUAGES_BESIDE: usize = 3;
/// Name of the only section of a site that has pages directly in the content folder.
const WHOLE_SITE: &str = ".";
const NOT_FOUND: &str = "/404/";

/// Frontmatter fields that change the navigation, besides the title.
const FIELDS: [&str; 8] = [
    "sidebar",
    "sidebarLabel",
    "badge",
    "icon",
    "order",
    "collapsed",
    "draft",
    "date",
];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum NavItem {
    Link {
        title: String,
        href: String,
        #[serde(flatten)]
        marks: Marks,
        #[serde(skip_serializing_if = "is_false")]
        draft: bool,
    },
    Group {
        label: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        href: Option<String>,
        #[serde(flatten)]
        marks: Marks,
        #[serde(skip_serializing_if = "is_false")]
        collapsed: bool,
        #[serde(skip_serializing_if = "is_false")]
        blog: bool,
        items: Vec<NavItem>,
    },
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Marks {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub icon: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub badge: Option<Value>,
}

/// Sidebar items per category, in the order the categories are shown.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Nav(pub Vec<(String, Vec<NavItem>)>);

impl Serialize for Nav {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = serializer.serialize_map(Some(self.0.len()))?;
        for (category, items) in &self.0 {
            map.serialize_entry(category, items)?;
        }
        map.end()
    }
}

/// The sidebars, and the links to them in the header. A site that is one section as a whole has none of those.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Navigation {
    pub sidebars: Nav,
    pub categories: Vec<Category>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Category {
    pub id: String,
    pub title: String,
    pub href: String,
    #[serde(flatten)]
    pub marks: Marks,
    #[serde(skip_serializing_if = "is_false")]
    pub blog: bool,
}

/// What a folder at the top is for. Without a number or `order`, readers get them in this order.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Kind {
    Written,
    Api,
    Blog,
}

#[derive(Default)]
struct Folder<'p> {
    index: Option<&'p Page>,
    pages: Vec<(&'p str, &'p Page)>,
    folders: BTreeMap<&'p str, Folder<'p>>,
    /// The language of the pages, when the folders beside it are languages too.
    language: Option<&'static str>,
}

impl<'p> Folder<'p> {
    fn kind(&self) -> Kind {
        match self.index {
            Some(page) if posts::is_blog(page) => Kind::Blog,
            _ if self.has_generated() => Kind::Api,
            _ => Kind::Written,
        }
    }

    /// Whether any page comes from an API description, because its first page can be written by hand.
    fn has_generated(&self) -> bool {
        let mut pages = self.index.iter().chain(self.pages.iter().map(|(_, page)| page));
        pages.any(|page| page.origin.is_some()) || self.folders.values().any(Folder::has_generated)
    }

    fn insert(&mut self, path: &'p str, page: &'p Page) {
        match path.split_once('/') {
            Some((folder, rest)) => self.folders.entry(folder).or_default().insert(rest, page),
            None if route::is_index(path) => self.index = Some(page),
            None => self.pages.push((path, page)),
        }
    }

    /// Folders such as `de/`, `fr/` and `ja/` beside each other have the name of their language.
    fn name_languages(&mut self) {
        let named = self.folders.keys().filter(|name| translation::name_of(name).is_some());
        let are_languages = named.count() >= LANGUAGES_BESIDE;
        for (name, folder) in &mut self.folders {
            folder.language = translation::name_of(name).filter(|_| are_languages);
            folder.name_languages();
        }
    }

    fn title(&self, name: &str) -> String {
        match (self.language, self.index) {
            (Some(language), _) => language.to_string(),
            (None, Some(page)) => label(page),
            (None, None) => route::humanize(name),
        }
    }

    /// Takes a page such as `install.md` beside the folder `install` as the page of that folder.
    fn pair_pages(&mut self) {
        for (name, folder) in &mut self.folders {
            folder.pair_pages();
            let pages = &mut self.pages;
            let beside = pages.iter().position(|(file, _)| route::stem(file) == *name);
            if let Some(index) = beside.filter(|_| folder.index.is_none()) {
                folder.index = Some(pages.remove(index).1);
            }
        }
    }
}

struct Rank<'p> {
    /// The name as it is on disk.
    file: &'p str,
    number: f64,
    date: Option<&'p str>,
    name: &'p str,
}

impl<'p> Rank<'p> {
    fn new(name: &'p str, page: Option<&'p Page>) -> Self {
        let (prefix, clean) = route::order_prefix(name);
        let order = || page?.frontmatter.get("order")?.as_f64();
        Rank {
            file: name,
            number: prefix.map(f64::from).or_else(order).unwrap_or(f64::INFINITY),
            date: page.and_then(feed::page_date),
            name: clean,
        }
    }

    fn compare(&self, other: &Self) -> Ordering {
        self.number
            .total_cmp(&other.number)
            .then_with(|| other.date.cmp(&self.date))
            .then_with(|| compare_names(self.name, other.name))
    }
}

/// Compares names the way people sort them: without case, and with `v2` before `v10`.
fn compare_names(a: &str, b: &str) -> Ordering {
    let (mut left, mut right) = (a, b);
    loop {
        let (Some(x), Some(y)) = (left.chars().next(), right.chars().next()) else {
            return left.len().cmp(&right.len()).then_with(|| a.cmp(b));
        };
        if x.is_ascii_digit() && y.is_ascii_digit() {
            let (m, rest_left) = take_number(left);
            let (n, rest_right) = take_number(right);
            if m != n {
                return m.len().cmp(&n.len()).then_with(|| m.cmp(n));
            }
            (left, right) = (rest_left, rest_right);
            continue;
        }
        let order = x.to_lowercase().cmp(y.to_lowercase());
        if order != Ordering::Equal {
            return order;
        }
        (left, right) = (&left[x.len_utf8()..], &right[y.len_utf8()..]);
    }
}

fn take_number(text: &str) -> (&str, &str) {
    let end = text.bytes().take_while(u8::is_ascii_digit).count();
    (text[..end].trim_start_matches('0'), &text[end..])
}

fn tree<'p>(pages: impl Iterator<Item = &'p Page>) -> Folder<'p> {
    let mut root = Folder::default();
    for page in pages {
        root.insert(&page.source, page);
    }
    root
}

fn sorted_categories<'t, 'p>(root: &'t Folder<'p>) -> Vec<(&'p str, &'t Folder<'p>)> {
    let folders = root.folders.iter();
    let mut ranked: Vec<_> = folders
        .map(|(name, folder)| (Rank::new(name, folder.index), folder.kind(), *name, folder))
        .collect();
    ranked.sort_by(|a, b| {
        let by_kind = || a.1.cmp(&b.1);
        a.0.number
            .total_cmp(&b.0.number)
            .then_with(by_kind)
            .then_with(|| a.0.compare(&b.0))
    });
    ranked.into_iter().map(|(_, _, name, folder)| (name, folder)).collect()
}

pub fn build(pages: &[&Page], base: &str) -> Navigation {
    let mut root = tree(pages.iter().copied());
    let is_flat = is_flat(&root);
    root.pair_pages();
    root.name_languages();
    if is_flat {
        return Navigation {
            sidebars: Nav(vec![(WHOLE_SITE.to_string(), flat_items(&root, base))]),
            categories: Vec::new(),
        };
    }
    let (categories, sidebars): (Vec<_>, Vec<_>) = sorted_categories(&root)
        .into_par_iter()
        .map(|(name, folder)| {
            let items = items(folder, base);
            (category(name, folder, &items, base), (category_id(name), items))
        })
        .unzip();
    Navigation {
        sidebars: Nav(sidebars),
        categories: categories.into_iter().flatten().collect(),
    }
}

fn category(name: &str, folder: &Folder, items: &[NavItem], base: &str) -> Option<Category> {
    let index = folder.index.filter(|page| shown(page));
    let href = index.map(|page| route::with_base(base, &page.route));
    Some(Category {
        id: category_id(name),
        title: folder.title(name),
        href: href.or_else(|| first_href(items))?,
        marks: folder.index.map(marks).unwrap_or_default(),
        blog: folder.kind() == Kind::Blog,
    })
}

/// Pages next to the folders, besides the home page and the page for wrong addresses, belong to no section. Such a site
/// is one section as a whole.
fn is_flat(root: &Folder) -> bool {
    let mut names = root.pages.iter().filter(|(_, page)| shown(page));
    names.any(|(_, page)| page.route != NOT_FOUND)
}

/// The home page, then the pages, then the folders. Numbers and `order` go before that.
fn flat_items(root: &Folder, base: &str) -> Vec<NavItem> {
    let is_landing = |page: &Page| page.frontmatter.get("layout").is_some_and(|layout| layout == "home");
    let home = root.index.filter(|page| shown(page) && !is_landing(page));
    let mut ranked = ranked(root, base);
    ranked
        .retain(|(_, item)| !matches!(item, NavItem::Link { href, .. } if *href == route::with_base(base, NOT_FOUND)));
    let kinds: BTreeMap<&str, Kind> = root
        .folders
        .iter()
        .map(|(name, folder)| (*name, folder.kind()))
        .collect();
    ranked.sort_by(|a, b| {
        let is_folder = |rank: &Rank| root.folders.contains_key(rank.file);
        let folders_last = || is_folder(&a.0).cmp(&is_folder(&b.0));
        let kind = |rank: &Rank| kinds.get(rank.file);
        let by_kind = || kind(&a.0).cmp(&kind(&b.0));
        a.0.number
            .total_cmp(&b.0.number)
            .then_with(folders_last)
            .then_with(by_kind)
            .then_with(|| a.0.compare(&b.0))
    });
    let items = ranked.into_iter().map(|(_, item)| item);
    home.map(|page| link(page, base)).into_iter().chain(items).collect()
}

/// The addresses of the first page of every section, in the order of the header.
pub fn first_pages<'p>(pages: impl Iterator<Item = &'p Page>) -> Vec<&'p str> {
    sorted_categories(&tree(pages))
        .into_iter()
        .filter_map(|(_, folder)| Some(folder.index?.route.as_str()))
        .collect()
}

/// The pages directly in the folder with this address, in the order of the sidebar. A folder in it counts as its index.
pub fn below<'p>(pages: impl Iterator<Item = &'p Page>, folder: &str, base: &str) -> Vec<Reference> {
    let depth = folder.split('/').filter(|part| !part.is_empty()).count();
    let mut root = Folder::default();
    for page in pages.filter(|page| page.route.starts_with(folder) && page.route != NOT_FOUND) {
        let rest = page.source.splitn(depth + 1, '/').nth(depth);
        root.insert(rest.unwrap_or(&page.source), page);
    }
    let pages = root.pages.iter().filter(|(_, page)| shown(page));
    let mut found: Vec<(Rank, Reference)> = pages
        .map(|(name, page)| (Rank::new(route::stem(name), Some(page)), reference(page, base)))
        .collect();
    for (name, child) in &root.folders {
        let listed = match child.index {
            Some(page) => shown(page).then(|| reference(page, base)),
            None => first_href(&items(child, base)).map(|href| Reference {
                href,
                title: route::humanize(name),
                ..Reference::default()
            }),
        };
        found.extend(listed.map(|listed| (Rank::new(name, child.index), listed)));
    }
    found.sort_by(|a, b| a.0.compare(&b.0));
    found.into_iter().map(|(_, listed)| listed).collect()
}

fn reference(page: &Page, base: &str) -> Reference {
    Reference {
        href: route::with_base(base, &page.route),
        title: page.title.clone(),
        description: page.description.clone().or_else(|| page.excerpt.clone()),
        icon: page.frontmatter.get("icon").cloned(),
    }
}

pub fn category_id(folder: &str) -> String {
    route::order_prefix(folder).1.replace(char::is_whitespace, "-")
}

fn first_href(items: &[NavItem]) -> Option<String> {
    items.iter().find_map(|item| match item {
        NavItem::Link { href, .. } | NavItem::Group { href: Some(href), .. } => Some(href.clone()),
        NavItem::Group { items, .. } => first_href(items),
    })
}

fn items(folder: &Folder, base: &str) -> Vec<NavItem> {
    let mut ranked = ranked(folder, base);
    ranked.sort_by(|a, b| a.0.compare(&b.0));
    if folder.kind() == Kind::Blog {
        return by_year(ranked);
    }
    ranked.into_iter().map(|(_, item)| item).collect()
}

/// The posts of a blog under the year they are from, once there is more than one year.
fn by_year(ranked: Vec<(Rank, NavItem)>) -> Vec<NavItem> {
    let year = |rank: &Rank| rank.date.and_then(|date| date.get(..4)).map(str::to_string);
    let years: BTreeSet<String> = ranked.iter().filter_map(|(rank, _)| year(rank)).collect();
    if years.len() < 2 {
        return ranked.into_iter().map(|(_, item)| item).collect();
    }
    let mut out = Vec::new();
    for (rank, item) in ranked {
        let Some(year) = year(&rank) else {
            out.push(item);
            continue;
        };
        match out.last_mut() {
            Some(NavItem::Group { label, items, .. }) if *label == year => items.push(item),
            _ => out.push(NavItem::Group {
                label: year,
                href: None,
                marks: Marks::default(),
                collapsed: false,
                blog: false,
                items: vec![item],
            }),
        }
    }
    out
}

fn ranked<'p>(folder: &Folder<'p>, base: &str) -> Vec<(Rank<'p>, NavItem)> {
    let pages = folder.pages.iter().filter(|(_, page)| shown(page));
    let mut ranked: Vec<(Rank, NavItem)> = pages
        .map(|(name, page)| (Rank::new(route::stem(name), Some(page)), link(page, base)))
        .collect();
    let folders: Vec<(&&str, &Folder)> = folder.folders.iter().collect();
    let groups = folders
        .into_par_iter()
        .filter_map(|(name, child)| Some((Rank::new(name, child.index), group(name, child, base)?)));
    ranked.par_extend(groups);
    ranked
}

fn group(name: &str, folder: &Folder, base: &str) -> Option<NavItem> {
    let items = items(folder, base);
    let index = folder.index.filter(|page| shown(page));
    if items.is_empty() {
        return index.map(|page| link(page, base));
    }
    Some(NavItem::Group {
        label: folder.title(name),
        href: index.map(|page| route::with_base(base, &page.route)),
        marks: folder.index.map(marks).unwrap_or_default(),
        collapsed: folder
            .index
            .is_some_and(|page| page.frontmatter.get("collapsed") == Some(&Value::Bool(true))),
        blog: folder.kind() == Kind::Blog,
        items,
    })
}

fn link(page: &Page, base: &str) -> NavItem {
    NavItem::Link {
        title: label(page),
        href: route::with_base(base, &page.route),
        marks: marks(page),
        draft: page.draft,
    }
}

fn shown(page: &Page) -> bool {
    page.frontmatter.get("sidebar") != Some(&Value::Bool(false))
}

fn label(page: &Page) -> String {
    page.frontmatter
        .get("sidebarLabel")
        .and_then(Value::as_str)
        .unwrap_or(&page.title)
        .to_string()
}

fn marks(page: &Page) -> Marks {
    Marks {
        icon: page.frontmatter.get("icon").cloned(),
        badge: page.frontmatter.get("badge").cloned(),
    }
}

fn is_false(value: &bool) -> bool {
    !value
}

/// Everything about a page that shows up in the navigation.
pub fn signature(page: &Page) -> (String, String, Vec<Option<Value>>) {
    let fields = FIELDS.iter().map(|field| page.frontmatter.get(*field).cloned());
    let kind = Value::Bool(posts::is_blog(page));
    let fields = fields.chain([Some(kind)]).collect();
    (page.route.clone(), page.title.clone(), fields)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sorts_like_people_do() {
        let mut names = ["10-z", "beta", "9-y", "Alpha", "v10", "v2"];
        names.sort_by(|a, b| Rank::new(a, None).compare(&Rank::new(b, None)));
        assert_eq!(names, ["9-y", "10-z", "Alpha", "beta", "v2", "v10"]);
    }
}
