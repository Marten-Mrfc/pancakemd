//! Text that MDX pages take from another page: `import Part from "./_part.mdx"` and then `<Part />`.

use super::split_line;
use crate::code::files;
use crate::content::Content;
use crate::directive::{closes_fence, opens_fence};
use crate::route;

pub(super) fn is_used(body: &str) -> bool {
    let has_page = |line: &str| line.starts_with("import ") && line.contains(".md");
    body.contains("<Snippet file=")
        || body.contains("<DocCardList")
        || body.contains("import ") && body.lines().any(has_page)
}

/// `import Name from "file.mdx"`.
fn import(line: &str) -> Option<(&str, &str)> {
    let (name, rest) = line.strip_prefix("import ")?.split_once(" from ")?;
    let file = rest.trim().trim_end_matches(';').trim_matches(['"', '\'']);
    let is_name = name.trim().bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
    (is_name && route::is_markdown(file)).then(|| (name.trim(), file))
}

/// The name of a tag without content that is a whole line.
fn lone_tag(line: &str) -> Option<&str> {
    let inner = line.trim().strip_prefix('<')?;
    let name = &inner[..inner.find(|c: char| !c.is_ascii_alphanumeric() && c != '_')?];
    let rest = inner[name.len()..].trim_start();
    let is_empty = rest.find('>') == Some(rest.len() - 1) && rest.ends_with("/>") || rest == format!("></{name}>");
    (is_empty && !name.is_empty()).then_some(name)
}

pub(super) fn plain(body: &str, source: &str, content: &Content) -> String {
    let parts: Vec<(&str, &str)> = body.lines().filter_map(import).collect();
    let mut out = String::with_capacity(body.len());
    let mut rest = body;
    let mut fence = None;
    while !rest.is_empty() {
        let (line, after) = split_line(rest);
        rest = after;
        if let Some((ch, len)) = fence {
            fence = fence.filter(|_| !closes_fence(line.trim(), ch, len));
            out.push_str(line);
            continue;
        }
        fence = opens_fence(line.trim());
        let old = line
            .trim()
            .strip_prefix("<Snippet file=\"")
            .and_then(|rest| rest.split('"').next());
        let file = match (old, lone_tag(line)) {
            (Some(file), _) => place(&format!("/snippets/{file}"), source, content),
            (_, Some(name)) => parts
                .iter()
                .find(|(own, _)| *own == name)
                .and_then(|(_, file)| place(file, source, content)),
            _ => None,
        };
        if lone_tag(line) == Some("DocCardList") {
            out.push_str("::pages\n");
            continue;
        }
        match file {
            Some(file) => {
                let space = &line[..line.len() - line.trim_start().len()];
                out.push_str(&format!("{space}::include{{file=\"{file}\"}}\n"));
            }
            None => out.push_str(line),
        }
    }
    out
}

/// The address of the file from the content folder. `@site/` is the folder around it in Docusaurus.
fn place(file: &str, source: &str, content: &Content) -> Option<String> {
    let own = content.dir.file_name().unwrap_or_default().to_string_lossy();
    let paths = match file.strip_prefix("@site/").or_else(|| file.strip_prefix("@/")) {
        Some(rest) => {
            let inside = rest.strip_prefix(&*own).and_then(|rest| rest.strip_prefix('/'));
            vec![inside.unwrap_or(rest).to_string(), format!("../{rest}")]
        }
        None if file.starts_with('/') => vec![file[1..].to_string(), format!("..{file}")],
        None => vec![files::resolve(route::parent_dir(source), file)],
    };
    let found = paths.into_iter().find(|path| files::read(content, path).is_some())?;
    Some(format!("/{found}"))
}
