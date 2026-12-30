use serde_json::Map;

use crate::code::links::CodeLinks;
use crate::content::Content;
use crate::glossary;
use crate::inline::Variables;
use crate::markdown::{Fragment, SLOT};
use crate::page::{self, Page, PageOptions};
use crate::typography::Quotes;

const PIECES: [&str; 101] = [
    "lamp ",
    ":term[Lamp]",
    "\"",
    "'",
    "...",
    ": ",
    "text ",
    "word",
    " ",
    "\n",
    "\n\n",
    "\n",
    "\n\n",
    "    ",
    "  ",
    "\t",
    "# ",
    "## ",
    "### ",
    "- ",
    "1. ",
    "* ",
    "> ",
    "> [!NOTE]\n",
    "> [!TIP]\n> ",
    "- [x] ",
    "- [ ] ",
    "**",
    "*",
    "_",
    "~~",
    "`",
    "``",
    "```",
    "```ts\n",
    "~~~",
    "==",
    "[",
    "]",
    "(",
    ")",
    "![",
    "](./a.png)",
    "](b.md#c)",
    "[^1]",
    "[^1]: ",
    "[^2]",
    "| a | b |\n|---|:-:|\n",
    "| ",
    " |",
    "|",
    "---\n",
    "***\n",
    "<!--",
    "-->",
    "{/*",
    "*/}",
    ":::tip\n",
    ":::tip[A **b**]\n",
    "::::details\n",
    ":::\n",
    "::::\n",
    "::leaf{x=1}\n",
    ":kbd[",
    ":badge[x]",
    ":var[v]",
    ":term[y]",
    "{#id}",
    "{a=\"b\"}",
    "}",
    "{",
    "<Tabs>",
    "<Tab label=\"x\">",
    "</Tab>",
    "</Tabs>",
    "<Icon />",
    "<A b={[\"c\", 1]}>",
    "</A>",
    "<div>",
    "</div>",
    "\n<div>\n",
    "\n</div>\n",
    "text</div>\n",
    "<details>\n",
    "</details>\n",
    "<summary>a *b*</summary>\n",
    "<span style={{ top: 1 }}>",
    "<div className=\"a\">",
    "<pre>\n",
    "<Card icon={<b>*x*</b>} />",
    "a={<",
    "<b>",
    "</b>",
    "https://a.dev/x_y",
    "www.b.dev",
    "&amp;",
    "&",
    "\\",
    "é漢",
    "\u{E001}",
    "\r\n",
];

/// Elements the parser writes itself. Raw HTML in the input may be unbalanced, so `div` and `b` are left out.
const OWN: [&str; 24] = [
    "p",
    "ul",
    "ol",
    "li",
    "blockquote",
    "em",
    "strong",
    "del",
    "a",
    "mark",
    "code",
    "table",
    "thead",
    "tbody",
    "tr",
    "td",
    "th",
    "h1",
    "h2",
    "h3",
    "h4",
    "section",
    "sup",
    "picture",
];

struct Random(u64);

impl Random {
    fn below(&mut self, limit: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        usize::try_from(self.0 % limit as u64).unwrap_or(0)
    }
}

fn parse(text: &str) -> Page {
    let (glossary, _) = glossary::Index::build(
        [glossary::Term::of_page("glossary/lamp.md", "Lamp".into(), &Map::new())].into_iter(),
        true,
    );
    let options = PageOptions {
        words: &Default::default(),
        base: "/",
        vars: &Variables::new(),
        glossary: &glossary,
        highlight: false,
        content: &Content::new("."),
        code_links: &CodeLinks::default(),
        math: None,
        quotes: Some(Quotes::of("en")),
        images: false,
        fields: None,
        is_generated: false,
    };
    page::parse("page.mdx", text, &options)
}

fn check(fragment: &Fragment) -> Result<(), String> {
    if fragment.html.matches(SLOT).count() != fragment.slots.len() {
        return Err("placeholders and slots differ".into());
    }
    balanced(&fragment.html)?;
    for slot in &fragment.slots {
        for inner in [&slot.children, &slot.label].into_iter().flatten() {
            check(inner)?;
        }
    }
    Ok(())
}

fn balanced(html: &str) -> Result<(), String> {
    let mut open: Vec<&str> = Vec::new();
    for tag in html.split('<').skip(1) {
        let end = tag.find('>').unwrap_or(tag.len());
        let closing = tag.starts_with('/');
        let name = tag[..end].trim_start_matches('/').split(' ').next().unwrap_or_default();
        if !OWN.contains(&name) {
            continue;
        }
        if !closing {
            open.push(name);
            continue;
        }
        if open.pop() != Some(name) {
            return Err(format!("</{name}> does not match"));
        }
    }
    match open.pop() {
        Some(name) => Err(format!("<{name}> stays open")),
        None => Ok(()),
    }
}

/// Removes pieces as long as the problem stays, so that a failure is short enough to read.
fn shrink(mut pieces: Vec<&'static str>) -> Vec<&'static str> {
    let mut i = 0;
    while i < pieces.len() {
        let mut fewer = pieces.clone();
        fewer.remove(i);
        if check(&parse(&fewer.concat()).body).is_err() {
            pieces = fewer;
            i = 0;
        } else {
            i += 1;
        }
    }
    pieces
}

#[test]
fn random_input_gives_balanced_html() {
    let setting = |name: &str| std::env::var(name).ok().and_then(|v| v.parse::<u64>().ok());
    let rounds = setting("FUZZ_ROUNDS").unwrap_or(4000);
    let mut random = Random(setting("FUZZ_SEED").unwrap_or(0x2545_F491_4F6C_DD1D).max(1));
    for _ in 0..rounds {
        let length = 1 + random.below(24);
        let pieces: Vec<&str> = (0..length).map(|_| PIECES[random.below(PIECES.len())]).collect();
        let page = parse(&pieces.concat());
        if check(&page.body).is_err() {
            let small = shrink(pieces).concat();
            let page = parse(&small);
            panic!("{:?}\n{small:?}\n{}", check(&page.body), page.body.html);
        }
    }
}
