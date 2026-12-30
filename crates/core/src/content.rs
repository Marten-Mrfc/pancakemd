//! Where the pages and files of a site come from: one folder, or a translation that falls back to the original.

use std::hash::{DefaultHasher, Hasher};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use crate::changelog;
use crate::code::files;
use crate::foreign::{self, Role, names::Names, site_values::SiteValues};
use crate::notebook;
use crate::notion;
use crate::project::{FROM_NOTEBOOK, FRONT, OUTSIDE, Project};
use crate::route;

const MEDIA: &[&str] = &[
    "png", "jpg", "jpeg", "webp", "avif", "gif", "svg", "ico", "mp4", "webm", "mov", "mp3", "ogg", "wav", "woff",
    "woff2", "ttf", "otf", "pdf",
];

/// The content that is used where a translation has no file of its own.
#[derive(Debug, Clone)]
pub struct Fallback {
    pub dir: PathBuf,
    /// Base path of the original site, where its images and other files are published.
    pub base: String,
    /// Language code, for the quotation marks.
    pub language: String,
}

#[derive(Debug, Clone, Default)]
pub struct Content {
    pub dir: PathBuf,
    pub fallback: Option<Fallback>,
    /// Paths that are not part of this site, such as translations, or the output when the project itself is the content.
    pub exclude: Vec<String>,
    /// Only take media files besides pages, for when the content folder is a whole project.
    pub media_only: bool,
    /// Made when the first page asks for it, because most sites have no links by name.
    pub names: OnceLock<Arc<Names>>,
    pub vault: OnceLock<bool>,
    /// The settings of DocFX in the content folder, or nothing.
    pub docfx: OnceLock<String>,
    pub quarto: OnceLock<bool>,
    pub logseq: OnceLock<bool>,
    /// Folders of Jekyll that start with an underscore and are published all the same.
    pub collections: OnceLock<Vec<String>>,
    /// Values of `{{ site.name }}` by that name.
    pub site_values: Arc<Mutex<SiteValues>>,
    /// The repository that the content folder is in.
    pub project: Option<Project>,
}

/// How many folders above the content may hold the settings of Obsidian.
const VAULT_DEPTH: usize = 3;

impl Content {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Content {
            dir: dir.into(),
            ..Content::default()
        }
    }

    pub fn path(&self, file: &str) -> PathBuf {
        self.outside_file(file)
            .unwrap_or_else(|| self.folder_of(file).join(file))
    }

    /// The file behind an address: next to the pages, or in a public folder.
    pub fn asset(&self, file: &str) -> PathBuf {
        let path = self.path(file);
        if path.exists() {
            return path;
        }
        self.path(&public(file))
    }

    /// The content folder that a file comes from.
    pub fn folder_of(&self, file: &str) -> &Path {
        match &self.fallback {
            Some(fallback) if self.falls_back(file) => &fallback.dir,
            _ => &self.dir,
        }
    }

    /// The text of a file. A page comes in PancakeMD's own Markdown, whatever it was written for.
    pub fn read(&self, file: &str) -> std::io::Result<String> {
        let text = unix_lines(decode(std::fs::read(self.path(file))?));
        if notebook::is_notebook(file) {
            let text = notebook::to_markdown(&text, &|bytes, extension| self.save_picture(bytes, extension));
            return Ok(foreign::normalize(text, file, self, Role::Page));
        }
        if notion::is_database(file) {
            return Ok(notion::table(&text, file, self.folder_of(file)));
        }
        let text = if notion::is_export(file) {
            notion::tidy(&text)
        } else {
            text
        };
        Ok(match route::is_markdown(file) {
            true if changelog::is_changelog(file) => foreign::normalize(text, file, self, Role::Changelog),
            true => foreign::normalize(text, file, self, Role::Page),
            false => text,
        })
    }

    /// Keeps a picture from a notebook as a file, so that it is published and made smaller like any other.
    fn save_picture(&self, bytes: &[u8], extension: &str) -> Option<String> {
        let cache = self.project.as_ref()?.cache.as_ref()?;
        let mut hasher = DefaultHasher::new();
        hasher.write(bytes);
        let name = format!("{FROM_NOTEBOOK}{:016x}.{extension}", hasher.finish());
        let file = cache.join(&name);
        if !file.exists() {
            std::fs::create_dir_all(cache).ok()?;
            std::fs::write(&file, bytes).ok()?;
        }
        Some(format!("/{OUTSIDE}{name}"))
    }

    /// The text of a file that a page includes, from anywhere in the repository. Its headings keep their levels.
    pub fn part(&self, file: &str) -> Option<String> {
        let text = unix_lines(files::read(self, file)?);
        Some(match route::is_markdown(file) {
            true => foreign::normalize(text, file, self, Role::Part),
            false => text,
        })
    }

    /// Finds files for links that have only a name.
    pub fn names(&self) -> &Names {
        self.names
            .get_or_init(|| Arc::new(Names::new(self.files().unwrap_or_default())))
    }

    /// Looks for files again at the next link by name. Returns the pages with such links.
    pub fn forget_names(&mut self) -> Vec<String> {
        let names = self.names.take();
        names.map_or_else(Vec::new, |names| names.users().into_iter().collect())
    }

    /// Whether these are the notes of Obsidian.
    pub fn is_vault(&self) -> bool {
        *self.vault.get_or_init(|| {
            let folders = self.dir.ancestors().take(VAULT_DEPTH);
            folders.map(|dir| dir.join(".obsidian")).any(|dir| dir.is_dir())
        })
    }

    /// Whether these are the notes of Logseq, which has its settings beside them.
    pub fn is_logseq(&self) -> bool {
        *self.logseq.get_or_init(|| {
            let mut folders = self.dir.ancestors().take(2);
            folders.any(|dir| dir.join("logseq/config.edn").is_file())
        })
    }

    /// Whether these are the pages of a project of Quarto or bookdown.
    pub fn is_quarto(&self) -> bool {
        *self.quarto.get_or_init(|| {
            let names = ["_quarto.yml", "_bookdown.yml"];
            names.iter().any(|name| self.dir.join(name).is_file())
        })
    }

    /// Whether the folder was not made for this site.
    pub fn is_loose(&self) -> bool {
        self.project.as_ref().is_some_and(|project| project.is_loose)
    }

    /// Someone else's repository can have links to files of the person who builds it. Those stay where they are.
    pub fn may_use(&self, path: &str, file: &Path) -> bool {
        !self.is_loose() || files::is_inside(self, path, file)
    }

    /// Whether a file only has text for other pages.
    pub fn is_partial(&self, source: &str) -> bool {
        if !route::is_partial(source) {
            return false;
        }
        let inside = source.strip_prefix('_').and_then(|path| path.split_once('/'));
        inside.is_none_or(|(folder, rest)| {
            route::is_partial(rest) || !self.collections().iter().any(|name| name == folder)
        })
    }

    fn collections(&self) -> &[String] {
        self.collections.get_or_init(|| {
            if !self.project.as_ref().is_some_and(|project| project.is_loose) {
                return Vec::new();
            }
            let mut folders = self.dir.ancestors().take(2).map(|dir| dir.join("_config.yml"));
            let Some(text) = folders.find_map(|file| std::fs::read_to_string(file).ok()) else {
                return Vec::new();
            };
            let settings: serde_json::Value = serde_norway::from_str(&text).unwrap_or_default();
            let all = settings["collections"].as_object().into_iter().flatten();
            let shown = all.filter(|(_, settings)| settings["output"] == true);
            let shown = shown.map(|(name, _)| name.clone());
            shown.chain(std::iter::once("posts".to_string())).collect()
        })
    }

    pub fn docfx(&self) -> &str {
        self.docfx
            .get_or_init(|| std::fs::read_to_string(self.dir.join("docfx.json")).unwrap_or_default())
    }

    /// Whether the file exists only in the original.
    pub fn falls_back(&self, file: &str) -> bool {
        self.fallback.as_ref().is_some_and(|original| {
            !self.is_excluded(file) && !self.dir.join(file).exists() && original.dir.join(file).exists()
        })
    }

    /// The base path under which a file is published.
    pub fn base_of<'b>(&'b self, file: &str, base: &'b str) -> &'b str {
        match &self.fallback {
            Some(fallback) if self.falls_back(file) || self.falls_back(&public(file)) => &fallback.base,
            _ => base,
        }
    }

    pub fn is_excluded(&self, file: &str) -> bool {
        self.exclude.iter().any(|path| {
            file.strip_prefix(path.as_str())
                .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
        })
    }

    pub fn is_wanted(&self, file: &str) -> bool {
        !self.media_only || route::is_page(file) || file.starts_with(route::PUBLIC) || is_media(file)
    }

    /// A README is the page of its folder, unless the folder has an index.
    pub fn is_shadowed(&self, page: &str) -> bool {
        let folder = route::parent_dir(page);
        let has = |index: &str| self.path(&route::resolve(folder, index)).is_file();
        route::is_second_index(page) && route::MARKDOWN.iter().any(|end| has(&format!("index{end}")))
            || route::is_readme(page) && has(route::HUGO_INDEX)
    }

    /// The README whose place an index page takes, or gives back when it is removed.
    pub fn readme_beside(&self, page: &str) -> Option<String> {
        if !route::is_index(page) || route::is_readme(page) {
            return None;
        }
        let folder = route::parent_dir(page);
        let dirs = [Some(&self.dir), self.fallback.as_ref().map(|fallback| &fallback.dir)];
        let entries = dirs
            .into_iter()
            .flatten()
            .filter_map(|dir| std::fs::read_dir(dir.join(folder)).ok());
        entries
            .flat_map(|entries| entries.flatten())
            .map(|entry| route::resolve(folder, &entry.file_name().to_string_lossy()))
            .find(|path| path != page && route::is_second_index(path))
    }

    /// All files, with the ones that only the original has. Each folder is searched once.
    pub fn files(&self) -> std::io::Result<Vec<String>> {
        let mut files = Vec::new();
        self.walk(&self.dir, "", &mut files)?;
        if self.front().is_some() {
            files.push(FRONT.to_string());
        }
        if let Some(fallback) = &self.fallback {
            let own: std::collections::HashSet<String> = files.iter().cloned().collect();
            let mut original = Vec::new();
            self.walk(&fallback.dir, "", &mut original)?;
            files.extend(original.into_iter().filter(|file| !own.contains(file)));
        }
        Ok(files)
    }

    fn walk(&self, dir: &Path, prefix: &str, out: &mut Vec<String>) -> std::io::Result<()> {
        if self.fallback.is_some() && !dir.exists() {
            return Ok(());
        }
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if is_ignored(&name) {
                continue;
            }
            let rel = if prefix.is_empty() {
                name.clone()
            } else {
                format!("{prefix}/{name}")
            };
            if self.is_excluded(&rel) {
                continue;
            }
            if entry.file_type()?.is_dir() {
                self.walk(&entry.path(), &rel, out)?;
                continue;
            }
            let leaves = || entry.file_type().is_ok_and(|kind| kind.is_symlink()) && !self.may_use(&rel, &entry.path());
            if self.is_wanted(&rel) && !leaves() {
                out.push(rel);
            }
        }
        Ok(())
    }
}

pub fn is_media(file: &str) -> bool {
    file.rsplit_once('.')
        .is_some_and(|(_, extension)| MEDIA.contains(&extension.to_ascii_lowercase().as_str()))
}

fn public(file: &str) -> String {
    format!("{}{file}", route::PUBLIC)
}

/// Where `security.txt` and the files of other standards belong, so it is published although it starts with a dot.
const WELL_KNOWN: &str = ".well-known";

pub fn is_ignored(source: &str) -> bool {
    source.is_empty()
        || source
            .split('/')
            .any(|name| (name.starts_with('.') && name != ".." && name != WELL_KNOWN) || name == "node_modules")
}

/// Reads UTF-8, UTF-16 with a mark in front, and otherwise the old encoding of Windows, which never fails.
pub(crate) fn decode(bytes: Vec<u8>) -> String {
    let wide = |of: fn([u8; 2]) -> u16| {
        let units: Vec<u16> = bytes[2..].as_chunks::<2>().0.iter().map(|pair| of(*pair)).collect();
        String::from_utf16_lossy(&units)
    };
    match bytes.as_slice() {
        [0xff, 0xfe, ..] => return wide(u16::from_le_bytes),
        [0xfe, 0xff, ..] => return wide(u16::from_be_bytes),
        [0xef, 0xbb, 0xbf, rest @ ..] => return decode(rest.to_vec()),
        _ => {}
    }
    String::from_utf8(bytes).unwrap_or_else(|error| error.as_bytes().iter().map(|byte| windows_1252(*byte)).collect())
}

fn windows_1252(byte: u8) -> char {
    const HIGH: [char; 32] = [
        '€', '\u{81}', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '\u{8d}', 'Ž', '\u{8f}', '\u{90}', '‘',
        '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', '\u{9d}', 'ž', 'Ÿ',
    ];
    match byte {
        0x80..=0x9f => HIGH[usize::from(byte - 0x80)],
        _ => char::from(byte),
    }
}

/// Files from Windows end their lines with two characters. One form keeps the output the same everywhere.
fn unix_lines(text: String) -> String {
    if text.contains('\r') {
        text.replace("\r\n", "\n")
    } else {
        text
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Engine, Options, git::History};
    use std::fs;

    fn write(root: &Path, file: &str, text: &str) {
        let path = root.join(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    fn options(content: Content, base: &str) -> Options {
        Options {
            content,
            base: base.into(),
            variables: None,
            highlight: false,
            code_links: Default::default(),
            math: None,
            quotes: None,
            auto_terms: true,
            git: None::<History>,
            images: true,
            drafts: false,
            fields: None,
            elsewhere: Vec::new(),
            api: Default::default(),
        }
    }

    #[test]
    fn reads_other_encodings() {
        assert_eq!(decode(b"caf\xe9 \x93a\x94".to_vec()), "café “a”");
        assert_eq!(decode(b"\xff\xfeh\0i\0".to_vec()), "hi");
        assert_eq!(decode("\u{feff}é".into()), "é");
    }

    #[test]
    fn a_project_is_filtered() {
        let content = Content {
            exclude: vec!["dist".into(), "site/out".into()],
            media_only: true,
            ..Content::default()
        };
        assert!(content.is_excluded("dist/a.md"));
        assert!(content.is_excluded("site/out"));
        assert!(!content.is_excluded("site/output.md"));
        assert!(!content.is_excluded("docs/dist/a.md"));
        assert!(content.is_wanted("docs/Logo.PNG"));
        assert!(!content.is_wanted("package.json"));
        assert!(Content::default().is_wanted("data.json"));
    }

    #[test]
    fn a_translation_falls_back_to_the_original() {
        let dir = std::env::temp_dir().join(format!("pancakemd-content-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        write(
            &dir,
            "index.md",
            "# Home\n\n[Nederlands](/nl/) and [two](guide/02-two.md)",
        );
        write(&dir, "guide/01-one.md", "# One\n\n![](./a.svg) [broken](./none.md)");
        write(&dir, "guide/02-two.md", "# Two\n\n[Start](../index.md)");
        write(&dir, "guide/a.svg", "<svg/>");
        write(&dir, "public/logo.svg", "<svg/>");
        write(
            &dir,
            "nl/guide/01-one.md",
            "# Een\n\n![](./a.svg) ![](../../guide/a.svg) ![](/logo.svg) [twee](./02-two.md)",
        );

        let mut main = Engine::new(Options {
            auto_terms: true,
            elsewhere: vec!["nl".into()],
            api: Default::default(),
            ..options(
                Content {
                    exclude: vec!["nl".into()],
                    ..Content::new(&dir)
                },
                "/",
            )
        });
        assert_eq!(main.load().unwrap().pages, 3);
        assert_eq!(main.diagnostics().len(), 1);
        assert!(main.update(&["nl/guide/01-one.md"]).routes.is_empty());

        let translated = dir.join("nl/guide/02-two.md");
        let mut dutch = Engine::new(options(
            Content {
                dir: dir.join("nl"),
                fallback: Some(Fallback {
                    dir: dir.clone(),
                    base: "/".into(),
                    language: "en".into(),
                }),
                exclude: vec!["nl".into()],
                ..Content::default()
            },
            "/nl/",
        ));
        assert_eq!(dutch.load().unwrap().pages, 3);
        assert!(dutch.diagnostics().is_empty(), "{:?}", dutch.diagnostics());
        assert!(dutch.assets().is_empty());
        let one = dutch.page("/guide/one/").unwrap();
        assert!(!one.fallback);
        assert_eq!(one.body.html.matches("src=\"/guide/a.svg\"").count(), 2);
        assert!(one.body.html.contains("src=\"/logo.svg\""));
        assert!(one.body.html.contains("href=\"/nl/guide/two/\""));
        assert!(dutch.page("/guide/two/").unwrap().fallback);
        assert!(dutch.page("/guide/two/").unwrap().body.html.contains("href=\"/nl/\""));

        fs::write(&translated, "# Twee").unwrap();
        dutch.update(&["guide/02-two.md"]);
        let two = dutch.page("/guide/two/").unwrap();
        assert!(!two.fallback && two.title == "Twee");
        fs::remove_file(&translated).unwrap();
        dutch.update(&["guide/02-two.md"]);
        assert!(dutch.page("/guide/two/").unwrap().fallback);
        fs::remove_dir_all(&dir).unwrap();
    }
}
