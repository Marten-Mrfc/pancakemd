use std::collections::{BTreeMap, HashMap};
use std::ops::Range;

use aho_corasick::{AhoCorasick, MatchKind};
use serde::Serialize;
use serde_json::{Map, Value};

use crate::diagnostic::{Diagnostic, closest};
use crate::markdown::Fragment;
use crate::page::Page;
use crate::{links, route, slug};

pub const FOLDER: &str = "glossary/";
/// Names of this many letters match with the same capitals only.
const SHORT: usize = 3;

/// Every way to write a term, mapped to the id of its glossary page.
#[derive(Debug, Default, Clone)]
pub struct Index {
    ids: HashMap<String, String>,
    /// The names that are marked in running text, in the order of the patterns of the matcher.
    names: Vec<Name>,
    matcher: Option<AhoCorasick>,
}

#[derive(Debug, Clone, PartialEq)]
struct Name {
    text: String,
    id: String,
}

impl PartialEq for Index {
    fn eq(&self, other: &Self) -> bool {
        self.ids == other.ids && self.names == other.names
    }
}

/// A term that the frontmatter of the glossary page defines, for a term that needs no page of its own.
#[derive(Debug, Clone)]
pub struct Defined {
    pub id: String,
    pub title: String,
    pub description: String,
    pub aliases: Vec<String>,
    pub link: Option<String>,
    pub is_marked: bool,
    pub summary: Fragment,
}

/// The `index.md` of the glossary folder.
pub fn is_home(source: &str) -> bool {
    source
        .strip_prefix(FOLDER)
        .is_some_and(|name| !name.contains('/') && route::is_index(name) && route::is_markdown(name))
}

/// The `terms` of the glossary page: a description for every name, or a map with `description`, `aliases`,
/// `link` and `mark`.
pub fn defined(frontmatter: &Map<String, Value>) -> Vec<Defined> {
    let Some(Value::Object(terms)) = frontmatter.get("terms") else {
        return Vec::new();
    };
    terms
        .iter()
        .map(|(title, value)| {
            let empty = Map::new();
            let fields = value.as_object().unwrap_or(&empty);
            let text = |name: &str| fields.get(name).and_then(Value::as_str).map(str::to_string);
            Defined {
                id: slug::slugify(title),
                title: title.clone(),
                description: value
                    .as_str()
                    .map(str::to_string)
                    .or_else(|| text("description"))
                    .unwrap_or_default(),
                aliases: aliases(fields),
                link: text("link"),
                is_marked: fields.get("mark") != Some(&Value::Bool(false)),
                summary: Fragment::default(),
            }
        })
        .collect()
}

/// What the index needs to know about one term.
pub struct Term<'p> {
    pub source: &'p str,
    pub id: String,
    pub title: String,
    pub aliases: Vec<String>,
    pub is_marked: bool,
}

impl<'p> Term<'p> {
    /// The term of a glossary page of its own.
    pub fn of_page(source: &'p str, title: String, frontmatter: &Map<String, Value>) -> Self {
        Term {
            source,
            id: id_of(source),
            title,
            aliases: aliases(frontmatter),
            is_marked: frontmatter.get("mark") != Some(&Value::Bool(false)),
        }
    }

    pub fn of_list(source: &'p str, term: Defined) -> Self {
        Term {
            source,
            id: term.id,
            title: term.title,
            aliases: term.aliases,
            is_marked: term.is_marked,
        }
    }
}

/// A term that a text mentions, and where.
pub struct Mention<'i> {
    pub id: &'i str,
    pub range: Range<usize>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Entry {
    pub id: String,
    pub title: String,
    pub href: String,
    #[serde(flatten)]
    pub summary: Fragment,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aliases: Option<Vec<String>>,
    #[serde(rename = "usedBy", skip_serializing_if = "Option::is_none")]
    pub used_by: Option<Vec<Usage>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Usage {
    pub title: String,
    pub href: String,
}

pub fn is_entry(source: &str) -> bool {
    source
        .strip_prefix(FOLDER)
        .is_some_and(|name| route::is_markdown(name) && !route::is_index(name))
}

pub fn id_of(source: &str) -> String {
    let route = route::route_for(source);
    route
        .trim_matches('/')
        .rsplit('/')
        .next()
        .unwrap_or_default()
        .to_string()
}

impl Index {
    /// Builds the index from every term. With `is_auto`, text can be searched for terms, except for those with
    /// `mark: false`. When two terms have a name in common, the one that comes first keeps it.
    pub fn build<'p>(entries: impl Iterator<Item = Term<'p>>, is_auto: bool) -> (Self, Vec<Diagnostic>) {
        let mut ids: HashMap<String, String> = HashMap::new();
        let mut owners: HashMap<String, (String, &str)> = HashMap::new();
        let mut diagnostics = Vec::new();
        let mut marked = Vec::new();
        for term in entries {
            let Term {
                source,
                id,
                title,
                aliases,
                is_marked,
            } = term;
            for name in [id.clone(), title.clone()].into_iter().chain(aliases.clone()) {
                let key = normalize(&name);
                let owner = owners.entry(key.clone()).or_insert_with(|| (id.clone(), source));
                if owner.0 != id || owner.1 != source {
                    let message = format!("\"{name}\" is already a glossary term in {}", owner.1);
                    diagnostics.push(
                        Diagnostic::warning("glossary/duplicate", message)
                            .file(source)
                            .hint("Remove the name from one of the two terms."),
                    );
                    continue;
                }
                ids.insert(key, id.clone());
            }
            if is_auto && is_marked {
                let names = [title].into_iter().chain(aliases);
                marked.extend(names.map(|text| Name { text, id: id.clone() }));
            }
        }
        marked.retain(|name| ids.get(&normalize(&name.text)) == Some(&name.id));
        let names: Vec<Name> = marked.iter().flat_map(Name::spellings).collect();
        let matcher = AhoCorasick::builder()
            .ascii_case_insensitive(true)
            .match_kind(MatchKind::LeftmostLongest)
            .build(names.iter().map(|name| &name.text))
            .ok()
            .filter(|_| !names.is_empty());
        (Index { ids, names, matcher }, diagnostics)
    }

    pub fn is_empty(&self) -> bool {
        self.ids.is_empty()
    }

    pub fn find(&self, term: &str) -> Option<&str> {
        let key = normalize(term);
        let singular = |ending: &str, instead: &str| {
            let stem = key.strip_suffix(ending)?;
            self.ids.get(&format!("{stem}{instead}"))
        };
        self.ids
            .get(&key)
            .or_else(|| singular("s", ""))
            .or_else(|| singular("ies", "y"))
            .or_else(|| singular("es", ""))
            .map(String::as_str)
    }

    pub fn is_auto(&self) -> bool {
        self.matcher.is_some()
    }

    /// The first term in the text from `from` on that `is_wanted` lets through.
    pub fn mention(&self, text: &str, from: usize, is_wanted: impl Fn(&str) -> bool) -> Option<Mention<'_>> {
        let matcher = self.matcher.as_ref()?;
        matcher.find_iter(&text[from..]).find_map(|found| {
            let name = &self.names[found.pattern()];
            let range = from + found.start()..from + found.end();
            let is_word = is_whole_word(text, &range) && name.is_written_as(&text[range.clone()]);
            (is_word && is_wanted(&name.id)).then_some(Mention { id: &name.id, range })
        })
    }

    pub fn suggest(&self, term: &str) -> Option<&str> {
        let mut names: Vec<&str> = self.ids.keys().map(String::as_str).collect();
        names.sort_unstable();
        closest(&normalize(term), names)
    }
}

impl Name {
    /// The name with a hyphen or a space, starting with either case, and in the plural.
    fn spellings(&self) -> Vec<Name> {
        let mut texts = vec![self.text.trim().to_string()];
        if let Some(first) = texts[0].chars().next().filter(|first| !first.is_ascii()) {
            let rest = texts[0][first.len_utf8()..].to_string();
            texts = vec![
                format!("{}{rest}", first.to_lowercase()),
                format!("{}{rest}", first.to_uppercase()),
            ];
        }
        if self.text.contains([' ', '-']) {
            texts.extend(texts.clone().iter().map(|text| text.replace('-', " ")));
            texts.extend(texts.clone().iter().map(|text| text.replace(' ', "-")));
        }
        for text in texts.clone() {
            if text.ends_with(|c: char| c.is_ascii_alphabetic()) {
                texts.push(format!("{text}s"));
                texts.push(format!("{text}es"));
            }
            if let Some(stem) = text.strip_suffix('y') {
                texts.push(format!("{stem}ies"));
            }
        }
        texts.retain(|text| !text.is_empty());
        texts.sort_unstable();
        texts.dedup();
        texts
            .into_iter()
            .map(|text| Name {
                text,
                id: self.id.clone(),
            })
            .collect()
    }

    /// Abbreviations and short names must have the same capitals: "IT" is not "it".
    fn is_written_as(&self, text: &str) -> bool {
        let is_exact = self.text.len() <= SHORT || self.text.chars().skip(1).any(char::is_uppercase);
        !is_exact || !self.text.contains(char::is_uppercase) || self.text == text
    }
}

fn is_whole_word(text: &str, range: &Range<usize>) -> bool {
    let is_joined = |c: char| c.is_alphanumeric() && !is_unspaced(c);
    let (before, after) = (&text[..range.start], &text[range.end..]);
    let inside = &text[range.clone()];
    if inside.starts_with(is_joined) && before.ends_with(|c| is_joined(c) || "_-./@#$\\".contains(c)) {
        return false;
    }
    let mut next = after.chars();
    match next.next() {
        Some(c) if is_joined(c) => !inside.ends_with(is_joined),
        Some('_' | '-') => false,
        Some('.' | '/' | '@' | '(') => !next.next().is_some_and(|c| c.is_alphanumeric() || c == ')'),
        _ => true,
    }
}

/// Chinese and Japanese have no spaces between words.
fn is_unspaced(c: char) -> bool {
    ('\u{2e80}'..='\u{9fff}').contains(&c)
}

fn normalize(name: &str) -> String {
    name.to_lowercase()
        .split(|c: char| c.is_whitespace() || c == '-' || c == '_')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn aliases(frontmatter: &Map<String, Value>) -> Vec<String> {
    match frontmatter.get("aliases") {
        Some(Value::Array(list)) => list.iter().filter_map(Value::as_str).map(str::to_string).collect(),
        Some(Value::String(one)) => one.split(',').map(|s| s.trim().to_string()).collect(),
        _ => Vec::new(),
    }
}

/// Every term by id, without aliases and usage.
pub fn entries(pages: &BTreeMap<String, Page>, base: &str) -> BTreeMap<String, Entry> {
    let inside = || {
        pages
            .range(FOLDER.to_string()..)
            .take_while(|(source, _)| source.starts_with(FOLDER))
    };
    let mut entries: BTreeMap<String, Entry> = inside()
        .filter(|(source, _)| is_entry(source))
        .map(|(source, page)| {
            let id = id_of(source);
            let entry = Entry {
                id: id.clone(),
                title: page.title.clone(),
                href: route::with_base(base, &page.route),
                summary: page.summary.clone().unwrap_or_else(|| first_paragraph(&page.body)),
                link: page
                    .frontmatter
                    .get("link")
                    .and_then(Value::as_str)
                    .map(|link| read_more(link, page, base)),
                aliases: None,
                used_by: None,
            };
            (id, entry)
        })
        .collect();
    for (_, page) in inside().filter(|(source, _)| is_home(source)) {
        let href = route::with_base(base, &page.route);
        for term in &page.defines {
            entries.entry(term.id.clone()).or_insert_with(|| Entry {
                id: term.id.clone(),
                title: term.title.clone(),
                href: format!("{href}#term-{}", term.id),
                summary: term.summary.clone(),
                link: term.link.as_deref().map(|link| read_more(link, page, base)),
                aliases: None,
                used_by: None,
            });
        }
    }
    entries
}

/// A term shows on every page, so its link cannot stay relative to the glossary.
fn read_more(link: &str, page: &Page, base: &str) -> String {
    links::resolve(link, &page.source, base).href
}

fn first_paragraph(body: &Fragment) -> Fragment {
    let Some(start) = body.html.find("<p>").map(|i| i + 3) else {
        return Fragment::default();
    };
    let end = body.html[start..].find("</p>").map_or(body.html.len(), |i| start + i);
    let html = body.html[start..end].to_string();
    let slot = crate::markdown::SLOT;
    let before = body.html[..start].matches(slot).count();
    let inside = html.matches(slot).count();
    Fragment {
        slots: body.slots.iter().skip(before).take(inside).cloned().collect(),
        html,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn term<'p>((source, title, frontmatter): (&'p str, &str, &Value)) -> Term<'p> {
        Term::of_page(source, title.to_string(), frontmatter.as_object().unwrap())
    }

    #[test]
    fn finds_terms_the_way_people_write_them() {
        let entry = json!({"aliases": ["entries", "Page Element"]});
        let other = json!({"aliases": ["entry"]});
        let list = [
            ("glossary/entry.md", "Entry", &entry),
            ("glossary/02-trigger.md", "Trigger", &other),
        ];
        let (index, diagnostics) = Index::build(list.into_iter().map(term), true);
        assert_eq!(index.find("Entries"), Some("entry"));
        assert_eq!(index.find("page-elements"), Some("entry"));
        assert_eq!(index.find("triggers"), Some("trigger"));
        assert_eq!(index.find("tigger"), None);
        assert_eq!(index.suggest("tigger"), Some("trigger"));
        assert_eq!(diagnostics.len(), 1);
        assert!(diagnostics[0].message.contains("glossary/entry.md"));
    }

    #[test]
    fn finds_terms_in_running_text() {
        let none = json!({});
        let named = json!({"aliases": ["light scene"]});
        let off = json!({"mark": false});
        let list = [
            ("glossary/scene.md", "Scene", &named),
            ("glossary/api.md", "API", &none),
            ("glossary/it.md", "IT", &none),
            ("glossary/entry.md", "Entry", &none),
            ("glossary/uber.md", "Über", &none),
            ("glossary/bamen.md", "場面", &none),
            ("glossary/level.md", "Level", &off),
        ];
        let (index, _) = Index::build(list.into_iter().map(term), true);
        let first = |text: &str| {
            let found = index.mention(text, 0, |_| true)?;
            Some((found.id.to_string(), text[found.range].to_string()))
        };
        let some = |id: &str, text: &str| Some((id.to_string(), text.to_string()));
        assert_eq!(first("Pick a light scene."), some("scene", "light scene"));
        assert_eq!(first("Two Light-Scenes, then"), some("scene", "Light-Scenes"));
        assert_eq!(first("the scene's level"), some("scene", "scene"));
        assert_eq!(first("many entries"), some("entry", "entries"));
        assert_eq!(first("two APIs"), some("api", "APIs"));
        assert_eq!(first("das über alles"), some("uber", "über"));
        assert_eq!(first("この場面です"), some("bamen", "場面"));
        for text in [
            "do it",
            "an api",
            "obscene",
            "scenery",
            "scene.yaml",
            "scenes/porch",
            "my-scene",
            "scene_id",
            "@scene",
            "scene()",
            "a level",
        ] {
            assert_eq!(first(text), None, "{text}");
        }
        assert!(index.mention("a scene", 0, |id| id != "scene").is_none());
        assert_eq!(index.find("level"), Some("level"));
        let (off, _) = Index::build(list.into_iter().map(term), false);
        assert!(!off.is_auto() && off.find("scene").is_some());
    }
}
