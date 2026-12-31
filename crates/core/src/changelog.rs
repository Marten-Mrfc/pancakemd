//! A `CHANGELOG.md` as [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) writes it becomes a list of
//! `:::update` blocks, so that its versions get dates, tags, a filter and a feed. The headings of release-please,
//! conventional-changelog and Changesets are read too. The file itself stays as it is.

use std::collections::{BTreeSet, HashMap};
use std::fmt::Write;

/// What `### …` headings in a version say about it, as the tag that readers can filter on.
const GROUPS: [(&str, &str); 12] = [
    ("added", "added"),
    ("changed", "changed"),
    ("deprecated", "deprecated"),
    ("removed", "removed"),
    ("fixed", "fixed"),
    ("security", "security"),
    ("features", "added"),
    ("bug fixes", "fixed"),
    ("breaking", "breaking"),
    ("breaking changes", "breaking"),
    ("⚠ breaking changes", "breaking"),
    ("major changes", "breaking"),
];

struct Version<'t> {
    /// Line of its `##` heading.
    start: usize,
    /// Line after its last one.
    end: usize,
    name: &'t str,
    link: Option<&'t str>,
    date: Option<&'t str>,
    yanked: bool,
    tags: Vec<&'static str>,
    /// Longest run of colons that starts a line, so that the block around it can have more.
    colons: usize,
    is_empty: bool,
}

/// Whether a file with this name is read as a changelog.
pub fn is_changelog(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.eq_ignore_ascii_case("changelog.md") || name.eq_ignore_ascii_case("changelog.mdx")
}

/// The same text with every version as a `:::update` block. Without a version heading there is nothing to do.
/// Lines stay where they are, so that problems point at the right place in the file.
pub fn convert(text: &str, keeps_title: bool) -> Option<String> {
    let lines: Vec<&str> = text.lines().collect();
    let (versions, links, title) = read(&lines);
    if versions.is_empty() {
        return None;
    }
    let mut out = String::with_capacity(text.len() + versions.len() * 80);
    let mut versions = versions.into_iter().peekable();
    let mut open: Option<(usize, String)> = None;
    let mut skip_to = 0;
    for (number, line) in lines.iter().enumerate() {
        if let Some((end, fence)) = &open
            && *end == number
        {
            close(&mut out, fence);
            open = None;
        }
        if let Some(version) = versions.next_if(|version| version.start == number) {
            if version.is_empty && version.date.is_none() {
                skip_to = version.end;
            } else {
                let fence = ":".repeat((version.colons + 1).max(3));
                open_block(&mut out, &fence, &version, &links);
                open = Some((version.end, fence));
                continue;
            }
        }
        let dropped = number < skip_to && !is_definition(line) || !keeps_title && title == Some(number);
        if !dropped {
            out.push_str(&group_heading(line).unwrap_or_else(|| (*line).to_string()));
        }
        out.push('\n');
    }
    if let Some((_, fence)) = &open {
        close(&mut out, fence);
    }
    Some(out)
}

/// The closing fence takes the place of the blank line above the next heading, when there is one.
fn close(out: &mut String, fence: &str) {
    if out.ends_with("\n\n") {
        out.pop();
    }
    out.push_str(fence);
    out.push('\n');
}

fn open_block(out: &mut String, fence: &str, version: &Version, links: &HashMap<String, &str>) {
    let _ = write!(out, "{fence}update[{}]{{", version.name);
    if let Some(date) = version.date {
        let _ = write!(out, "date={date} ");
    }
    let yanked = version.yanked.then_some("yanked");
    let tags: Vec<&str> = yanked.into_iter().chain(version.tags.iter().copied()).collect();
    let _ = write!(out, "tags=\"{}\"", tags.join(", "));
    let address = version
        .link
        .or_else(|| links.get(&version.name.to_lowercase()).copied());
    if let Some(address) = address {
        let address = address.replace('"', "%22").replace('}', "%7D");
        let _ = write!(out, " compare=\"{address}\"");
    }
    out.push_str("}\n");
}

/// The versions, the addresses of `[name]: …` lines, and the line of the `#` title.
fn read<'t>(lines: &[&'t str]) -> (Vec<Version<'t>>, HashMap<String, &'t str>, Option<usize>) {
    let mut versions: Vec<Version> = Vec::new();
    let mut links = HashMap::new();
    let mut title = None;
    let mut fence: Option<&str> = None;
    let mut is_open = false;
    for (number, line) in lines.iter().enumerate() {
        let trimmed = line.trim_start();
        if let Some(marker) = fence {
            if trimmed.starts_with(marker) && trimmed.trim_start_matches(&marker[..1]).trim().is_empty() {
                fence = None;
            }
            continue;
        }
        if let Some(marker) = code_fence(trimmed) {
            fence = Some(marker);
        }
        if let Some(heading) = line.strip_prefix("## ") {
            if is_open && let Some(last) = versions.last_mut() {
                last.end = number;
            }
            let version = version(heading.trim(), number, lines.len());
            is_open = version.is_some();
            versions.extend(version);
            continue;
        }
        if title.is_none() && versions.is_empty() && line.starts_with("# ") {
            title = Some(number);
        }
        if let Some((name, address)) = definition(line) {
            links.insert(name.to_lowercase(), address);
            continue;
        }
        let Some(version) = versions.last_mut().filter(|_| is_open) else {
            continue;
        };
        version.is_empty &= trimmed.is_empty();
        version.colons = version
            .colons
            .max(trimmed.len() - trimmed.trim_start_matches(':').len());
        if let Some(group) = line.strip_prefix("### ")
            && let Some(tag) = group_tag(group)
            && !version.tags.contains(&tag)
        {
            version.tags.push(tag);
        }
    }
    (versions, links, title)
}

fn code_fence(line: &str) -> Option<&str> {
    let mark = line.chars().next().filter(|c| matches!(c, '`' | '~'))?;
    let length = line.len() - line.trim_start_matches(mark).len();
    (length >= 3).then(|| &line[..length])
}

/// `[1.2.0](address) - 2026-01-31 [YANKED]`, with or without the brackets, the address and the date.
fn version(heading: &str, start: usize, end: usize) -> Option<Version<'_>> {
    let (name, rest) = match heading.strip_prefix('[') {
        Some(inside) => inside.split_once(']')?,
        None => heading.split_once(char::is_whitespace).unwrap_or((heading, "")),
    };
    if !is_version(name) {
        return None;
    }
    let (link, rest) = match rest.strip_prefix('(').and_then(|rest| rest.split_once(')')) {
        Some((address, after)) if !is_date(address) => (Some(address), after),
        _ => (None, rest),
    };
    let mut rest = rest.trim().trim_start_matches(['-', '–', '—']).trim();
    let yanked = rest.to_ascii_uppercase().ends_with("[YANKED]");
    if yanked {
        rest = rest[..rest.len() - "[YANKED]".len()].trim_end();
    }
    let day = rest.trim_start_matches('(').trim_end_matches(')');
    if !day.is_empty() && !is_date(day) && !day.eq_ignore_ascii_case("unreleased") {
        return None;
    }
    Some(Version {
        start,
        end,
        name,
        link,
        date: Some(day).filter(|day| is_date(day)),
        yanked,
        tags: Vec::new(),
        colons: 0,
        is_empty: true,
    })
}

/// `Unreleased`, or numbers with dots between them such as `1.4.0` and `v2.0.0-rc.1`.
fn is_version(name: &str) -> bool {
    if name.eq_ignore_ascii_case("unreleased") {
        return true;
    }
    let numbers = name.strip_prefix(['v', 'V']).unwrap_or(name);
    let core = numbers.split(['-', '+']).next().unwrap_or_default();
    let parts: BTreeSet<bool> = core
        .split('.')
        .map(|part| !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_digit()))
        .collect();
    core.contains('.') && parts == BTreeSet::from([true]) && !name.contains(char::is_whitespace)
}

/// Whether a text is a day such as `2026-12-18`.
pub fn is_date(text: &str) -> bool {
    text.len() == 10
        && text.bytes().enumerate().all(|(i, byte)| match i {
            4 | 7 => byte == b'-',
            _ => byte.is_ascii_digit(),
        })
}

fn definition(line: &str) -> Option<(&str, &str)> {
    let (name, rest) = line.strip_prefix('[')?.split_once("]:")?;
    let address = rest.split_whitespace().next()?;
    Some((name, address.trim_start_matches('<').trim_end_matches('>')))
}

fn is_definition(line: &str) -> bool {
    definition(line).is_some()
}

fn group_tag(heading: &str) -> Option<&'static str> {
    let heading = heading.trim().to_lowercase();
    GROUPS.iter().find(|(name, _)| *name == heading).map(|(_, tag)| *tag)
}

/// `### Added` stays a heading, but outside the table of contents, which would repeat it under every version.
fn group_heading(line: &str) -> Option<String> {
    let group = line.strip_prefix("### ")?.trim();
    group_tag(group).map(|_| format!("<h3>{group}</h3>"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOG: &str = "# Changelog\n\nAll notable changes.\n\n## [Unreleased]\n\n## [1.1.0] - 2026-02-01\n\n### Added\n\n- A thing\n\n### Fixed\n\n- A bug\n\n## [1.0.0] - 2026-01-01 [YANKED]\n\n### Removed\n\n- Old\n\n[unreleased]: https://example.com/compare/v1.1.0...HEAD\n[1.1.0]: https://example.com/compare/v1.0.0...v1.1.0\n";

    #[test]
    fn versions_become_updates_on_the_same_lines() {
        let out = convert(LOG, true).unwrap();
        let at = |text: &str| out.lines().position(|line| line == text);
        assert_eq!(
            at(
                ":::update[1.1.0]{date=2026-02-01 tags=\"added, fixed\" compare=\"https://example.com/compare/v1.0.0...v1.1.0\"}"
            ),
            Some(6)
        );
        assert_eq!(
            at(":::update[1.0.0]{date=2026-01-01 tags=\"yanked, removed\"}"),
            Some(16)
        );
        assert_eq!(at("<h3>Added</h3>"), Some(8));
        assert_eq!(out.lines().filter(|line| *line == ":::").count(), 2);
        assert!(!out.contains("Unreleased]"));
        assert!(out.contains("[1.1.0]: https://example.com"));
        assert!(out.starts_with("# Changelog\n"));
        assert!(convert(LOG, false).unwrap().starts_with('\n'));
    }

    #[test]
    fn other_tools_write_their_headings_differently() {
        let out = convert("## [2.0.0](https://a.dev/c) (2026-03-04)\n\n### ⚠ BREAKING CHANGES\n\n- x\n## 1.2.0\n\n### Patch Changes\n\n- y\n", true).unwrap();
        assert!(out.starts_with(":::update[2.0.0]{date=2026-03-04 tags=\"breaking\" compare=\"https://a.dev/c\"}\n"));
        assert!(out.contains("- x\n:::\n:::update[1.2.0]{tags=\"\"}\n"));
        assert!(out.contains("### Patch Changes"));
    }

    #[test]
    fn other_headings_and_code_stay() {
        assert_eq!(
            convert("## Installing\n\n## 2 ways\n\n## 1.5 times faster\n", true),
            None
        );
        assert_eq!(convert("```md\n## [1.0.0] - 2026-01-01\n```\n", true), None);
        let out = convert("## 1.0.0\n\n::::tabs\n::::\n\n## Links\n\ntext\n", true).unwrap();
        assert!(out.starts_with(":::::update[1.0.0]"));
        assert!(out.contains("::::\n:::::\n## Links\n"));
    }
}
