//! Text and code that VitePress and MkDocs take from another file: `<<< @/a.ts{2}`, `<!--@include: ./a.md-->` and
//! `--8<-- "a.md"`.

use super::{Writer, book, shortcodes};
use crate::code::files::{self, Snippet};
use crate::route;

const CUT: &str = "--8<--";

impl Writer<'_> {
    /// Replaces a line that puts something here. Returns false when it is something else.
    pub(super) fn inserted(&self, line: &str, out: &mut String) -> bool {
        let text = line.trim();
        let indent = &line[..line.len() - line.trim_start().len()];
        if let Some(rest) = text.strip_prefix("<<<") {
            return vitepress(rest.trim_start(), indent, out);
        }
        let included = text.strip_prefix("<!--").and_then(|rest| rest.strip_suffix("-->"));
        if let Some(written) = included.and_then(|text| text.trim().strip_prefix("@include:")) {
            let (file, lines) = written.trim().split_once('{').unwrap_or((written.trim(), ""));
            let lines = lines.trim_end_matches('}');
            let part = match lines.split_once(',') {
                Some(("", to)) => format!("#1-{to}"),
                Some((from, "")) => format!("#{from}-end"),
                Some((from, to)) => format!("#{from}-{to}"),
                None if lines.is_empty() => String::new(),
                None => format!("#{lines}"),
            };
            self.part(&format!("{}{part}", from_top(file)), indent, out);
            return true;
        }
        match quoted(text) {
            Some(file) => match self.snippet(file) {
                Some(file) => {
                    self.part(&file, indent, out);
                    true
                }
                None => false,
            },
            None => false,
        }
    }

    /// Fills the lines of a fence that name a file. A fence with nothing else keeps only the name.
    pub(super) fn filled_fence(&self, fence: &str, first: &str) -> Option<String> {
        if !fence.contains(CUT) {
            let shown = shortcodes::shown_tags(fence).filter(|_| self.has_attributes);
            return shown.or_else(|| book::fence(fence, first));
        }
        let mut out = first.to_string();
        let mut changed = false;
        for line in fence.split_inclusive('\n').skip(1) {
            let indent = &line[..line.len() - line.trim_start().len()];
            if let Some(shown) = line.trim_start().strip_prefix(';').filter(|rest| rest.starts_with(CUT)) {
                out.push_str(indent);
                out.push_str(shown);
                changed = true;
                continue;
            }
            let code = quoted(line.trim())
                .and_then(|file| self.snippet(file))
                .and_then(|file| Snippet::parse(&file, self.source)?.load(self.content).ok());
            match code {
                Some(code) => {
                    changed = true;
                    code.lines().for_each(|line| out.push_str(&format!("{indent}{line}\n")));
                }
                None => out.push_str(line),
            }
        }
        changed.then_some(out)
    }

    fn part(&self, file: &str, indent: &str, out: &mut String) {
        if route::is_markdown(file) {
            out.push_str(&format!("{indent}::include{{file=\"{file}\"}}\n"));
            return;
        }
        let text = Snippet::parse(file, self.source).and_then(|snippet| snippet.load(self.content).ok());
        for line in text.unwrap_or_default().lines() {
            out.push_str(&format!("{indent}{line}\n"));
        }
    }

    /// The address of a file that MkDocs looks up from the folder of the project.
    fn snippet(&self, written: &str) -> Option<String> {
        let (file, part) = written.split_once(':').unwrap_or((written, ""));
        let content = &self.content.dir;
        let own = content.file_name()?.to_string_lossy();
        let inside = file.strip_prefix(&*own).and_then(|rest| rest.strip_prefix('/'));
        let place = self
            .content
            .project
            .as_ref()
            .map_or("", |project| project.place.as_str());
        let up = "../".repeat(place.split('/').filter(|part| !part.is_empty()).count());
        let found = [
            inside.unwrap_or(file).to_string(),
            format!("../{file}"),
            format!("{up}{file}"),
            format!("../includes/{file}"),
        ];
        let path = found[usize::from(inside.is_none())..]
            .iter()
            .chain(&found[..1])
            .map(|path| files::resolve("", path))
            .find(|path| files::read(self.content, path).is_some())?;
        Some(format!("/{path}{}", book::part_of(part)))
    }
}

/// `@/` is the folder with the pages.
fn from_top(file: &str) -> String {
    match file.strip_prefix('@') {
        Some(rest) => format!("/{}", rest.trim_start_matches('/')),
        None => book::from_here(file),
    }
}

/// `--8<-- "file"`, with any number of dashes.
fn quoted(text: &str) -> Option<&str> {
    let rest = text.trim_start_matches('-').strip_prefix("8<")?;
    let name = rest.trim_start_matches('-').trim();
    let quote = name.chars().next().filter(|c| matches!(c, '"' | '\''))?;
    let name = name[1..].strip_suffix(quote)?;
    (text.starts_with('-') && !name.contains("://")).then_some(name)
}

/// `@/file.ts#region{1,3 ts:line-numbers} [title]`.
fn vitepress(written: &str, indent: &str, out: &mut String) -> bool {
    let end = written.find(['{', ' ']).unwrap_or(written.len());
    let (file, rest) = written.split_at(end);
    if !file.contains(['/', '.']) {
        return false;
    }
    let (options, title) = match rest.strip_prefix('{').and_then(|rest| rest.split_once('}')) {
        Some((options, title)) => (options.trim(), title.trim()),
        None => ("", rest.trim()),
    };
    let marked = options
        .split(' ')
        .next()
        .filter(|word| word.starts_with(|c: char| c.is_ascii_digit()));
    let named = options[marked.map_or(0, str::len)..].trim();
    let (named, numbers) = named.split_once(':').unwrap_or((named, ""));
    let path = file.split('#').next().unwrap_or(file);
    let extension = path
        .rsplit('/')
        .next()
        .and_then(|name| name.rsplit_once('.'))
        .map_or("txt", |(_, end)| end);
    let lang = named
        .split(' ')
        .next()
        .filter(|lang| !lang.is_empty())
        .unwrap_or(extension);
    out.push_str(&format!("{indent}```{lang} file=\"{}\"", from_top(file)));
    if title.starts_with('[') {
        out.push_str(&format!(" {title}"));
    }
    if let Some(marked) = marked {
        out.push_str(&format!(" {{{marked}}}"));
    }
    if numbers.starts_with("line-numbers") {
        out.push_str(" showLineNumbers");
    }
    out.push_str(&format!("\n{indent}```\n"));
    true
}
