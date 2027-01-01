use std::ops::{Range, RangeInclusive};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use fancy_regex::Regex;

use super::meta;
use crate::content::{Content, decode};
use crate::diagnostic::{Diagnostic, closest};
use crate::route;

/// Code that a fence takes from a file, written as `file="../src/server.ts#start"`.
#[derive(Debug, PartialEq)]
pub struct Snippet<'s> {
    /// Path from the content folder. It starts with `../` for a file outside of it.
    pub path: String,
    written: &'s str,
    part: Part<'s>,
}

#[derive(Debug, PartialEq)]
enum Part<'s> {
    All,
    Lines(RangeInclusive<usize>),
    Region(&'s str),
}

impl<'s> Snippet<'s> {
    /// Reads the address of a snippet. A name without `./`, `../` or `/` in front is only a title.
    pub fn parse(written: &'s str, page: &str) -> Option<Self> {
        let (file, part) = written.split_once('#').unwrap_or((written, ""));
        let path = match file.strip_prefix('/') {
            Some(rooted) => resolve("", rooted),
            None if file.starts_with("./") || file.starts_with("../") => resolve(route::parent_dir(page), file),
            None => return None,
        };
        let part = match lines(part) {
            _ if part.is_empty() => Part::All,
            Some(range) => Part::Lines(range),
            None => Part::Region(part),
        };
        Some(Snippet { path, written, part })
    }

    pub fn load(&self, content: &Content) -> Result<String, Diagnostic> {
        match read(content, &self.path) {
            Some(text) => self.cut(&text),
            None => Err(Diagnostic::error(
                "code/missing-file",
                format!("there is no file {} to show code from", self.written),
            )
            .hint("The path starts at this page, or at the content folder when it begins with /")),
        }
    }

    /// Takes the wanted part out of the file, without region markers and shared indentation.
    pub fn cut(&self, text: &str) -> Result<String, Diagnostic> {
        let text = text.replace("\r\n", "\n");
        let all: Vec<&str> = text.lines().collect();
        let kept: Vec<&str> = all[self.range(&all)?]
            .iter()
            .copied()
            .filter(|line| marker(line).is_none())
            .collect();
        Ok(dedent(&kept))
    }

    /// The code above the wanted part, which has the imports and types that the part uses.
    pub fn above(&self, content: &Content) -> String {
        let text = read(content, &self.path).unwrap_or_default().replace("\r\n", "\n");
        let all: Vec<&str> = text.lines().collect();
        let start = self.range(&all).map_or(0, |range| range.start);
        all[..start].iter().flat_map(|line| [*line, "\n"]).collect()
    }

    fn range(&self, all: &[&str]) -> Result<Range<usize>, Diagnostic> {
        match &self.part {
            Part::All => Ok(0..all.len()),
            Part::Lines(range) if *range.end() == usize::MAX => Ok((range.start() - 1).min(all.len())..all.len()),
            Part::Lines(range) => {
                if *range.end() > all.len() {
                    return Err(Diagnostic::error(
                        "code/missing-line",
                        format!(
                            "there is no line {} in {}, which has {}",
                            range.end(),
                            self.written,
                            all.len()
                        ),
                    ));
                }
                Ok(range.start() - 1..*range.end())
            }
            Part::Region(name) => region(all, name).ok_or_else(|| self.missing_region(all, name)),
        }
    }

    fn missing_region(&self, all: &[&str], name: &str) -> Diagnostic {
        let names = all
            .iter()
            .filter_map(|line| marker(line))
            .filter(|m| !m.end)
            .map(|m| m.name);
        let problem = Diagnostic::error(
            "code/missing-region",
            format!("there is no region \"{name}\" in {}", self.written),
        );
        match closest(name, names.collect::<Vec<_>>()) {
            Some(known) => problem.did_you_mean(Some(format!("\"{known}\""))),
            None => problem.hint(format!(
                "Put a comment with `#region {name}` before the code and `#endregion` after it"
            )),
        }
    }
}

/// Reads a file by its path from the content folder. Files outside of the repository are not read, and neither are those
/// of git itself, where a build server keeps its key.
pub fn read(content: &Content, path: &str) -> Option<String> {
    let file = content.folder_of(path).join(path);
    let is_of_git = path.split('/').any(|name| name.eq_ignore_ascii_case(".git"));
    if is_of_git || (path.starts_with("../") || content.is_loose()) && !is_inside(content, path, &file) {
        return None;
    }
    std::fs::read(file).ok().map(decode)
}

/// Reads a file that the settings of a site name, when it is in the repository and not one of git itself.
pub fn read_for_site(content: &Content, file: &Path) -> Option<String> {
    let real = file.canonicalize().ok()?;
    let is_of_git = real
        .components()
        .any(|part| part.as_os_str().eq_ignore_ascii_case(".git"));
    (!is_of_git && is_inside(content, "", &real)).then(|| std::fs::read(&real).ok().map(decode))?
}

/// Whether a file is in the repository once links are followed. `path` is how a page names it. The content of an old
/// commit can be in the folder of the system for such files, which is not in the repository.
pub fn is_inside(content: &Content, path: &str, file: &Path) -> bool {
    let Ok(real) = file.canonicalize() else {
        return false;
    };
    let project = content.project.as_ref().map(|project| project.root.as_path());
    let folder = content.folder_of(path);
    repository(folder, project).is_some_and(|around| real.starts_with(around))
        || folder.canonicalize().is_ok_and(|folder| real.starts_with(folder))
}

/// The folder with `.git`, or else the project around the content folder.
fn repository(content_dir: &Path, project: Option<&Path>) -> Option<PathBuf> {
    let content = content_dir.canonicalize().ok()?;
    let root = content.ancestors().find(|dir| dir.join(".git").exists());
    let project = || project.and_then(|project| project.canonicalize().ok());
    root.map(Path::to_path_buf)
        .or_else(project)
        .or_else(|| content.parent().map(Path::to_path_buf))
}

/// Replaces the body of a fence that takes its code from a file, for the Markdown copy of a page.
pub fn expand(fence: &str, page: &str, read: impl Fn(&str) -> Option<String>) -> Option<String> {
    let (first, rest) = fence.split_once('\n')?;
    if !first.contains("file=") {
        return None;
    }
    let options = first.trim_start().trim_start_matches(['`', '~']);
    let file = meta::parse(options, &mut Vec::new()).file?;
    let snippet = Snippet::parse(&file, page)?;
    let code = snippet.cut(&read(&snippet.path)?).ok()?;
    let indent = &first[..first.len() - first.trim_start().len()];
    let last = rest.trim_end_matches('\n').rsplit('\n').next()?;
    let mut out = format!("{first}\n");
    for line in code.lines() {
        if !line.is_empty() {
            out.push_str(indent);
        }
        out.push_str(line);
        out.push('\n');
    }
    out.push_str(last);
    out.push('\n');
    Some(out)
}

pub fn resolve(dir: &str, path: &str) -> String {
    let mut up = 0;
    let mut parts: Vec<&str> = dir.split('/').filter(|s| !s.is_empty()).collect();
    for segment in path.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                if parts.pop().is_none() {
                    up += 1;
                }
            }
            name => parts.push(name),
        }
    }
    format!("{}{}", "../".repeat(up), parts.join("/"))
}

/// `L10-L20`, `10-20`, `10-end` or `L10`.
fn lines(part: &str) -> Option<RangeInclusive<usize>> {
    let number = |s: &str| {
        s.strip_prefix('L')
            .unwrap_or(s)
            .parse::<usize>()
            .ok()
            .filter(|n| *n > 0)
    };
    let (from, to) = part.split_once('-').unwrap_or((part, part));
    let to = if to == "end" { Some(usize::MAX) } else { number(to) };
    let (from, to) = (number(from)?, to?);
    Some(from.min(to)..=from.max(to))
}

struct Marker<'l> {
    name: &'l str,
    end: bool,
}

fn marker(line: &str) -> Option<Marker<'_>> {
    static MARKER: OnceLock<Regex> = OnceLock::new();
    if let Some(at) = line.find("ANCHOR") {
        return book_marker(&line[at + "ANCHOR".len()..]);
    }
    if let Some((_, rest)) = line.split_once("--8<-- [") {
        let (kind, name) = rest.split_once(']')?.0.split_once(':')?;
        return Some(Marker {
            name,
            end: kind == "end",
        });
    }
    if let Some(marker) = tag_marker(line) {
        return Some(marker);
    }
    if !line.contains("region") {
        return None;
    }
    let regex = MARKER.get_or_init(|| {
        Regex::new(r"^\s*(?://|#|--|/\*|<!--|;|%|')\s*#?(end)?region\b[ \t]*([\w.-]*)[^\w]*$").expect("region pattern")
    });
    let captures = regex.captures(line).ok()??;
    Some(Marker {
        name: captures.get(2).map_or("", |m| m.as_str()),
        end: captures.get(1).is_some(),
    })
}

/// `// <start>` and `// </start>`, as in the samples of Microsoft.
fn tag_marker(line: &str) -> Option<Marker<'_>> {
    let text = line.trim();
    let rest = ["//", "#", "<!--", "--", "'", "@*", ";"]
        .iter()
        .find_map(|mark| text.strip_prefix(mark))?;
    let rest = rest.trim_end_matches("-->").trim_end_matches("*@").trim();
    let name = rest.strip_prefix('<')?.strip_suffix('>')?;
    let (end, name) = name.strip_prefix('/').map_or((false, name), |name| (true, name));
    let is_name = name
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'));
    (is_name && !name.is_empty()).then_some(Marker { name, end })
}

/// `// ANCHOR: start` and `// ANCHOR_END: start`, as in mdBook.
fn book_marker(rest: &str) -> Option<Marker<'_>> {
    let (end, rest) = match rest.strip_prefix("_END") {
        Some(rest) => (true, rest),
        None => (false, rest),
    };
    let name = rest.strip_prefix(':')?.split_whitespace().next()?;
    Some(Marker { name, end })
}

fn region(all: &[&str], name: &str) -> Option<Range<usize>> {
    let start = all
        .iter()
        .position(|line| marker(line).is_some_and(|m| !m.end && m.name == name))?
        + 1;
    let mut depth = 0;
    for (i, line) in all.iter().enumerate().skip(start) {
        match marker(line) {
            Some(m) if m.end && m.name == name => return Some(start..i),
            Some(m) if m.end && depth == 0 => return Some(start..i),
            Some(m) if m.end => depth -= 1,
            Some(_) => depth += 1,
            None => {}
        }
    }
    Some(start..all.len())
}

pub fn dedent(lines: &[&str]) -> String {
    let indent = lines
        .iter()
        .filter(|line| !line.trim().is_empty())
        .map(|line| line.len() - line.trim_start_matches([' ', '\t']).len())
        .min()
        .unwrap_or(0);
    let mut out = String::new();
    for line in lines {
        out.push_str(line.get(indent..).unwrap_or_default());
        out.push('\n');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const FILE: &str = "import x\n// #region start\nfn a() {\n    // #region inner\n    b();\n    // #endregion\n}\n// #endregion start\nend\n";

    fn cut(written: &str) -> Result<String, String> {
        let snippet = Snippet::parse(written, "docs/page.md").unwrap();
        snippet.cut(FILE).map_err(|problem| problem.text())
    }

    #[test]
    fn finds_the_file() {
        let path = |written| Snippet::parse(written, "docs/setup/page.md").map(|s| s.path);
        assert_eq!(path("./a.ts").as_deref(), Some("docs/setup/a.ts"));
        assert_eq!(path("../../../src/a.ts#x").as_deref(), Some("../src/a.ts"));
        assert_eq!(path("/_code/a.ts").as_deref(), Some("_code/a.ts"));
        assert_eq!(path("app/page.tsx"), None);
    }

    #[test]
    fn cuts_regions_and_lines() {
        assert_eq!(cut("./a.rs#start").unwrap(), "fn a() {\n    b();\n}\n");
        assert_eq!(cut("./a.rs#inner").unwrap(), "b();\n");
        assert_eq!(cut("./a.rs#L9").unwrap(), "end\n");
        assert_eq!(cut("./a.rs#1-3").unwrap(), "import x\nfn a() {\n");
        assert!(cut("./a.rs").unwrap().starts_with("import x\nfn a()"));
        assert!(cut("./a.rs#strat").unwrap_err().contains("Did you mean \"start\""));
        assert!(cut("./a.rs#other").unwrap_err().contains("#region other"));
        assert!(cut("./a.rs#40").unwrap_err().contains("which has 9"));
    }

    #[test]
    fn markers_in_other_languages() {
        for line in [
            "# region a",
            "/* #region a */",
            "<!-- #region a -->",
            "  -- region a",
            "#region a",
        ] {
            assert_eq!(marker(line).map(|m| m.name), Some("a"), "{line}");
        }
        assert!(marker("let region = 1;").is_none());
        assert!(marker("// region of the map where it rains").is_none());
    }

    #[test]
    fn expands_the_markdown_copy() {
        let read = |path: &str| (path == "docs/a.rs").then(|| FILE.to_string());
        let out = expand("  ```rust file=\"./a.rs#inner\"\n  ```\n", "docs/page.md", read);
        assert_eq!(out.unwrap(), "  ```rust file=\"./a.rs#inner\"\n  b();\n  ```\n");
        assert!(expand("```rust\n```\n", "docs/page.md", read).is_none());
    }
}
