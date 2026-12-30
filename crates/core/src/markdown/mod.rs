mod balance;
mod directives;
mod elements;
mod frames;
mod headings;
mod pictures;
mod props;
mod tables;
#[cfg(test)]
mod tests;
mod text;
mod verbatim;

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fmt::Write;
use std::ops::Range;

use pulldown_cmark::{CodeBlockKind, CowStr, Event, LinkType, Options, Parser, Tag, TagEnd};
use serde::Serialize;
use serde_json::{Map, Value};

use crate::code::links::CodeLinks;
use crate::content::Content;
use crate::diagnostic::Diagnostic;
use crate::directive::{Directive, Stash, prepass};
use crate::glossary;
use crate::images::Image;
use crate::inline::Variables;
use crate::lines::Lines;
use crate::links::Link;
use crate::marks;
use crate::math::Math;
use crate::reference::Words;
use crate::slug::Slugger;
use crate::translation;
use crate::typography::{self, Quotes};
use directives::alert_directive;
use frames::{render_frame, unwrap_paragraph};
use verbatim::fence_info;

pub const SLOT: &str = "\u{E000}";

/// Where the summary of a post ends, as in Docusaurus.
pub const TRUNCATE: &str = "<!-- truncate -->";
const LABEL_GUARD: &str = "\u{E001} ";
const MAX_DEPTH: usize = 48;

/// `held` turns it into JSON.
#[derive(Debug, Default, Clone)]
pub struct Fragment {
    pub html: String,
    pub slots: Vec<Component>,
}

impl Fragment {
    /// Whether one of its components passes, or one inside those.
    pub fn has(&self, passes: &impl Fn(&Component) -> bool) -> bool {
        self.slots.iter().any(|component| {
            let mut inside = [&component.children, &component.label].into_iter().flatten();
            passes(component) || inside.any(|fragment| fragment.has(passes))
        })
    }
}

/// `held` turns it into JSON.
#[derive(Debug, Default, Clone)]
pub struct Component {
    pub name: String,
    pub kind: Kind,
    pub props: Map<String, Value>,
    /// Some attributes hold fragments, as `{ "$fragment": ... }`.
    pub rich: bool,
    pub children: Option<Fragment>,
    /// The formatted label, only when it differs from the plain text in `props.label`.
    pub label: Option<Fragment>,
    /// The text of a directive without content, to show when nobody knows the name.
    pub written: Option<String>,
    pub line: u32,
    /// The included file this came from, when it is not the page itself.
    pub file: Option<String>,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    #[default]
    Component,
    Directive,
    Code,
}

#[derive(Debug, Clone, Serialize)]
pub struct Heading {
    pub depth: u8,
    pub slug: String,
    pub text: String,
    /// The formatted heading without links, only when it differs from the plain text.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<Fragment>,
}

#[derive(Clone, Copy)]
pub struct Context<'c> {
    pub source: &'c str,
    pub base: &'c str,
    pub vars: &'c Variables,
    pub glossary: &'c glossary::Index,
    pub highlight: bool,
    pub code_links: &'c CodeLinks,
    pub math: Option<&'c Math>,
    /// Quotation marks for running text. Without them the text stays as it is written.
    pub quotes: Option<Quotes>,
    pub route: &'c str,
    pub mdx: bool,
    pub content: &'c Content,
    /// What the lists of `::options` say around the texts from a file.
    pub words: &'c Words,
    pub images: bool,
    /// Title from the frontmatter. Without one, the first level-one heading becomes the title.
    pub title: Option<&'c str>,
    pub first_line: u32,
    /// Marks the first use of each glossary term.
    pub marks_terms: bool,
    /// The text comes from an API description, where HTML only formats and components are plain text.
    pub only_formatting: bool,
}

/// Everything a page yields besides its body, shared between a page and the fragments inside it.
#[derive(Debug, Default)]
pub struct Collected {
    pub headings: Vec<Heading>,
    pub images: Vec<Image>,
    pub links: Vec<Link>,
    pub anchors: HashSet<String>,
    pub diagnostics: Vec<Diagnostic>,
    pub vars: BTreeSet<String>,
    pub terms: BTreeSet<String>,
    /// Pages named by a `to` attribute: the address as written on the site, and the route behind it.
    pub references: BTreeMap<String, String>,
    pub uses_terms: bool,
    pub uses_glossary: bool,
    pub uses_posts: bool,
    /// Folders whose pages are listed.
    pub lists: BTreeSet<String>,
    pub lists_all_posts: bool,
    /// How many labels and components around the text read their content themselves, so terms in it stay plain text.
    without_terms: usize,
    pub includes: BTreeSet<String>,
    pub title: Option<String>,
    pub excerpt: String,
    /// The text above `<!-- truncate -->`.
    pub lead: Option<String>,
    /// The page has HTML of its own.
    has_html: bool,
    /// The text is mostly in a script such as Arabic or Hebrew.
    pub runs_from_right: bool,
    pub words: usize,
    pub code_lines: usize,
    slugger: Slugger,
    notes: Vec<Note>,
}

#[derive(Debug)]
struct Note {
    name: String,
    /// The page or included file it is written in; each has its own names.
    file: String,
    references: usize,
    body: Option<Fragment>,
    line: u32,
}

pub fn convert(body: &str, ctx: &Context) -> (Fragment, Collected) {
    let cleaned;
    let body = if marks::is_free(body) {
        body
    } else {
        cleaned = marks::removed(body);
        cleaned.as_str()
    };
    let (mut fragment, _, mut found) = convert_blocks(body, ctx, Collected::default(), 0, &[]);
    if found.has_html {
        balance::balance(&mut fragment);
    }
    append_notes(&mut fragment, &mut found);
    (fragment, found)
}

/// Renders one line of inline Markdown, for text that comes from frontmatter.
pub fn convert_inline(text: &str, ctx: &Context) -> (Fragment, Collected) {
    let text = if marks::is_free(text) {
        text.into()
    } else {
        Cow::Owned(marks::removed(text))
    };
    let guarded = format!("{LABEL_GUARD}{text}");
    let lines = Lines::plain(&guarded, ctx.first_line);
    let mut converter = Converter::new(ctx, &guarded, lines, Collected::default(), 0, &[]);
    converter.guard = LABEL_GUARD.len();
    let (fragment, _, found) = converter.run();
    (unwrap_paragraph(fragment), found)
}

fn convert_blocks(
    body: &str,
    ctx: &Context,
    found: Collected,
    level: usize,
    chain: &[String],
) -> (Fragment, String, Collected) {
    let pre = prepass(body, ctx.mdx, ctx.first_line);
    let mut converter = Converter::new(ctx, &pre.text, pre.lines, found, level, chain);
    converter.directives = pre.directives;
    converter.stashes = pre.stashes;
    let problems = pre.diagnostics.into_iter().map(|d| d.file(ctx.source));
    converter.found.diagnostics.extend(problems);
    converter.run()
}

fn append_notes(fragment: &mut Fragment, found: &mut Collected) {
    for note in found.notes.iter().filter(|n| n.references == 0) {
        let problem = Diagnostic::warning(
            "footnote/unused",
            format!("the footnote [^{}] is never used", note.name),
        );
        found.diagnostics.push(problem.file(&note.file).at(note.line));
    }
    let used: Vec<Note> = std::mem::take(&mut found.notes)
        .into_iter()
        .filter(|n| n.references > 0)
        .collect();
    if used.is_empty() {
        return;
    }
    let out = &mut fragment.html;
    out.push_str("<section class=\"pc-footnotes\" role=\"doc-endnotes\" aria-label=\"Footnotes\">\n<ol>\n");
    for (index, note) in used.into_iter().enumerate() {
        let number = index + 1;
        let body = note.body.unwrap_or_default();
        let mut back = String::new();
        for reference in 1..=note.references {
            let id = reference_id(number, reference);
            let _ = write!(
                back,
                " <a class=\"pc-footnote-back\" href=\"#{id}\" role=\"doc-backlink\" aria-label=\"Back to reference {number}\">↩</a>"
            );
        }
        let html = body.html.trim_end();
        let content = match html.strip_suffix("</p>") {
            Some(open) => format!("{open}{back}</p>"),
            None => format!("{html}{back}"),
        };
        let _ = writeln!(out, "<li id=\"fn-{number}\">{content}</li>");
        fragment.slots.extend(body.slots);
    }
    out.push_str("</ol>\n</section>\n");
}

fn reference_id(number: usize, reference: usize) -> String {
    if reference == 1 {
        format!("fnref-{number}")
    } else {
        format!("fnref-{number}-{reference}")
    }
}

enum Role {
    Component,
    Alert,
    Note(String),
}

struct Frame<'a> {
    name: String,
    kind: Kind,
    props: Map<String, Value>,
    rich: bool,
    label: Option<Fragment>,
    written: Option<String>,
    events: Vec<Event<'a>>,
    slots: Vec<Component>,
    from_html: bool,
    role: Role,
    line: u32,
    depth: usize,
    pending: bool,
}

impl Frame<'_> {
    fn new(name: String, kind: Kind, role: Role) -> Self {
        Frame {
            name,
            kind,
            props: Map::new(),
            rich: false,
            label: None,
            written: None,
            events: Vec::new(),
            slots: Vec::new(),
            from_html: false,
            role,
            line: 0,
            depth: 0,
            pending: false,
        }
    }

    fn written(&self) -> String {
        match self.kind {
            Kind::Directive => format!(":::{}", self.name),
            _ => format!("<{}>", self.name),
        }
    }
}

struct CodeState {
    info: String,
    text: String,
}

struct ImageState {
    raw: String,
    title: String,
    alt: String,
    /// Links, emphasis and images opened inside the alt text.
    nested: usize,
}

struct HeadingState {
    index: usize,
    slots: usize,
    frames: usize,
    depth: u8,
    text: String,
    slug: String,
    id: Option<String>,
}

struct Mark {
    close: usize,
    frame: usize,
    index: usize,
    depth: usize,
}

struct Converter<'a, 'c> {
    ctx: &'c Context<'c>,
    text: &'a str,
    lines: Lines,
    at: usize,
    level: usize,
    chain: &'c [String],
    directives: Vec<Directive>,
    stashes: Vec<Stash>,
    found: Collected,
    plain: String,
    stack: Vec<Frame<'a>>,
    depth: usize,
    leaf_end: usize,
    guard: usize,
    skip_to: usize,
    /// For every open element, whether it was left out.
    dropped: Vec<bool>,
    paragraph: Option<usize>,
    caption: Option<String>,
    quotes: typography::Open,
    /// Open HTML elements such as `<code>`, in which text stays as it is written.
    verbatim: usize,
    /// Open HTML elements such as `<div>` whose content is Markdown.
    containers: usize,
    clip: usize,
    link_depth: usize,
    in_table: bool,
    code: Option<CodeState>,
    html_block: Option<(String, usize)>,
    heading: Option<HeadingState>,
    image: Option<ImageState>,
    mark: Option<Mark>,
    excerpt_open: bool,
}

fn parser_options(has_math: bool) -> Options {
    let math = if has_math {
        Options::ENABLE_MATH
    } else {
        Options::empty()
    };
    math | Options::ENABLE_TABLES
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_GFM
        | Options::ENABLE_DEFINITION_LIST
}

impl<'a, 'c> Converter<'a, 'c> {
    fn new(
        ctx: &'c Context<'c>,
        text: &'a str,
        lines: Lines,
        found: Collected,
        level: usize,
        chain: &'c [String],
    ) -> Self {
        Converter {
            ctx,
            text,
            lines,
            at: 0,
            level,
            chain,
            directives: Vec::new(),
            stashes: Vec::new(),
            found,
            plain: String::new(),
            stack: vec![Frame::new(String::new(), Kind::Component, Role::Component)],
            depth: 0,
            leaf_end: text.len(),
            guard: 0,
            skip_to: 0,
            dropped: Vec::new(),
            paragraph: None,
            caption: None,
            quotes: typography::Open::default(),
            verbatim: 0,
            containers: 0,
            in_table: false,
            clip: usize::MAX,
            link_depth: 0,
            code: None,
            html_block: None,
            heading: None,
            image: None,
            mark: None,
            excerpt_open: false,
        }
    }

    fn run(mut self) -> (Fragment, String, Collected) {
        for (event, range) in Parser::new_ext(self.text, parser_options(self.ctx.math.is_some())).into_offset_iter() {
            self.at = range.start;
            self.handle(event, range);
        }
        while self.stack.len() > 1 {
            self.abandon_frame(None);
        }
        let root = self.stack.pop().map(render_frame).unwrap_or_default();
        self.found.runs_from_right = translation::runs_from_right(&self.plain);
        (root, self.plain, self.found)
    }

    fn line(&self) -> u32 {
        self.lines.at(self.at)
    }

    fn report(&mut self, problem: Diagnostic) {
        let line = problem.line.unwrap_or_else(|| self.line());
        self.found.diagnostics.push(problem.file(self.ctx.source).at(line));
    }

    fn top(&mut self) -> &mut Frame<'a> {
        self.stack.last_mut().expect("root frame")
    }

    fn push(&mut self, event: Event<'a>) {
        self.top().events.push(event);
    }

    fn push_html(&mut self, html: impl Into<CowStr<'a>>) {
        self.push(Event::InlineHtml(html.into()));
    }

    fn push_fragment(&mut self, fragment: Fragment) {
        self.push(Event::Html(CowStr::from(fragment.html)));
        self.top().slots.extend(fragment.slots);
    }

    fn push_slot(&mut self, mut component: Component) {
        if !self.chain.is_empty() {
            component.file = Some(self.ctx.source.to_string());
        }
        let frame = self.top();
        frame.slots.push(component);
        frame.events.push(Event::Html(CowStr::Borrowed(SLOT)));
    }

    fn handle(&mut self, event: Event<'a>, range: Range<usize>) {
        if self.code.is_some() {
            self.handle_code(event);
            return;
        }
        if self.html_block.is_some() {
            self.handle_html_block(event);
            return;
        }
        if self.image.is_some() {
            self.handle_image(event, range);
            return;
        }
        let hidden = range.start < self.skip_to || range.start >= self.clip;
        match event {
            Event::Start(_) => {
                self.dropped.push(hidden);
                if hidden {
                    return;
                }
            }
            Event::End(_) if self.dropped.pop() == Some(true) => return,
            Event::End(_) | Event::Text(_) => {}
            _ if hidden => return,
            _ => {}
        }
        match event {
            Event::Start(tag) => self.start(tag, range),
            Event::End(tag) => self.end(tag),
            Event::Text(t) => self.inline_text(t, range),
            Event::Code(t) => self.inline_code(t, range.end),
            Event::InlineMath(t) => self.math(&t, false),
            Event::DisplayMath(t) => self.math(&t, true),
            Event::SoftBreak | Event::HardBreak => {
                self.note(" ");
                self.push(event);
            }
            Event::Html(t) | Event::InlineHtml(t) => self.process_html(&t, false, self.line()),
            Event::FootnoteReference(name) => self.footnote_reference(&name),
            Event::TaskListMarker(done) => self.task_marker(done),
            other => self.push(other),
        }
    }

    fn start(&mut self, tag: Tag<'a>, range: Range<usize>) {
        if matches!(
            tag,
            Tag::Paragraph
                | Tag::Heading { .. }
                | Tag::TableCell
                | Tag::Item
                | Tag::FootnoteDefinition(_)
                | Tag::DefinitionListTitle
                | Tag::DefinitionListDefinition
        ) {
            self.leaf_end = range.end;
            self.quotes = typography::Open::default();
            self.verbatim = 0;
        }
        match tag {
            Tag::CodeBlock(kind) => {
                let info = match kind {
                    CodeBlockKind::Fenced(_) => fence_info(&self.text[range]).to_string(),
                    CodeBlockKind::Indented => String::new(),
                };
                self.code = Some(CodeState {
                    info,
                    text: String::new(),
                });
            }
            Tag::HtmlBlock => self.html_block = Some((String::new(), range.start)),
            Tag::Image { dest_url, title, .. } => {
                self.image = Some(ImageState {
                    raw: dest_url.to_string(),
                    title: title.to_string(),
                    alt: String::new(),
                    nested: 0,
                });
            }
            Tag::BlockQuote(Some(kind)) => {
                let frame = self.frame(alert_directive(kind).into(), Kind::Directive, Role::Alert);
                self.stack.push(frame);
            }
            Tag::FootnoteDefinition(name) => {
                let frame = self.frame(name.to_string(), Kind::Component, Role::Note(name.to_string()));
                self.stack.push(frame);
            }
            Tag::Heading { level, .. } => self.start_heading(level as u8, tag, range),
            Tag::Link {
                link_type,
                dest_url,
                title,
                id,
            } => {
                self.link_depth += 1;
                let dest_url = match link_type {
                    LinkType::Email => dest_url,
                    _ => self.link(&dest_url).into(),
                };
                self.open(Tag::Link {
                    link_type,
                    dest_url,
                    title,
                    id,
                });
            }
            Tag::Paragraph => {
                self.excerpt_open = self.level == 0 && self.stack.len() == 1 && self.found.excerpt.is_empty();
                self.paragraph = Some(self.top().events.len());
                self.caption = None;
                self.open(tag);
            }
            Tag::Table(_) => {
                self.in_table = true;
                self.open(tag);
                let index = self.top().events.len() - 1;
                let wrapper = Event::Html(CowStr::Borrowed("<div class=\"pc-table\">"));
                self.top().events.insert(index, wrapper);
            }
            tag => self.open(tag),
        }
    }

    fn open(&mut self, tag: Tag<'a>) {
        self.depth += 1;
        self.push(Event::Start(tag));
    }

    fn end(&mut self, tag: TagEnd) {
        match tag {
            TagEnd::BlockQuote(Some(_)) => {
                self.close_through(|role| matches!(role, Role::Alert));
                return;
            }
            TagEnd::FootnoteDefinition => {
                self.close_through(|role| matches!(role, Role::Note(_)));
                return;
            }
            TagEnd::Link => self.link_depth = self.link_depth.saturating_sub(1),
            TagEnd::Paragraph
            | TagEnd::TableCell
            | TagEnd::Item
            | TagEnd::Heading(_)
            | TagEnd::DefinitionListTitle
            | TagEnd::DefinitionListDefinition => self.drop_mark(),
            _ => {}
        }
        if matches!(tag, TagEnd::Paragraph) {
            self.excerpt_open = false;
        }
        if matches!(tag, TagEnd::Paragraph | TagEnd::Heading(_) | TagEnd::Item) {
            self.plain.push(' ');
        }
        let depth = self.depth.saturating_sub(1);
        while self.stack.len() > 1 && self.top().depth > depth {
            self.abandon_frame(None);
        }
        if self.mark.as_ref().is_some_and(|m| m.depth > depth) {
            self.drop_mark();
        }
        self.depth = depth;
        if matches!(tag, TagEnd::Heading(_)) && self.finish_heading() {
            return;
        }
        if matches!(tag, TagEnd::Paragraph) && self.containers > 0 && self.unwrap_elements() {
            return;
        }
        self.push(Event::End(tag));
        if matches!(tag, TagEnd::Paragraph) {
            self.finish_figure();
        }
        if matches!(tag, TagEnd::Table) {
            self.in_table = false;
            tables::name_rows(&mut self.top().events);
            self.push(Event::Html(CowStr::Borrowed("</div>\n")));
        }
        while self.stack.len() > 1 && self.top().pending && self.top().depth == self.depth {
            self.close_frame();
        }
    }
}

fn marker_index(props: &Map<String, Value>) -> Option<usize> {
    props.get("n")?.as_str()?.parse().ok()
}
