//! Finds the file behind a name, for links that have no path.

use std::collections::{BTreeSet, HashMap};
use std::sync::{Mutex, OnceLock};

use super::labels::Label;
use crate::code::files;
use crate::content::Content;
use crate::frontmatter;
use crate::route;
use crate::translation;

#[derive(Debug, PartialEq)]
pub enum Found {
    File(String),
    /// The page itself.
    Here,
    Missing(String),
}

#[derive(Debug, Default)]
pub struct Names {
    /// Every file, by its path without `.md` in lower case.
    paths: HashMap<String, String>,
    /// The files with a name, the one with the shortest path first.
    names: HashMap<String, Vec<String>>,
    /// Pages by the `uid` in their frontmatter, as DocFX has them.
    ids: OnceLock<HashMap<String, String>>,
    /// Names of headings, pictures and tables in MyST and Quarto.
    pub(super) labels: OnceLock<HashMap<String, Label>>,
    /// Pages with such links, which change when a file comes or goes.
    users: Mutex<BTreeSet<String>>,
}

/// Wikis write a space in a file name as a dash.
fn key(name: &str) -> String {
    let name = route::stem(name).to_lowercase();
    // Logseq writes a slash in the name of a page like this.
    let name = if name.contains("___") {
        name.replace("___", "/")
    } else {
        name
    };
    name.replace(['-', '_'], " ")
}

impl Names {
    pub fn new(files: impl IntoIterator<Item = String>) -> Self {
        let mut all: Vec<String> = files.into_iter().collect();
        all.sort_unstable_by(|a, b| (a.matches('/').count(), a.len(), a).cmp(&(b.matches('/').count(), b.len(), b)));
        let mut names = Names::default();
        let mut numbered = Vec::new();
        for file in all {
            let path = key(&file);
            let name = path.rsplit('/').next().unwrap_or(&path).to_string();
            let plain = route::order_prefix(&name).1.to_string();
            if plain != name {
                names.names.entry(plain).or_default().push(file.clone());
            }
            names.names.entry(name).or_default().push(file.clone());
            let ordered = |part: &str| route::order_prefix(part).0.is_some();
            if file.split('/').any(ordered) {
                let parts: Vec<&str> = file.split('/').map(|part| route::order_prefix(part).1).collect();
                numbered.push((key(&parts.join("/")), file.clone()));
            }
            let inside = file.strip_prefix('_').filter(|path| path.contains('/'));
            names
                .paths
                .entry(key(inside.unwrap_or(&file)))
                .or_insert_with(|| file.clone());
        }
        for (path, file) in numbered {
            names.paths.entry(path).or_insert(file);
        }
        names
    }

    /// Looks for the path first, then for the name in the same folder, and then anywhere.
    pub fn find(&self, written: &str, source: &str) -> Option<Found> {
        let written = written.trim_start_matches('/');
        let wanted = key(written);
        let folder = route::parent_dir(source);
        let near = key(&route::resolve(folder, written));
        let name = wanted.rsplit('/').next().unwrap_or(&wanted);
        let found = self.paths.get(&wanted).or_else(|| self.paths.get(&near));
        let found = found.or_else(|| {
            let same_name = self.names.get(name)?;
            let ending = format!("/{wanted}");
            let mut fitting = same_name
                .iter()
                .filter(|file| wanted == name || key(file).ends_with(&ending));
            let first = fitting.clone().next();
            fitting.find(|file| route::parent_dir(file) == folder).or(first)
        });
        found.cloned().map(Found::File)
    }

    /// Finds the page for an address from the root of a site, when that root is a folder above the page, such as `src/`
    /// or `content/en/`. A wiki has its pages below `/wiki/`.
    pub fn rooted(&self, address: &str, source: &str) -> Option<String> {
        let address = address.trim_matches('/');
        let address = key(address.strip_suffix(".html").unwrap_or(address));
        let page = |folder: &str, address: &str| {
            let path = if folder.is_empty() {
                address.to_string()
            } else {
                format!("{}/{address}", key(folder))
            };
            let index = || {
                ["index", "readme", " index"]
                    .iter()
                    .find_map(|name| self.paths.get(&format!("{path}/{name}")))
            };
            self.paths
                .get(&path)
                .or_else(index)
                .filter(|file| route::is_page(file))
                .cloned()
        };
        let folders = source.match_indices('/').map(|(at, _)| &source[..at]);
        std::iter::once("")
            .chain(folders)
            .find_map(|folder| page(folder, &address))
            .or_else(|| {
                page(
                    "",
                    address
                        .strip_prefix("wiki/")
                        .or_else(|| address.strip_prefix("docs/"))?,
                )
            })
            .or_else(|| {
                let (first, rest) = address.split_once('/').unwrap_or((&address, ""));
                let rest = translation::name_of(&first.replace(' ', "-")).map_or(address.as_str(), |_| rest);
                let is_language = |folder: &str| {
                    let name = folder.rsplit('/').next().unwrap_or(folder);
                    translation::name_of(name).is_some()
                };
                let own = source
                    .match_indices('/')
                    .map(|(at, _)| &source[..at])
                    .find(|folder| is_language(folder));
                let around = own.map_or("", |folder| route::parent_dir(folder)).trim_end_matches('/');
                let english = if around.is_empty() {
                    "en".to_string()
                } else {
                    format!("{around}/en")
                };
                [english.as_str(), &format!("{english}/docs"), around]
                    .into_iter()
                    .find_map(|folder| page(folder, rest))
            })
    }

    pub(super) fn files(&self) -> impl Iterator<Item = String> {
        self.paths.values().cloned()
    }

    /// The file at a path, with or without its ending, or the index of that folder.
    pub fn exact(&self, path: &str) -> Option<Found> {
        let path = key(path.trim_end_matches('/'));
        let index = || self.paths.get(&format!("{path}/index"));
        self.paths.get(&path).or_else(index).cloned().map(Found::File)
    }

    /// Finds the page with a `uid`. Without one of its own, that is its path from the folder with the settings.
    pub fn with_id(&self, id: &str, content: &Content) -> Option<String> {
        let ids = self.ids.get_or_init(|| {
            let pages = self.paths.values().filter(|file| route::is_markdown(file));
            let id_of = |file: &String| {
                let text = files::read(content, file)?;
                let head = &text[..text.len() - frontmatter::body(&text).len()];
                let id = head.lines().find_map(|line| line.strip_prefix("uid:"))?;
                Some((id.trim().trim_matches(['"', '\'']).to_string(), file.clone()))
            };
            pages.filter_map(id_of).collect()
        });
        let path = || self.paths.get(&key(id));
        ids.get(id).or_else(path).filter(|file| route::is_page(file)).cloned()
    }

    pub fn used_by(&self, source: &str) {
        if let Ok(mut users) = self.users.lock() {
            users.insert(source.to_string());
        }
    }

    pub fn users(&self) -> BTreeSet<String> {
        self.users.lock().map(|users| users.clone()).unwrap_or_default()
    }
}

/// The address of a file as seen from a page, safe to write between parentheses.
pub fn relative(source: &str, file: &str) -> String {
    let from: Vec<&str> = route::parent_dir(source).split('/').filter(|s| !s.is_empty()).collect();
    let to: Vec<&str> = file.split('/').collect();
    let shared = from.iter().zip(&to[..to.len() - 1]).take_while(|(a, b)| a == b).count();
    let up = "../".repeat(from.len() - shared);
    let start = if up.is_empty() { "./" } else { up.as_str() };
    let mut out = start.to_string();
    for c in to[shared..].join("/").chars() {
        match c {
            ' ' | '(' | ')' | '%' | '#' | '?' | '<' | '>' | '"' => out.push_str(&format!("%{:02X}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

/// The text of a line and the id at its end, as in `Some text ^my-id`.
pub fn block_id(line: &str) -> Option<(&str, &str)> {
    let line = line.trim_end();
    let at = line.rfind('^')?;
    let id = &line[at + 1..];
    let text = &line[..at];
    let is_id = !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    (is_id && (text.is_empty() || text.ends_with(' '))).then_some((text, id))
}

pub fn has_block_id(text: &str) -> bool {
    text.lines().any(|line| line.contains(" ^") && block_id(line).is_some())
}
