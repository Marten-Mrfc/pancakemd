//! Leaves the files of the last build in the output folder when a new build would write them again. Everything else in
//! that folder goes away before a build, so what is there afterwards is the same as after a build into an empty folder.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::UNIX_EPOCH;

use rayon::prelude::*;
use xxhash_rust::xxh3::Xxh3;

use crate::export::File;
use crate::held;
use crate::page::Page;

/// Changes when the list has other lines, or when a page has a key of another kind.
const FORMAT: &str = "pancakemd pages 2";
const PAGE: &str = "page";
const SHARED: &str = "file";
const SEED: &str = "seed";
/// A build can write these again after the file that was claimed, or change them.
const WRITTEN_LATER: [&str; 3] = ["404.html", "index.html", "sitemap.xml"];

type Key = u128;

/// A file as the last build left it. One that has changed since then is not trusted.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Stamp {
    bytes: u64,
    modified: u128,
}

#[derive(Debug, Clone)]
struct Kept {
    key: Key,
    stamp: Stamp,
    about: About,
}

/// What the build has to know about a page that it does not make again.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct About {
    /// The picture for shared links that the page names, as a path in the folder.
    pub card: Option<String>,
    /// Warnings about its content as JSON, to show them in every build.
    pub warnings: Option<String>,
}

#[derive(Debug, Default)]
struct List {
    pages: HashMap<String, Kept>,
    /// Pictures for shared links, lists of large sidebars with the seed of their pages as the key, and files that were
    /// claimed.
    shared: HashMap<String, Kept>,
    seeds: HashSet<Key>,
}

/// What a page of this build is made of, until it is written.
#[derive(Debug)]
struct Made {
    path: String,
    key: Key,
}

#[derive(Debug, Default)]
pub struct PageCache {
    out: PathBuf,
    /// Where the list stays between builds. Without it every build starts with an empty folder.
    file: Option<PathBuf>,
    old: List,
    given: HashMap<(String, usize), Made>,
    pages: HashMap<String, (Key, About)>,
    /// The warnings of pages that stay, by folder.
    warnings: HashMap<String, Vec<String>>,
    shared: HashMap<String, Key>,
    seeds: HashMap<String, Key>,
    claimed: HashSet<String>,
}

impl PageCache {
    #[must_use]
    pub fn new(out: PathBuf, file: Option<PathBuf>) -> Self {
        PageCache {
            out,
            file,
            ..PageCache::default()
        }
    }

    /// Removes all but the pages that can stay, and gives how many those are. The list goes too, so that a build that
    /// stops halfway leaves nothing that the next one trusts.
    ///
    /// # Errors
    /// When something in the folder cannot be removed.
    pub fn sweep(&mut self) -> io::Result<usize> {
        if let Some(file) = &self.file {
            self.old = fs::read_to_string(file)
                .ok()
                .and_then(|text| List::parse(&text, &self.out))
                .unwrap_or_default();
            if let Err(error) = fs::remove_file(file)
                && error.kind() != io::ErrorKind::NotFound
            {
                self.old = List::default();
                self.file = None;
            }
        }
        let is_folder = match fs::symlink_metadata(&self.out) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => false,
            Err(error) => return Err(error),
            Ok(found) => found.is_dir(),
        };
        if !is_folder {
            self.old = List::default();
            return match remove(&self.out) {
                Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
                _ => Ok(0),
            };
        }
        let left: HashSet<String> = sweep_folder(&self.out, "", &self.old)?.into_iter().collect();
        let lost = |list: &HashMap<String, Kept>| list.keys().any(|path| !left.contains(path));
        if lost(&self.old.shared) {
            let gone: Vec<Key> = self
                .old
                .shared
                .iter()
                .filter(|(path, _)| !left.contains(*path))
                .map(|(_, kept)| kept.key)
                .collect();
            self.old.seeds.retain(|seed| !gone.contains(seed));
        }
        self.old.pages.retain(|path, _| left.contains(path));
        self.old.shared.retain(|path, _| left.contains(path));
        Ok(self.old.pages.len())
    }

    /// The places of the pages that have to be made again. `folder` is where they go in the output, such as "nl/", and
    /// the seed is about everything that a page depends on besides its own content.
    pub fn changed(&mut self, folder: &str, seed: &str, pages: &[&Page]) -> Vec<usize> {
        let seed = hash(&[seed]);
        self.seeds.insert(folder.to_string(), seed);
        if !self.old.shared.is_empty() {
            pages.iter().for_each(|page| self.clear_way(&path_of(folder, page)));
        }
        if !self.old.seeds.contains(&seed) {
            return (0..pages.len()).collect();
        }
        let keys: Vec<Option<Key>> = pages
            .par_iter()
            .map(|page| {
                let known = self.old.pages.get(&path_of(folder, page))?;
                let (json, held) = held::page_json(page).ok()?;
                let key = page_key(seed, &json, &held);
                let has_card = known
                    .about
                    .card
                    .as_ref()
                    .is_none_or(|card| self.old.shared.contains_key(card));
                (known.key == key && has_card).then_some(key)
            })
            .collect();
        let lists: Vec<String> = self
            .old
            .shared
            .iter()
            .filter(|(_, kept)| kept.key == seed)
            .map(|(path, _)| path.clone())
            .collect();
        self.shared.extend(lists.into_iter().map(|path| (path, seed)));
        let mut changed = Vec::new();
        for (place, (page, key)) in pages.iter().zip(keys).enumerate() {
            let path = path_of(folder, page);
            let about = self.old.pages.get(&path).map(|known| known.about.clone());
            let Some(key) = key else {
                changed.push(place);
                continue;
            };
            let about = about.unwrap_or_default();
            self.shared.extend(about.card.iter().map(|card| (card.clone(), 0)));
            if let Some(warnings) = &about.warnings {
                let known = self.warnings.entry(folder.to_string()).or_default();
                known.push(warnings.clone());
            }
            self.pages.insert(path, (key, about));
        }
        changed
    }

    /// The warnings of the pages that `changed` left out, in the order of the pages.
    pub fn warnings(&mut self, folder: &str) -> Vec<String> {
        self.warnings.remove(folder).unwrap_or_default()
    }

    /// Remembers what a page is made of. The file from before goes away, because writing over one takes longer.
    pub fn give(&mut self, folder: &str, place: usize, page: &Page, json: &str, held: &[String]) {
        let Some(seed) = self.seeds.get(folder).filter(|_| self.file.is_some()) else {
            return;
        };
        let made = Made {
            path: path_of(folder, page),
            key: page_key(*seed, json, held),
        };
        if self.old.pages.remove(&made.path).is_some() {
            let _ = fs::remove_file(self.out.join(&made.path));
        }
        self.given.insert((folder.to_string(), place), made);
    }

    /// A page that can stay next time.
    pub fn keep(&mut self, folder: &str, place: usize, about: About) {
        if let Some(Made { path, key }) = self.given.remove(&(folder.to_string(), place)) {
            self.shared.extend(about.card.iter().map(|card| (card.clone(), 0)));
            self.pages.insert(path, (key, about));
        }
    }

    /// The list of a large sidebar, which all pages of the folder share.
    pub fn keep_list(&mut self, folder: &str, path: String) {
        if let Some(seed) = self.seeds.get(folder) {
            self.shared.insert(path, *seed);
        }
    }

    /// Whether the last build left this file with this content, so that nobody has to write it. Otherwise the place is
    /// free afterwards. The key is about everything that the content depends on.
    pub fn claim(&mut self, path: &str, key: &str) -> bool {
        if self.file.is_none() {
            return false;
        }
        let key = hash(&[key]);
        let is_first = self.claimed.insert(path.to_string());
        let old = self.old.shared.get(path).map(|kept| kept.key);
        let name = path.rsplit('/').next().unwrap_or(path);
        if !is_first || WRITTEN_LATER.contains(&name) {
            self.shared.remove(path);
            self.forget(path);
            return false;
        }
        self.shared.insert(path.to_string(), key);
        if old == Some(key) {
            return true;
        }
        self.forget(path);
        if !self.old.shared.is_empty() || !self.old.pages.is_empty() {
            self.clear_way(path);
            self.clear_folder(path);
        }
        false
    }

    /// Writing over a file takes longer than writing a new one.
    fn forget(&mut self, path: &str) {
        if self.old.shared.remove(path).is_some() {
            let _ = fs::remove_file(self.out.join(path));
        }
    }

    /// Removes an old file with the name of a folder that this path is in.
    fn clear_way(&mut self, path: &str) {
        for (end, _) in path.match_indices('/') {
            self.forget(&path[..end]);
        }
    }

    /// Removes old files from a folder with the name of this new file.
    fn clear_folder(&mut self, path: &str) {
        let folder = self.out.join(path);
        if !fs::symlink_metadata(&folder).is_ok_and(|found| found.is_dir()) {
            return;
        }
        let inside = format!("{path}/");
        let is_used = self
            .pages
            .keys()
            .chain(self.shared.keys())
            .any(|file| file.starts_with(&inside))
            || self.given.values().any(|made| made.path.starts_with(&inside));
        if !is_used && fs::remove_dir_all(&folder).is_ok() {
            self.old.pages.retain(|file, _| !file.starts_with(&inside));
            self.old.shared.retain(|file, _| !file.starts_with(&inside));
        }
    }

    /// Removes the pages that the site does not have any more, and writes down what can stay next time. Call it once
    /// everything is written.
    ///
    /// # Errors
    /// When a page cannot be removed.
    pub fn finish(&mut self) -> io::Result<()> {
        let old = std::mem::take(&mut self.old);
        for (path, kept) in old.pages.iter().chain(&old.shared) {
            let is_used = self.pages.contains_key(path) || self.shared.contains_key(path);
            let file = self.out.join(path);
            if is_used || stamp(&file) != Some(kept.stamp) {
                continue;
            }
            fs::remove_file(&file)?;
            let above = file.ancestors().skip(1).take_while(|folder| *folder != self.out);
            for folder in above {
                if fs::remove_dir(folder).is_err() {
                    break;
                }
            }
        }
        let Some(file) = &self.file else {
            return Ok(());
        };
        let list = List {
            pages: self.stamped(
                self.pages
                    .par_iter()
                    .map(|(path, (key, about))| (path, *key, about.clone())),
            ),
            shared: self.stamped(self.shared.par_iter().map(|(path, key)| (path, *key, About::default()))),
            seeds: self.seeds.values().copied().collect(),
        };
        // Without the list the next build makes every page again, so failing to write it is no reason to stop.
        let _ = write_whole(file, &list.text(&self.out));
        Ok(())
    }

    fn stamped<'t>(&self, files: impl ParallelIterator<Item = (&'t String, Key, About)>) -> HashMap<String, Kept> {
        files
            .filter_map(|(path, key, about)| {
                let stamp = stamp(&self.out.join(path))?;
                Some((path.clone(), Kept { key, stamp, about }))
            })
            .collect()
    }
}

impl List {
    fn parse(text: &str, out: &Path) -> Option<Self> {
        let mut lines = text.lines();
        if lines.next()? != FORMAT || lines.next()? != out.to_str()? {
            return None;
        }
        let mut list = List::default();
        for line in lines {
            let mut parts = line.split('\t');
            let kind = parts.next()?;
            let key = Key::from_str_radix(parts.next()?, 16).ok()?;
            if kind == SEED {
                list.seeds.insert(key);
                continue;
            }
            let stamp = Stamp {
                bytes: parts.next()?.parse().ok()?,
                modified: parts.next()?.parse().ok()?,
            };
            let path = parts.next()?.to_string();
            let mut text = || parts.next().filter(|text| !text.is_empty()).map(str::to_string);
            let about = About {
                card: text(),
                warnings: text(),
            };
            let kept = Kept { key, stamp, about };
            match kind {
                PAGE => list.pages.insert(path, kept),
                SHARED => list.shared.insert(path, kept),
                _ => return None,
            };
        }
        Some(list)
    }

    fn text(&self, out: &Path) -> String {
        let mut text = format!("{FORMAT}\n{}\n", out.display());
        for seed in &self.seeds {
            text.push_str(&format!("{SEED}\t{seed:x}\n"));
        }
        let files = [(PAGE, &self.pages), (SHARED, &self.shared)];
        for (kind, (path, Kept { key, stamp, about })) in files
            .iter()
            .flat_map(|(kind, list)| list.iter().map(move |file| (kind, file)))
        {
            if path.contains(['\t', '\n', '\r']) {
                continue;
            }
            let Stamp { bytes, modified } = stamp;
            let card = about.card.as_deref().unwrap_or_default();
            let warnings = about.warnings.as_deref().unwrap_or_default();
            text.push_str(&format!(
                "{kind}\t{key:x}\t{bytes}\t{modified}\t{path}\t{card}\t{warnings}\n"
            ));
        }
        text
    }
}

/// Writes files that are not there yet from the last build. `folder` is as in `changed`.
///
/// # Errors
/// When a file cannot be written.
pub fn write(cache: &Mutex<PageCache>, folder: &str, files: &[File]) -> io::Result<()> {
    let keys: Vec<String> = files
        .par_iter()
        .map(|(_, content)| format!("{:x}", hash(&[content])))
        .collect();
    let (out, new) = {
        let mut cache = cache.lock().unwrap_or_else(PoisonError::into_inner);
        let new = files.iter().zip(keys).filter_map(|((path, content), key)| {
            let path = format!("{folder}{path}");
            (!cache.claim(&path, &key)).then_some((path, content))
        });
        let new: Vec<(String, &String)> = new.collect();
        (cache.out.clone(), new)
    };
    new.par_iter().try_for_each(|(path, content)| {
        let target = out.join(path);
        let written = match fs::write(&target, content) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                fs::create_dir_all(target.parent().unwrap_or(&out)).and_then(|()| fs::write(&target, content))
            }
            written => written,
        };
        written.map_err(|error| io::Error::new(error.kind(), format!("{path}: {error}")))
    })
}

fn path_of(folder: &str, page: &Page) -> String {
    format!("{folder}{}index.html", page.route.trim_start_matches('/'))
}

fn page_key(seed: Key, json: &str, held: &[String]) -> Key {
    let mut hasher = Xxh3::with_seed(0);
    hasher.update(&seed.to_le_bytes());
    for part in std::iter::once(json).chain(held.iter().map(String::as_str)) {
        hasher.update(&part.len().to_le_bytes());
        hasher.update(part.as_bytes());
    }
    hasher.digest128()
}

fn hash(parts: &[&str]) -> Key {
    let mut hasher = Xxh3::new();
    parts.iter().for_each(|part| hasher.update(part.as_bytes()));
    hasher.digest128()
}

fn stamp(file: &Path) -> Option<Stamp> {
    let found = fs::symlink_metadata(file).ok().filter(fs::Metadata::is_file)?;
    let modified = found.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(Stamp {
        bytes: found.len(),
        modified: modified.as_nanos(),
    })
}

/// Removes everything that is not in the list, and gives the paths of what stays. Links are removed, not followed.
fn sweep_folder(folder: &Path, inside: &str, list: &List) -> io::Result<Vec<String>> {
    let entries: Vec<_> = fs::read_dir(folder)?.collect::<io::Result<_>>()?;
    let left: Vec<Vec<String>> = entries
        .par_iter()
        .map(|entry| {
            let file = entry.path();
            let path = entry.file_name().to_str().map(|name| format!("{inside}{name}"));
            if entry.file_type()?.is_dir() {
                let left = match path {
                    Some(path) => sweep_folder(&file, &format!("{path}/"), list)?,
                    None => sweep_folder(&file, "\0", list)?,
                };
                if left.is_empty() {
                    fs::remove_dir(&file)?;
                }
                return Ok(left);
            }
            let known = path
                .as_ref()
                .and_then(|path| list.pages.get(path).or_else(|| list.shared.get(path)));
            if known.is_some_and(|known| stamp(&file) == Some(known.stamp)) {
                return Ok(path.into_iter().collect());
            }
            remove(&file)?;
            Ok(Vec::new())
        })
        .collect::<io::Result<_>>()?;
    Ok(left.into_iter().flatten().collect())
}

/// Removes a file or a link. Windows has another call for links to folders.
fn remove(file: &Path) -> io::Result<()> {
    match fs::remove_file(file) {
        Err(_) if cfg!(windows) && file.is_symlink() => fs::remove_dir(file),
        result => result,
    }
}

/// Another build can read the list at the same time.
fn write_whole(file: &Path, text: &str) -> io::Result<()> {
    if let Some(folder) = file.parent() {
        fs::create_dir_all(folder)?;
    }
    let part = file.with_extension(format!("{}.part", std::process::id()));
    fs::write(&part, text)?;
    fs::rename(&part, file)
}
