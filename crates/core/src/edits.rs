//! An edit looks only at what can change by it. The result has to be the same as after reading the whole site again.

use std::fs;
use std::path::Path;

use crate::content::Content;
use crate::{Engine, Options};

const FILES: [&str; 13] = [
    "index.md",
    "guide/index.md",
    "guide/01-a.md",
    "guide/a.md",
    "guide/b.md",
    "blog/one.md",
    "blog/index.md",
    "blog/tags/lamp.md",
    "glossary/lamp.md",
    "guide/x.png",
    "notes.md",
    "data/tags.yml",
    "data/authors.yml",
];

/// For the files in `data`, by the keys that the posts use.
const DATA: [&str; 3] = [
    "lamp:\n  label: Lamps and lanterns\nada:\n  name: Ada Lovelace\n",
    "lamp:\n  label: Bulbs\n  description: They give light\nada:\n  name: Ada\n",
    "lamp: [broken\n",
];

const TEXTS: [&str; 20] = [
    "# One\n\n[a](/guide/a/#part) [b](./b.md) ![x](/guide/x.png)\n",
    "# Two\n\n## Part\n\nText\n",
    "# Two\n\n## Other\n\n:term[Lamp] [gone](/guide/gone/)\n",
    "---\ntitle: Dated\ndate: 2026-01-02\n---\n\nText\n",
    "---\ntitle: Posted\ndate: 2026-01-03\ntags: [lamp, Big news]\nauthors: ada\n---\n\nText\n",
    "---\ntitle: Posted\ndate: 2026-01-03\ntags: [lamp, Big news]\nauthors: ada\n---\n\nText\n\n## Later\n\n[a](/guide/a/)\n",
    "# Blog\n\n::posts\n",
    "# Lamps\n\n::posts{tag=lamp}\n",
    "---\ndraft: true\n---\n\n# Draft\n",
    "# Terms\n\n<Glossary />\n",
    "# Broken\n\n[self](#none) [near](/guide/aa/) [^1]\n",
    "# Card\n\n<Page to=\"/guide/a/\" /> <Page to=\"/guide/b/#part\" />\n",
    "# Changes\n\n:::update[1.0]{date=\"2026-01-01\"}\nText\n:::\n",
    "---\ntitle: Lamp\naliases: [bulb]\ndescription: Gives light\n---\n",
    "---\nsidebar: false\n---\n\n# Hidden\n",
    "::include{file=\"/notes.md\"}\n",
    "",
    "# One\n\nOther text\n",
    "# Text :term[bulb]\n",
    "---\nredirectFrom: /old/\nfeed: false\n---\n\n# Old\n",
];

fn engine(dir: &Path) -> Engine {
    let mut engine = Engine::new(Options {
        content: Content::new(dir),
        base: "/".into(),
        variables: None,
        highlight: false,
        code_links: [("lamp()".to_string(), "/guide/b/#part".to_string())].into(),
        math: None,
        quotes: None,
        git: None,
        images: true,
        drafts: false,
        fields: None,
        auto_terms: true,
        elsewhere: Vec::new(),
        api: Default::default(),
    });
    engine.load().unwrap();
    engine
}

fn state(engine: &Engine) -> Vec<String> {
    let pages = engine
        .pages_at((0..1000).collect())
        .map(|(_, page)| serde_json::to_string(page).unwrap());
    let problems = engine.diagnostics().iter().map(|problem| format!("{problem:?}"));
    pages
        .chain(problems)
        .chain([
            serde_json::to_string(&engine.navigation()).unwrap(),
            serde_json::to_string(engine.posts()).unwrap(),
        ])
        .collect()
}

#[test]
fn edits_give_the_same_site_as_a_fresh_start() {
    let dir = std::env::temp_dir().join(format!("pancakemd-edits-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    for folder in ["guide", "blog/tags", "glossary", "data"] {
        fs::create_dir_all(dir.join(folder)).unwrap();
    }
    let mut edited = engine(&dir);
    let mut random = 0x9E37_79B9_7F4A_7C15_u64;
    let mut below = |limit: usize| {
        random ^= random << 13;
        random ^= random >> 7;
        random ^= random << 17;
        usize::try_from(random % limit as u64).unwrap()
    };
    let mut steps = Vec::new();
    for _ in 0..600 {
        let files: Vec<&str> = (0..=below(8) / 5).map(|_| FILES[below(FILES.len())]).collect();
        for file in &files {
            let texts = if file.starts_with("data/") {
                &DATA[..]
            } else {
                &TEXTS[..]
            };
            let choice = below(texts.len() + 2);
            steps.push((*file, choice));
            match texts.get(choice) {
                Some(text) => fs::write(dir.join(file), text).unwrap(),
                None => drop(fs::remove_file(dir.join(file))),
            }
        }
        edited.update(&files);
        let recent = &steps[steps.len().saturating_sub(6)..];
        assert_eq!(state(&edited), state(&engine(&dir)), "after {recent:?}");
    }
    fs::remove_dir_all(&dir).unwrap();
}
