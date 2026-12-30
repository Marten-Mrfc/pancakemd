//! Turns the HTML of a page into its file: adds the scripts and styles that it needs and fills in the sidebar.

use std::collections::BTreeMap;
use std::io::IoSlice;

use memchr::memmem;
use serde::Deserialize;

use crate::held::{self, Shared};

const DOCTYPE: &[u8] = b"<!doctype html>";
const HEAD_END: &[u8] = b"</head>";

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PageParts {
    /// In the order in which their tags and styles go in the page.
    pub files: Vec<PartFile>,
    /// Styles of every page. Without them pages link to stylesheets.
    pub styles: Option<String>,
    /// The link that the styles take the place of.
    pub link: String,
    /// Stands in the HTML where the sidebar goes.
    pub sidebar: String,
}

/// A script or stylesheet that only the pages that need it get.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PartFile {
    /// A page needs the file when its HTML has one of these texts and no small letter after it.
    pub triggers: Vec<String>,
    /// The element that loads it.
    pub tag: String,
    /// Elements for what the file loads itself. Files can share these, and a page gets each once.
    pub preloads: Vec<String>,
    /// The element with its styles.
    pub style: String,
}

/// A page as the render workers leave it.
#[derive(Debug, Default)]
pub struct PageHtml {
    pub html: String,
    /// Empty for a page without one.
    pub sidebar: Vec<u8>,
    /// What scripts add to the page.
    pub later: String,
    /// The texts for the marks in the HTML.
    pub held: Vec<String>,
}

pub struct PageFiles {
    parts: PageParts,
    finder: Finder,
    link: memmem::Finder<'static>,
    sidebar: memmem::Finder<'static>,
}

/// Finds the files that a page needs. Nearly every trigger has `ANCHOR` in it, and jumping from one to the next takes a
/// fifth of the time of reading the whole page.
struct Finder {
    anchor: memmem::Finder<'static>,
    /// Triggers with the anchor in them, by the letter after it.
    anchored: Vec<Vec<Anchored>>,
    /// The other triggers, with the files that need them.
    others: Vec<(memmem::Finder<'static>, Vec<usize>)>,
}

const ANCHOR: &str = "pc-";

struct Anchored {
    before: Vec<u8>,
    after: Vec<u8>,
    files: Vec<usize>,
}

impl PageFiles {
    #[must_use]
    pub fn new(parts: PageParts) -> Self {
        PageFiles {
            finder: Finder::new(&parts.files),
            link: memmem::Finder::new(&parts.link).into_owned(),
            sidebar: memmem::Finder::new(&parts.sidebar).into_owned(),
            parts,
        }
    }

    /// A text that pages can have by its number.
    #[must_use]
    pub fn shared(&self, text: String) -> Shared {
        let mut used = vec![false; self.parts.files.len()];
        self.finder.mark(text.as_bytes(), &mut used);
        let needs = (0..used.len()).filter(|file| used[*file]).collect();
        Shared { text, needs }
    }

    /// The file in pieces.
    #[must_use]
    pub fn pieces<'p>(&'p self, page: &'p PageHtml, shared: &'p [Shared]) -> Vec<&'p [u8]> {
        let html = page.html.as_bytes();
        let used = self.used(page, shared);
        let mut pieces = vec![DOCTYPE];
        let push = |text: &'p [u8], pieces: &mut Vec<&'p [u8]>| {
            held::fill(text, &page.held, shared, |part| pieces.push(part));
        };
        let head = memmem::find(html, HEAD_END);
        let link = self.parts.styles.as_ref().and_then(|_| self.link.find(html));
        let mut at = 0;
        let mut places = [head.map(|at| (at, false)), link.map(|at| (at, true))];
        places.sort_unstable();
        for (place, is_link) in places.into_iter().flatten() {
            push(&html[at..place], &mut pieces);
            at = place;
            if is_link {
                self.push_styles(&mut pieces, &used);
                at += self.parts.link.len();
                continue;
            }
            self.push_tags(&mut pieces, &used);
            if link.is_none() && self.parts.styles.is_some() {
                self.push_styles(&mut pieces, &used);
            }
        }
        let rest = &html[at..];
        let mut from = 0;
        if !self.parts.sidebar.is_empty() {
            for place in self.sidebar.find_iter(rest) {
                push(&rest[from..place], &mut pieces);
                pieces.push(&page.sidebar);
                from = place + self.parts.sidebar.len();
            }
        }
        push(&rest[from..], &mut pieces);
        pieces.retain(|piece| !piece.is_empty());
        pieces
    }

    fn used(&self, page: &PageHtml, shared: &[Shared]) -> Vec<&PartFile> {
        let mut used = vec![false; self.parts.files.len()];
        for text in [&page.html, &page.later].into_iter().chain(&page.held) {
            self.finder.mark(text.as_bytes(), &mut used);
        }
        let everywhere = held::marks(page.html.as_bytes()).filter(|mark| mark.is_shared);
        for file in everywhere
            .filter_map(|mark| shared.get(mark.number))
            .flat_map(|text| &text.needs)
        {
            used[*file] = true;
        }
        let files = self.parts.files.iter().zip(used);
        files.filter_map(|(file, used)| used.then_some(file)).collect()
    }

    fn push_styles<'p>(&'p self, pieces: &mut Vec<&'p [u8]>, used: &[&'p PartFile]) {
        pieces.push(self.parts.styles.as_deref().unwrap_or_default().as_bytes());
        pieces.extend(used.iter().map(|file| file.style.as_bytes()));
    }

    fn push_tags<'p>(&'p self, pieces: &mut Vec<&'p [u8]>, used: &[&'p PartFile]) {
        pieces.extend(used.iter().map(|file| file.tag.as_bytes()));
        let mut known: Vec<&str> = Vec::new();
        for preload in used.iter().flat_map(|file| &file.preloads) {
            if !known.contains(&preload.as_str()) {
                known.push(preload);
                pieces.push(preload.as_bytes());
            }
        }
    }
}

impl Finder {
    fn new(files: &[PartFile]) -> Self {
        let mut triggers: BTreeMap<&str, Vec<usize>> = BTreeMap::new();
        for (number, file) in files.iter().enumerate() {
            for trigger in file.triggers.iter().filter(|trigger| !trigger.is_empty()) {
                triggers.entry(trigger).or_default().push(number);
            }
        }
        let mut anchored: Vec<Vec<Anchored>> = (0..=u8::MAX).map(|_| Vec::new()).collect();
        let mut others = Vec::new();
        for (trigger, files) in triggers {
            let parts = trigger.split_once(ANCHOR);
            let Some((before, after)) = parts.filter(|(_, after)| !after.is_empty()) else {
                others.push((memmem::Finder::new(trigger).into_owned(), files));
                continue;
            };
            anchored[usize::from(after.as_bytes()[0])].push(Anchored {
                before: before.into(),
                after: after.into(),
                files,
            });
        }
        Finder {
            anchor: memmem::Finder::new(ANCHOR),
            anchored,
            others,
        }
    }

    /// Finds whole names: "pc-update" is in "pc-update-date", but not in "pc-updated".
    fn mark(&self, html: &[u8], used: &mut [bool]) {
        let is_end = |at: usize| !html.get(at).is_some_and(u8::is_ascii_lowercase);
        let mut mark = |files: &[usize]| files.iter().for_each(|file| used[*file] = true);
        for at in self.anchor.find_iter(html) {
            let (before, after) = (&html[..at], &html[at + ANCHOR.len()..]);
            let Some(first) = after.first() else {
                break;
            };
            for trigger in &self.anchored[usize::from(*first)] {
                let end = at + ANCHOR.len() + trigger.after.len();
                if after.starts_with(&trigger.after) && is_end(end) && before.ends_with(&trigger.before) {
                    mark(&trigger.files);
                }
            }
        }
        for (trigger, files) in &self.others {
            let mut from = 0;
            while let Some(at) = trigger.find(&html[from..]) {
                if is_end(from + at + trigger.needle().len()) {
                    mark(files);
                    break;
                }
                from += at + 1;
            }
        }
    }
}

/// Writes all of the pieces. One call to the system is enough for most files.
///
/// # Errors
/// When the system cannot write.
pub fn write_pieces(mut file: impl std::io::Write, pieces: &[&[u8]]) -> std::io::Result<()> {
    let mut slices: Vec<IoSlice> = pieces.iter().map(|piece| IoSlice::new(piece)).collect();
    let mut left = &mut slices[..];
    while !left.is_empty() {
        match file.write_vectored(left) {
            Ok(0) => return Err(std::io::ErrorKind::WriteZero.into()),
            Ok(written) => IoSlice::advance_slices(&mut left, written),
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {}
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(name: &str, triggers: &[&str]) -> PartFile {
        PartFile {
            triggers: triggers.iter().map(ToString::to_string).collect(),
            tag: format!("[{name}.js]"),
            preloads: vec!["[shared.js]".into()],
            style: format!("[{name}.css]"),
        }
    }

    fn page(inline: bool, html: &str, sidebar: &str, later: &str) -> String {
        let files = PageFiles::new(PageParts {
            files: vec![
                file("tabs", &["pc-tabs", "data-pc-tabs"]),
                file("update", &["pc-update", "pc-up"]),
                file("picture", &["<img"]),
            ],
            styles: inline.then(|| "[style.css]".into()),
            link: "<link>".into(),
            sidebar: "<!--sidebar-->".into(),
        });
        let page = PageHtml {
            html: html.into(),
            sidebar: sidebar.into(),
            later: later.into(),
            held: html
                .contains("\u{2}0")
                .then(|| "<b class=pc-tabs>".into())
                .into_iter()
                .collect(),
        };
        let shared = ["<i>", "<b class=pc-update>"].map(|text| files.shared(text.into()));
        let pieces = files.pieces(&page, &shared);
        let mut out = Vec::new();
        write_pieces(&mut out, &pieces).expect("memory");
        String::from_utf8(out).expect("text")
    }

    #[test]
    fn a_page_gets_the_files_that_it_needs() {
        let html = "<head><link></head><p data-pc-tabs><i class=\"pc-update-date\">";
        assert_eq!(
            page(true, html, "", ""),
            "<!doctype html><head>[style.css][tabs.css][update.css][tabs.js][update.js][shared.js]</head>\
             <p data-pc-tabs><i class=\"pc-update-date\">"
        );
        assert!(page(false, html, "", "").contains("<head><link>[tabs.js][update.js][shared.js]</head>"));
    }

    #[test]
    fn names_are_found_whole() {
        assert!(!page(true, "<head></head>pc-updated pc-tabsy", "", "").contains(".js"));
        assert!(page(true, "<head></head>pc-updated pc-update", "", "").contains("[update.js]"));
        assert!(page(true, "<head></head>pc-up-dated", "", "").contains("[update.js]"));
        assert!(page(true, "<head></head>", "", "<img").contains("[picture.js]"));
    }

    #[test]
    fn the_sidebar_goes_everywhere_it_is_asked_for() {
        let html = "<head></head>a<!--sidebar-->b<!--sidebar-->c";
        assert_eq!(
            page(false, html, "<nav>", ""),
            "<!doctype html><head></head>a<nav>b<nav>c"
        );
        assert_eq!(page(false, html, "", ""), "<!doctype html><head></head>abc");
        assert_eq!(
            page(false, "<head></head>\u{2}0\u{2}<!--sidebar-->\u{2}0\u{2}", "-", ""),
            "<!doctype html><head>[tabs.js][shared.js]</head><b class=pc-tabs>-<b class=pc-tabs>"
        );
        assert_eq!(page(true, "no head", "", ""), "<!doctype html>no head");
        assert_eq!(
            page(true, "<head></head>", "", ""),
            "<!doctype html><head>[style.css]</head>"
        );
    }

    #[test]
    fn a_text_for_every_page_brings_its_files() {
        let html = "<head>\u{2}s0\u{2}<link></head>\u{2}s1\u{2}\u{2}s0\u{2}";
        assert_eq!(
            page(true, html, "", ""),
            "<!doctype html><head><i>[style.css][update.css][update.js][shared.js]</head><b class=pc-update><i>"
        );
    }

    #[test]
    fn finds_what_a_plain_search_finds() {
        let triggers = [
            "pc-a",
            "pc-ab",
            "pc-a-b",
            "data-pc-a",
            "class=\"pc-b\"",
            "<img",
            "xpc-",
            "pc-pc-a",
            "aa",
        ];
        let files: Vec<PartFile> = triggers.iter().map(|trigger| file(trigger, &[trigger])).collect();
        let finder = Finder::new(&files);
        let bits = [
            "pc-", "a", "b", "-", "data-", "class=\"", "\"", "<img", "x", " ", "t", "é",
        ];
        let mut seed = 1_u32;
        for _ in 0..20_000 {
            let mut html = String::new();
            for _ in 0..12 {
                seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12345);
                html += bits[(seed >> 16) as usize % bits.len()];
            }
            let mut used = [false; 9];
            finder.mark(html.as_bytes(), &mut used);
            let is_there = |trigger: &str| {
                (0..html.len()).any(|at| {
                    let rest = html.as_bytes()[at..].strip_prefix(trigger.as_bytes());
                    rest.is_some_and(|rest| !rest.first().is_some_and(u8::is_ascii_lowercase))
                })
            };
            assert_eq!(used, triggers.map(is_there), "{html}");
        }
    }
}
