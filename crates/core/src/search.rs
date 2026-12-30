mod sections;
mod terms;
mod words;

use std::collections::{BTreeMap, HashMap};
use std::fmt::Write;

use rayon::prelude::*;
use serde::Deserialize;
use serde_json::{Value, json};
use xxhash_rust::xxh3::Xxh3;

use crate::export::File;
use crate::page::Page;
use crate::{nav, route};
use sections::{Section, sections};
use terms::{BUCKETS, Buckets, Numbers, Terms};

pub const FOLDER: &str = "search/";
pub const WORDS: &str = "search/words.txt";
const TITLE_WEIGHT: u32 = 20;
/// Added to a word that is the whole title, so that "install" finds Installation before Installing Tailwind.
const WHOLE_TITLE: usize = 45;
const KEYWORD_WEIGHT: u32 = 16;
const HEADING_WEIGHT: u32 = 10;
const BODY_CAP: u32 = 4;
const TEXT_CHARS: usize = 4000;
const CODE_CHARS: usize = 1500;
/// A shard above this size is split by one more letter, so no query downloads a large file.
const SHARD_BYTES: usize = 32 * 1024;
/// Pages listed for the first letters of a word, when the shard for those letters was split.
const COMPLETIONS: usize = 40;
const START_PAGES: usize = 6;

#[derive(Debug, Default, Deserialize)]
pub struct SearchOptions {
    /// Groups of words that mean the same.
    #[serde(default)]
    pub synonyms: Vec<Vec<String>>,
    /// Where readers report a search without results; `{query}` is replaced.
    pub report: Option<String>,
}

type Shards = Vec<(String, String)>;

struct DocIndex {
    text: String,
    words: Buckets,
}

/// Writes `search/index.json` with every page, one file per page with its text, and the words in shards.
/// A shard is named after its position in the list of prefixes in `index.json`.
pub fn files(pages: &[&Page], options: &SearchOptions) -> Vec<File> {
    let trails = trails(pages);
    let indexed: Vec<DocIndex> = pages
        .par_iter()
        .zip(&trails)
        .map(|(page, trail)| index_page(page, trail))
        .collect();
    let merged: Vec<(Vec<&str>, Shards)> = (0..BUCKETS)
        .into_par_iter()
        .map(|bucket| merge(&indexed, bucket))
        .collect();
    let vocabulary: Vec<&str> = merged.iter().flat_map(|(terms, _)| terms.iter().copied()).collect();
    let mut out = Vec::with_capacity(pages.len() * 2 + 2);
    out.push((WORDS.to_string(), vocabulary.join("\n")));
    let shards: Shards = merged.into_iter().flat_map(|(_, shards)| shards).collect();
    let mut prefixes = Vec::with_capacity(shards.len());
    for (i, (prefix, content)) in shards.into_iter().enumerate() {
        prefixes.push(prefix);
        out.push((format!("search/t/{i}.json"), content));
    }
    for (i, doc) in indexed.into_iter().enumerate() {
        out.push((format!("search/p/{i}.json"), doc.text));
    }
    out.push((
        "search/index.json".into(),
        manifest(pages, &prefixes, &trails, options, &out),
    ));
    out
}

/// What a query needs before the results are known. It is downloaded whole, so it has nothing that grows with
/// every page: titles, addresses and trails are in the file of each page.
fn manifest(
    pages: &[&Page],
    prefixes: &[String],
    trails: &[Vec<String>],
    options: &SearchOptions,
    files: &[File],
) -> String {
    let mut areas: Vec<(&str, &str)> = Vec::new();
    let mut runs: Vec<(i64, usize)> = Vec::new();
    for trail in trails {
        let area = match trail.as_slice() {
            [id, title, ..] => {
                let known = areas.iter().position(|(other, _)| other == id);
                let at = known.unwrap_or(areas.len());
                if known.is_none() {
                    areas.push((id, title));
                }
                i64::try_from(at).unwrap_or(-1)
            }
            _ => -1,
        };
        match runs.last_mut() {
            Some((last, count)) if *last == area => *count += 1,
            _ => runs.push((area, 1)),
        }
    }
    let boosts: BTreeMap<usize, f64> = pages
        .iter()
        .enumerate()
        .filter_map(|(i, page)| Some((i, boost(page)?)))
        .collect();
    let mut hasher = Xxh3::new();
    for part in files.iter().flat_map(|(path, content)| [path, content]) {
        hasher.update(&part.len().to_le_bytes());
        hasher.update(part.as_bytes());
    }
    json!({
        "version": format!("{:x}", hasher.digest()),
        "count": pages.len(),
        "shards": prefixes,
        "areas": areas,
        "runs": runs,
        "boosts": boosts,
        "start": start(pages, trails),
        "synonyms": options.synonyms,
        "report": options.report,
    })
    .to_string()
}

/// Title and address of the pages to begin with, in the order of the header. A landing page has a slogan as its title,
/// and the reader finds it behind the name of the site.
fn start<'p>(pages: &[&'p Page], trails: &[Vec<String>]) -> Vec<[&'p str; 2]> {
    let sections = nav::first_pages(pages.iter().copied());
    let is_landing = |page: &Page| page.frontmatter.get("layout").is_some_and(|layout| layout == "home");
    let mut first: Vec<&Page> = pages
        .iter()
        .zip(trails)
        .filter(|(page, trail)| trail.is_empty() && !is_landing(page))
        .map(|(page, _)| *page)
        .collect();
    first.sort_by_key(|page| sections.iter().position(|route| *route == page.route));
    first
        .into_iter()
        .take(START_PAGES)
        .map(|page| [address(page), page.title.as_str()])
        .collect()
}

fn address(page: &Page) -> &str {
    page.route.trim_start_matches('/')
}

fn trails(pages: &[&Page]) -> Vec<Vec<String>> {
    let titles: HashMap<&str, &str> = pages
        .iter()
        .filter_map(|page| Some((index_folder(&page.source)?, page.title.as_str())))
        .collect();
    pages
        .iter()
        .map(|page| trail(parent_folder(&page.source), &titles))
        .collect()
}

/// `docs/setup` for `docs/setup/index.md`, nothing for other pages.
fn index_folder(source: &str) -> Option<&str> {
    let (folder, name) = source.rsplit_once('/')?;
    name.starts_with("index.").then_some(folder)
}

/// The folder a page is listed in; an index page is listed one folder up.
fn parent_folder(source: &str) -> Option<&str> {
    let folder = source.rsplit_once('/')?.0;
    match index_folder(source) {
        Some(folder) => folder.rsplit_once('/').map(|(parent, _)| parent),
        None => Some(folder),
    }
}

/// The id of the category, then the titles of the folders from the top down.
fn trail(folder: Option<&str>, titles: &HashMap<&str, &str>) -> Vec<String> {
    let Some(folder) = folder else {
        return Vec::new();
    };
    let mut out = vec![nav::category_id(folder.split('/').next().unwrap_or(folder))];
    let ends = folder.match_indices('/').map(|(i, _)| i).chain([folder.len()]);
    out.extend(ends.map(|end| {
        let path = &folder[..end];
        titles.get(path).map_or_else(
            || route::humanize(path.rsplit('/').next().unwrap_or(path)),
            |title| (*title).to_string(),
        )
    }));
    out
}

fn boost(page: &Page) -> Option<f64> {
    let boost = page.frontmatter.get("boost")?.as_f64()?;
    Some(boost.clamp(0.1, 10.0))
}

fn keywords(page: &Page) -> Vec<&str> {
    ["keywords", "aliases"]
        .iter()
        .flat_map(|name| match page.frontmatter.get(*name) {
            Some(Value::String(text)) => vec![text.as_str()],
            Some(Value::Array(list)) => list.iter().filter_map(Value::as_str).collect(),
            _ => Vec::new(),
        })
        .collect()
}

fn index_page(page: &Page, trail: &[String]) -> DocIndex {
    let mut sections = sections(&page.body);
    if let Some(description) = &page.description {
        let intro = &mut sections[0].text;
        *intro = format!("{description} {intro}").trim_end().to_string();
    }
    sections.extend(page.defines.iter().map(|term| {
        let also = term.aliases.join(", ");
        Section {
            anchor: format!("term-{}", term.id),
            heading: term.title.clone(),
            text: format!("{} {also}", term.description).trim().to_string(),
            code: String::new(),
        }
    }));
    let mut terms = Terms::default();
    title(&mut terms, &page.title);
    for keyword in keywords(page) {
        strong(&mut terms, 0, KEYWORD_WEIGHT, keyword);
    }
    for (i, section) in sections.iter().enumerate() {
        let i = u32::try_from(i).unwrap_or(u32::MAX);
        strong(&mut terms, i, HEADING_WEIGHT, &section.heading);
        for text in [&section.text, &section.code] {
            words::words(text, |word, _| {
                if !words::is_stopword(word) {
                    terms.note(word, i, |posting| posting.body += 1);
                }
            });
        }
    }
    DocIndex {
        text: page_text(page, trail, &sections),
        words: terms.by_bucket(),
    }
}

/// A word counts more when it is a larger part of the title.
fn title(terms: &mut Terms, title: &str) {
    let mut total = 0;
    words::words(title, |word, part| {
        if !part && !words::is_stopword(word) {
            total += word.chars().count();
        }
    });
    strong(terms, 0, TITLE_WEIGHT, title);
    words::words(title, |word, _| {
        if !words::is_stopword(word) {
            let share = WHOLE_TITLE * word.chars().count() / total.max(1);
            let share = u32::try_from(share).unwrap_or_default();
            terms.note(word, 0, |posting| {
                if !posting.titled {
                    posting.strong += share;
                    posting.titled = true;
                }
            });
        }
    });
}

fn strong(terms: &mut Terms, section: u32, weight: u32, text: &str) {
    words::words(text, |word, part| {
        let weight = if words::is_stopword(word) {
            1
        } else if part {
            weight / 2
        } else {
            weight
        };
        terms.note(word, section, |posting| posting.strong = posting.strong.max(weight));
    });
    for word in hyphenated(text) {
        terms.note(&word, section, |posting| posting.strong = weight);
    }
}

/// `quick-start` as `quickstart`, so that both ways of writing it are found.
fn hyphenated(text: &str) -> Vec<String> {
    if !text.contains('-') {
        return Vec::new();
    }
    text.split_whitespace()
        .map(|word| word.trim_matches(|c: char| !c.is_alphanumeric()))
        .filter(|word| word.contains('-') && word.chars().all(|c| c.is_alphanumeric() || c == '-'))
        .map(|word| words::fold(&word.replace('-', "")))
        .collect()
}

#[derive(Default)]
struct Entry {
    /// For each place the distance to the page before, the section and the weight.
    postings: String,
    /// Pages with the word in their title.
    titles: Vec<u32>,
}

fn merge(docs: &[DocIndex], bucket: usize) -> (Vec<&str>, Shards) {
    let mut numbers = Numbers::default();
    let mut entries: Vec<(&str, Entry)> = Vec::new();
    let mut last: Vec<u32> = Vec::new();
    for (doc, index) in docs.iter().enumerate() {
        let doc = u32::try_from(doc).unwrap_or(u32::MAX);
        for (hash, word, postings) in index.words.words(bucket) {
            let (number, is_new) = numbers.of(hash, |number| entries[number].0 == word);
            if is_new {
                entries.push((word, Entry::default()));
                last.push(0);
            }
            let (last, out) = (&mut last[number], &mut entries[number].1);
            for posting in postings {
                let weight = posting.strong + posting.body.min(BODY_CAP);
                if posting.titled {
                    out.titles.push(doc);
                }
                for number in [doc - *last, posting.section, weight] {
                    push_number(&mut out.postings, number);
                    out.postings.push(',');
                }
                *last = doc;
            }
        }
    }
    entries.sort_unstable_by_key(|(word, _)| *word);
    let mut shards = Vec::new();
    for group in entries.chunk_by(|a, b| a.0.chars().next() == b.0.chars().next()) {
        split(group, 1, &mut shards);
    }
    (entries.iter().map(|(word, _)| *word).collect(), shards)
}

/// The same as `write!`, which takes three times as long for the millions of numbers of a large site.
fn push_number(out: &mut String, number: u32) {
    if number >= 10 {
        push_number(out, number / 10);
    }
    out.push(char::from(b'0' + (number % 10) as u8));
}

fn split(entries: &[(&str, Entry)], depth: usize, out: &mut Shards) {
    let prefix: String = entries[0].0.chars().take(depth).collect();
    let size: usize = entries
        .iter()
        .map(|(term, entry)| term.len() + entry.postings.len() + 5)
        .sum();
    if size <= SHARD_BYTES || entries.len() == 1 {
        out.push((prefix, shard_json(entries, "")));
        return;
    }
    let next = |term: &str| term.chars().nth(depth);
    let whole = entries.iter().take_while(|(term, _)| next(term).is_none()).count();
    let completions = completions(entries, depth);
    if whole > 0 || !completions.is_empty() {
        out.push((prefix, shard_json(&entries[..whole], &completions)));
    }
    for group in entries[whole..].chunk_by(|a, b| next(a.0) == next(b.0)) {
        split(group, depth + 1, out);
    }
}

/// The pages to show for only the first letters, as the word `*`: the longer words are in other shards.
fn completions(entries: &[(&str, Entry)], letters: usize) -> String {
    let mut found: Vec<(usize, u32)> = entries
        .iter()
        .flat_map(|(term, entry)| entry.titles.iter().map(|doc| (term.chars().count(), *doc)))
        .collect();
    found.sort_unstable();
    let mut best: BTreeMap<u32, usize> = BTreeMap::new();
    for (length, doc) in found {
        if best.len() == COMPLETIONS {
            break;
        }
        best.entry(doc).or_insert(length);
    }
    let mut out = String::new();
    let mut last = 0;
    for (doc, length) in best {
        let weight = TITLE_WEIGHT as usize * (35 + 40 * letters / length.max(1)) / 100;
        let _ = write!(out, "{},0,{weight},", doc - last);
        last = doc;
    }
    out
}

fn shard_json(entries: &[(&str, Entry)], completions: &str) -> String {
    let size: usize = entries
        .iter()
        .map(|(term, entry)| term.len() + entry.postings.len() + 5)
        .sum();
    let mut out = String::with_capacity(size + completions.len() + 8);
    out.push('{');
    let extra = Some(("*", completions)).filter(|(_, postings)| !postings.is_empty());
    let words = entries.iter().map(|(term, entry)| (*term, entry.postings.as_str()));
    for (i, (term, postings)) in words.chain(extra).enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.extend(["\"", term, "\":[", postings.trim_end_matches(','), "]"]);
    }
    out.push('}');
    out
}

fn page_text(page: &Page, trail: &[String], sections: &[Section]) -> String {
    let list: Vec<Vec<&str>> = sections
        .iter()
        .map(|s| {
            let mut entry = vec![s.anchor.as_str(), s.heading.as_str(), truncate(&s.text, TEXT_CHARS)];
            entry.extend(Some(truncate(&s.code, CODE_CHARS)).filter(|code| !code.is_empty()));
            entry
        })
        .collect();
    serde_json::to_string(&(address(page), &page.title, trail.get(1..).unwrap_or_default(), list)).unwrap_or_default()
}

fn truncate(text: &str, max: usize) -> &str {
    if text.len() <= max {
        return text;
    }
    match text.char_indices().nth(max) {
        Some((end, _)) => &text[..end],
        None => text,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn large_shards_are_split_by_the_next_letter() {
        let big = "1,2,3,".repeat(SHARD_BYTES / 8);
        let entries = [
            ("la", big.as_str(), vec![]),
            ("lamp", &big, vec![3, 9]),
            ("last", &big, vec![3]),
            ("lux", "0,1,2,", vec![]),
        ]
        .map(|(term, postings, titles)| {
            let postings = postings.to_string();
            (term, Entry { postings, titles })
        });
        let mut out = Vec::new();
        split(&entries, 1, &mut out);
        let prefixes: Vec<&str> = out.iter().map(|(prefix, _)| prefix.as_str()).collect();
        assert_eq!(prefixes, ["l", "la", "lam", "las", "lu"]);
        assert_eq!(out[0].1, "{\"*\":[3,0,9,6,0,9]}");
        assert!(out[1].1.contains("\"*\":[3,0,11,6,0,11]"));
        assert_eq!(out[4].1, "{\"lux\":[0,1,2]}");
    }

    #[test]
    fn trails_use_the_titles_of_folder_pages() {
        let titles = HashMap::from([("docs", "Documentation")]);
        assert_eq!(
            trail(Some("docs/01-first-steps"), &titles),
            ["docs", "Documentation", "First steps"]
        );
        assert_eq!(parent_folder("docs/index.md"), None);
        assert_eq!(parent_folder("docs/setup/index.md"), Some("docs"));
        assert_eq!(parent_folder("docs/setup/linux.md"), Some("docs/setup"));
    }

    #[test]
    fn hyphenated_words_are_also_one_word() {
        assert_eq!(hyphenated("The Quick-start (pre-built) -x"), ["quickstart", "prebuilt"]);
    }
}
