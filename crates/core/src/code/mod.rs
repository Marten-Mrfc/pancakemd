mod ansi;
mod block;
pub mod files;
mod lang;
pub mod links;
mod log;
pub mod meta;
mod packages;
pub mod palette;
mod render;

use serde_json::{Map, Value, json};

use crate::content::Content;
use crate::diagnostic::{Diagnostic, is_clear};
use crate::highlight::{self, Span};
use crate::markdown::{Component, Fragment, Kind, SLOT};
use lang::Family;
use links::{CodeLinks, Linker};
use meta::Meta;

pub use render::escape;

/// Code above this line, in a comment, is only there for TypeScript or for `pancakemd test`. Readers do not see it.
const CUT: &str = "---cut---";
/// The attribute of code with types: what TypeScript has to know, and readers do not see.
pub(crate) const HIDDEN: &str = "hiddenCode";

/// The page a code block stands on, and what comes out of reading it.
pub struct Scope<'s> {
    pub highlight: bool,
    /// The code is a sample on a page made from an API description, which has hundreds of samples that look alike.
    pub is_sample: bool,
    pub content: &'s Content,
    pub source: &'s str,
    pub links: &'s CodeLinks,
    pub route: &'s str,
    pub problems: Vec<Diagnostic>,
    /// Files that the code came from, as paths from the content folder.
    pub files: Vec<String>,
}

/// Turns a fenced code block into the component that shows it.
pub fn component(info: &str, mut code: String, scope: &mut Scope) -> Component {
    let info = info.trim();
    let split = info.find(|c: char| c.is_whitespace() || c == '{').unwrap_or(info.len());
    let (written, options) = info.split_at(split);
    let (written, options) = usual_info(written, options);
    let (highlight, is_sample) = (scope.highlight, scope.is_sample);
    let mut meta = meta::parse(options, &mut scope.problems);
    let mut props = Map::new();
    let mut above = String::new();
    if let Some(file) = &meta.file {
        match files::Snippet::parse(file, scope.source) {
            Some(snippet) => {
                match snippet.load(scope.content) {
                    Ok(text) => code = text,
                    Err(problem) => scope.problems.push(problem),
                }
                if meta.types {
                    props.insert(
                        "codeFile".into(),
                        scope.content.path(&snippet.path).to_string_lossy().into(),
                    );
                    above = snippet.above(scope.content);
                }
                scope.files.push(snippet.path);
            }
            None => meta.title = meta.title.or_else(|| Some(file.clone())),
        }
    }
    let errors = &mut scope.problems;
    if meta.types {
        if lang::has_types(written) {
            let (hidden, shown) = cut(&code);
            props.insert(HIDDEN.into(), (above + hidden).into());
            code = shown.into();
        } else {
            let problem = Diagnostic::warning("code/types", format!("types on hover do not work for \"{written}\""));
            errors.push(problem.hint("Use ts, tsx, js or jsx"));
        }
    } else if meta.run {
        code = cut(&code).1.into();
    }
    props.insert("lang".into(), written.into());
    props.insert("meta".into(), options.trim().into());
    if let Some(title) = &meta.title {
        props.insert("title".into(), title.as_str().into());
    }
    if written == "npm" {
        return package_managers(props, code, scope);
    }
    let mut printed = Vec::new();
    if is_ansi(written) {
        (code, printed) = ansi::read(&code);
    }
    let is_log = written.eq_ignore_ascii_case("log");
    if is_log {
        log::fill(&mut props, &code, &meta, errors);
    } else {
        let mut linker = Linker::new(scope.links, scope.route);
        fill(
            &mut props,
            written,
            (&code, &printed),
            &meta,
            (highlight, is_sample),
            errors,
            &mut linker,
        );
    }
    props.insert("code".into(), Value::String(code));
    Component {
        name: match written {
            _ if is_log => "Log",
            "mermaid" => "Diagram",
            _ => "Code",
        }
        .into(),
        kind: Kind::Code,
        props,
        ..Component::default()
    }
}

/// `rust,ignore`, `{.python .numberLines}` and `{python}` all name a language, in their own way.
fn usual_info<'i>(written: &'i str, options: &'i str) -> (&'i str, &'i str) {
    if let Some((lang, _)) = written.split_once(',').filter(|(lang, _)| !lang.is_empty()) {
        return (lang, options);
    }
    if !written.is_empty() {
        return (written, options);
    }
    let Some((inner, rest)) = options.strip_prefix('{').and_then(|text| text.split_once('}')) else {
        return (written, options);
    };
    let name = inner
        .trim_start()
        .trim_start_matches('.')
        .split([' ', ','])
        .next()
        .unwrap_or_default();
    match name.starts_with(|c: char| c.is_ascii_alphabetic()) && !name.contains('=') {
        true if inner.contains('=') => (name, options),
        true => (name, rest),
        false => (written, options),
    }
}

/// The lines above the cut, and the lines below it.
fn cut(code: &str) -> (&str, &str) {
    let mut at = 0;
    for line in code.split_inclusive('\n') {
        at += line.len();
        if is_cut(line) {
            return (&code[..at], &code[at..]);
        }
    }
    ("", code)
}

/// Such as `// ---cut---`, `# ---cut---` and `-- ---cut---`.
fn is_cut(line: &str) -> bool {
    line.trim()
        .strip_suffix(CUT)
        .is_some_and(|sign| matches!(sign.trim_end(), "//" | "#" | "--" | ";" | "%"))
}

/// The language of what a program printed with colours.
fn is_ansi(lang: &str) -> bool {
    lang.eq_ignore_ascii_case("ansi")
}

/// A fence without the lines above its cut and without escape codes, for the Markdown copy of a page.
pub fn without_hidden(fence: &str) -> Option<String> {
    let (first, body) = fence.split_once('\n')?;
    let info = first.trim_start().trim_start_matches(['`', '~']);
    if is_ansi(info.split_whitespace().next().unwrap_or_default()) {
        return Some(ansi::read(fence).0);
    }
    let options = first.split_once(char::is_whitespace).map_or("", |(_, options)| options);
    if !fence.contains(CUT) {
        return None;
    }
    let meta = meta::parse(options, &mut Vec::new());
    if !meta.types && !meta.run {
        return None;
    }
    Some(format!("{first}\n{}", cut(body).1))
}

/// Code of any number of lines with colours, for a place that is not a code block.
pub fn coloured(code: &str, lang: &str) -> String {
    let mut out = String::with_capacity(code.len() * 3);
    let Some(lines) = highlight::spans(code, lang::grammar(lang)) else {
        render::escape(&mut out, code);
        return out;
    };
    for (i, (text, spans)) in code.split('\n').zip(&lines).enumerate() {
        if i > 0 {
            out.push('\n');
        }
        render::push_spans(&mut out, text, spans, &[], &mut Linker::new(&CodeLinks::default(), ""));
    }
    out
}

/// A group with the same commands for every package manager, written from the npm ones.
fn package_managers(mut props: Map<String, Value>, code: String, scope: &mut Scope) -> Component {
    let slots: Vec<Component> = packages::MANAGERS
        .iter()
        .map(|manager| {
            let info = format!("sh title=\"{manager}\"");
            component(&info, packages::translate(&code, manager), scope)
        })
        .collect();
    props.insert("syncKey".into(), "package-manager".into());
    props.insert("code".into(), Value::String(code));
    Component {
        name: "CodeGroup".into(),
        kind: Kind::Code,
        props,
        children: Some(Fragment {
            html: SLOT.repeat(slots.len()),
            slots,
        }),
        ..Component::default()
    }
}

fn fill(
    props: &mut Map<String, Value>,
    written: &str,
    (code, printed): (&str, &[Vec<Span>]),
    meta: &Meta,
    (highlight, is_sample): (bool, bool),
    errors: &mut Vec<Diagnostic>,
    linker: &mut Linker,
) {
    let as_written = written;
    let written = written.to_ascii_lowercase();
    let is_diff = written == "diff";
    let from_title = || meta.title.as_deref().and_then(lang::from_file);
    let lang = match &meta.lang {
        Some(lang) => lang.as_str(),
        None if is_diff || written.is_empty() => from_title().unwrap_or_default(),
        None => written.as_str(),
    };
    let (language, family) = lang::describe(lang);
    let grammar = lang::grammar(lang);
    if highlight
        && !highlight::knows(grammar)
        && let Some(known) = highlight::closest(grammar)
    {
        let problem = Diagnostic::warning("code/unknown-language", format!("unknown language \"{lang}\""));
        let is_clear = meta.lang.is_none() && is_clear(&written, known, pancakemd_highlight::languages());
        let problem = if is_clear {
            problem.fix(as_written, known)
        } else {
            problem
        };
        errors.push(problem.did_you_mean(Some(format!("\"{known}\""))));
    }
    let script = code.starts_with("#!") || meta.title.as_deref().is_some_and(from_shell_file);
    let terminal = match meta.frame.as_deref() {
        Some("terminal") => true,
        Some(_) => false,
        None => family == Family::Terminal && !is_diff && !script,
    };
    let source = block::Source {
        code,
        printed,
        grammar,
        family: match (terminal, family) {
            (true, _) => Family::Terminal,
            (false, Family::Terminal) => Family::Code,
            (false, family) => family,
        },
        is_diff,
        console: matches!(lang, "console" | "shellsession" | "shell-session" | "terminal"),
        highlight,
        is_sample,
    };
    let block = block::build(&source, meta, errors);
    let marks = render::find_texts(&block.lines, &meta.texts, errors);
    props.insert("language".into(), language.into());
    props.insert("family".into(), source.family.name().into());
    props.insert("terminal".into(), json!(terminal));
    props.insert("lines".into(), json!(block.lines.len()));
    props.insert("html".into(), render::html(&block, &marks, linker).into());
}

/// Code inside a sentence, with colours when a language is given: `` `const a = 1`{lang=ts} ``.
pub fn inline(code: &str, lang: Option<&str>, href: Option<&str>) -> String {
    let mut out = String::with_capacity(code.len() + 64);
    if let Some(href) = href {
        out.push_str("<a href=\"");
        render::escape(&mut out, href);
        out.push_str("\">");
    }
    out.push_str("<code>");
    match lang.and_then(|lang| highlight::spans(code, lang::grammar(lang))) {
        Some(lines) => {
            for (text, spans) in code.split('\n').zip(&lines) {
                render::push_spans(&mut out, text, spans, &[], &mut Linker::new(&CodeLinks::default(), ""));
            }
        }
        None => render::escape(&mut out, code),
    }
    out.push_str("</code>");
    if href.is_some() {
        out.push_str("</a>");
    }
    out
}

/// Reads `{lang=ts}` or `{:ts}` right behind inline code: the language and the length of the whole.
pub fn inline_lang(after: &str) -> Option<(&str, usize)> {
    let rest = after.strip_prefix("{lang=").or_else(|| after.strip_prefix("{:"))?;
    let lang = &rest[..rest.find('}')?];
    let is_name = lang.starts_with(|c: char| c.is_ascii_alphanumeric())
        && lang.chars().all(|c| c.is_ascii_alphanumeric() || "+#-_".contains(c));
    is_name.then(|| (lang, after.len() - rest.len() + lang.len() + 1))
}

fn from_shell_file(title: &str) -> bool {
    lang::from_file(title).is_some_and(|lang| lang::describe(lang).1 == Family::Terminal)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scope() -> Scope<'static> {
        Scope {
            highlight: true,
            is_sample: false,
            content: Box::leak(Box::new(Content::new("."))),
            source: "page.md",
            links: Box::leak(Box::default()),
            route: "/page/",
            problems: Vec::new(),
            files: Vec::new(),
        }
    }

    fn show(info: &str, code: &str) -> (String, Vec<String>) {
        let mut scope = scope();
        let component = component(info, code.to_string(), &mut scope);
        let errors = scope.problems;
        (
            component.props["html"].as_str().unwrap().to_string(),
            errors.iter().map(Diagnostic::text).collect(),
        )
    }

    fn html(info: &str, code: &str) -> String {
        let (html, errors) = show(info, code);
        assert!(errors.is_empty(), "{errors:?}");
        html
    }

    /// Text of the block without tags.
    fn text(html: &str) -> String {
        let mut out = String::new();
        let mut inside = false;
        for c in html.chars() {
            match c {
                '<' => inside = true,
                '>' => inside = false,
                _ if !inside => out.push(c),
                _ => {}
            }
        }
        out
    }

    #[test]
    fn colours_come_from_classes() {
        let html = html("ts", "const a = \"b\"; // c\n");
        assert!(html.contains("<span class=\"pc-k\">const</span>"), "{html}");
        assert!(html.contains("pc-s"), "{html}");
        assert!(html.contains("pc-c"), "{html}");
        assert!(!html.contains("style="));
    }

    #[test]
    fn marks_lines_and_labels() {
        let html = html("txt {\"Step <1>\":2-3} del={1} ins={3}", "a\nb\nc\n");
        assert!(
            html.contains("<span class=\"pc-line\" data-mark=\"del\">a\n</span>"),
            "{html}"
        );
        assert!(
            html.contains("Step &lt;1&gt;</span><span class=\"pc-line\" data-mark=\"mark\">b"),
            "{html}"
        );
        assert!(html.contains("data-mark=\"ins\">c"), "{html}");
    }

    #[test]
    fn marks_text_across_tokens() {
        let html = html("ts \"a = 1\" ins=/b(é)/", "let a = 1; // bé bé\n");
        assert!(text(&html).contains("let a = 1; // bé bé"));
        assert_eq!(html.matches("<mark>").count(), 1, "{html}");
        assert_eq!(html.matches("</mark>").count(), 1);
        assert_eq!(
            html.matches("<ins><span class=\"pc-c\">é</span></ins>").count(),
            2,
            "{html}"
        );
    }

    #[test]
    fn diff_keeps_the_language() {
        let html = html("diff lang=\"ts\"", "  const a = 1;\n- const b = 2;\n+ const b = 3;\n");
        assert_eq!(text(&html), "const a = 1;\nconst b = 2;\nconst b = 3;\n");
        assert!(
            html.contains("data-mark=\"del\"><span class=\"pc-k\">const</span>"),
            "{html}"
        );
    }

    #[test]
    fn diff_headers_are_not_changes() {
        let html = html("diff", "--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-let a\n+let b\n");
        assert_eq!(html.matches("data-hunk").count(), 3, "{html}");
        assert_eq!(html.matches("data-mark").count(), 2);
    }

    #[test]
    fn sessions_split_commands_from_output() {
        let html = html("sh", "$ npm install \\\n  pancakemd\nadded 1 package\n$ ls\n");
        assert_eq!(html.matches("data-prompt=\"$\"").count(), 2, "{html}");
        assert_eq!(html.matches("data-out").count(), 1);
        assert!(!text(&html).contains('$'));
        assert!(!super::tests::html("sh", "echo a > b\necho $HOME\n").contains("data-prompt"));
    }

    #[test]
    fn numbers_folds_and_focus() {
        let html = html("txt startLine=9 collapse={2-3} focus={1}", "a\nb\nc\nd\n");
        assert!(html.contains("--pc-digits:2"));
        assert!(html.contains("data-focused data-n=\"9\">a"), "{html}");
        assert!(html.contains("<details class=\"pc-fold\"><summary>2 lines</summary>"));
        assert_eq!(html.matches("</details>").count(), 1);
    }

    #[test]
    fn mistakes_are_reported() {
        assert!(show("ts {9}", "a\n").1[0].contains("line 9 is marked, but the code has 1 line"));
        assert!(show("ts \"zz\"", "a\n").1[0].contains("does not occur"));
        assert!(show("ts /(/", "a\n").1[0].contains("not a valid pattern"));
        assert!(show("javascrpt", "a\n").1[0].contains("Did you mean \"javascript\""));
        assert!(show("ts collapse={1-2,2-3}", "a\nb\nc\n").1[0].contains("overlap"));
    }

    #[test]
    fn npm_commands_become_a_group() {
        let group = component("npm", "npm i pancakemd\n".into(), &mut scope());
        let slots = &group.children.unwrap().slots;
        let titles: Vec<_> = slots.iter().map(|s| s.props["title"].as_str().unwrap()).collect();
        assert_eq!(group.name, "CodeGroup");
        assert_eq!(titles, packages::MANAGERS);
        assert_eq!(slots[3].props["code"], "bun add pancakemd\n");
    }

    #[test]
    fn notes_become_numbers_outside_the_code() {
        let html = html(
            "ts",
            "const a = 1; // (1)\nfoo(); /* (2) (3) */\nbar(); // (see above)\n",
        );
        assert_eq!(html.matches("<span class=\"pc-note\"").count(), 3, "{html}");
        assert!(html.contains("data-note=\"3\""));
        assert!(
            text(&html).starts_with("const a = 1;\nfoo();\nbar(); // (see above)"),
            "{html}"
        );
        assert!(self::html("sh", "ls # (1)\n").contains("data-note=\"1\""));
    }

    #[test]
    fn survives_awkward_input() {
        for code in ["", "\n", "\n\n", "\r\na\r\n", "👋\t你好\n", "<script>&\"\n"] {
            for info in [
                "",
                "ts",
                "diff",
                "sh",
                "console",
                "ansi",
                "log",
                "zzz",
                "ts{1}",
                "diff wrap showLineNumbers",
            ] {
                component(info, code.to_string(), &mut scope());
            }
        }
    }

    #[test]
    fn hides_what_only_typescript_needs() {
        let code = "declare const a: 1;\n// ---cut---\nconst b = a;\n";
        let mut scope = scope();
        let props = component("ts types", code.into(), &mut scope).props;
        assert_eq!(props["hiddenCode"], "declare const a: 1;\n// ---cut---\n");
        assert_eq!(props["code"], "const b = a;\n");
        assert_eq!(props["lines"], 1);
        assert!(
            !component("ts", code.into(), &mut scope)
                .props
                .contains_key("hiddenCode")
        );
        let props = component("py run", "a = 1\n# ---cut---\nprint(a)\n".into(), &mut scope).props;
        assert_eq!(props["code"], "print(a)\n");
        assert!(!props.contains_key("hiddenCode"));
        assert!(scope.problems.is_empty());
        component("rust types", code.into(), &mut scope);
        assert!(scope.problems[0].text().contains("do not work for \"rust\""));
    }

    #[test]
    fn markdown_copy_leaves_out_hidden_code() {
        let copy = without_hidden("```ts types\nlet a;\n// ---cut---\nlet b;\n```\n");
        assert_eq!(copy.as_deref(), Some("```ts types\nlet b;\n```\n"));
        let copy = without_hidden("```py run\na = 1\n# ---cut---\nprint(a)\n```\n");
        assert_eq!(copy.as_deref(), Some("```py run\nprint(a)\n```\n"));
        assert!(without_hidden("```ts\nlet a;\n// ---cut---\n```\n").is_none());
    }

    #[test]
    fn printed_colours_become_classes() {
        let code = "\u{1b}[32mdone\u{1b}[39m in 2 s\n";
        let props = component("ansi", code.into(), &mut scope()).props;
        assert_eq!(props["code"], "done in 2 s\n");
        assert!(
            props["html"]
                .as_str()
                .unwrap()
                .contains("<span class=\"pc-s\">done</span> in 2 s")
        );
        assert!(html("ansi frame=\"terminal\"", &format!("$ make\n{code}")).contains("pc-s"));
        let copy = without_hidden(&format!("```ansi\n{code}```\n"));
        assert_eq!(copy.as_deref(), Some("```ansi\ndone in 2 s\n```\n"));
    }

    #[test]
    fn colours_loose_code() {
        assert_eq!(coloured("a < b\n", "nope"), "a &lt; b\n");
        assert!(coloured("const a: string", "ts").contains("pc-k"));
    }
}
