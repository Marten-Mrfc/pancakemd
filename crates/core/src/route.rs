use crate::{notebook, notion};

/// Whether a file becomes a page: Markdown, or a notebook or database that is turned into it.
pub fn is_source(path: &str) -> bool {
    is_markdown(path) || notebook::is_notebook(path) || notion::is_database(path)
}

pub fn is_markdown(path: &str) -> bool {
    MARKDOWN.iter().any(|end| path.ends_with(end))
}

/// Endings of files with Markdown. The last ones are of Quarto, R Markdown and Livebook.
pub const MARKDOWN: [&str; 8] = [".md", ".MD", ".mdx", ".markdown", ".qmd", ".Rmd", ".rmd", ".livemd"];

/// Files and folders that start with an underscore hold shared content and never become pages. An `_index.md` is the
/// page of its folder, as Hugo writes it.
pub fn is_partial(source: &str) -> bool {
    let end = if is_hugo_index(source) {
        source.len() - HUGO_INDEX.len()
    } else {
        source.len()
    };
    source[..end].split('/').any(|segment| segment.starts_with('_'))
}

pub const HUGO_INDEX: &str = "_index.md";

fn is_hugo_index(source: &str) -> bool {
    source.rsplit('/').next() == Some(HUGO_INDEX)
}

/// Whether the page of a folder gives way to an `index.md` beside it.
pub fn is_second_index(source: &str) -> bool {
    is_readme(source) || is_hugo_index(source)
}

/// Files in this folder are published at the root of the site, as they are.
pub const PUBLIC: &str = "public/";

pub fn is_page(source: &str) -> bool {
    is_source(source) && !source.starts_with(PUBLIC)
}

/// The page of a folder: an index, or a README as on code hosts.
pub fn is_index(source: &str) -> bool {
    let name = source.rsplit('/').next().unwrap_or(source);
    let is_named = |name: &str| name == "index" || name.starts_with('(') && order_prefix(name).1 == "index";
    is_named(stem(name)) && is_markdown(name) || name == HUGO_INDEX || is_readme(source)
}

pub fn is_readme(source: &str) -> bool {
    let name = source.rsplit('/').next().unwrap_or(source);
    stem(name).eq_ignore_ascii_case("readme") && is_markdown(name)
}

pub fn stem(source: &str) -> &str {
    MARKDOWN
        .iter()
        .find_map(|end| source.strip_suffix(end))
        .or_else(|| source.strip_suffix(".ipynb"))
        .or_else(|| source.strip_suffix(".csv").filter(|_| notion::is_database(source)))
        .unwrap_or(source)
}

/// Splits an ordering prefix off a file or folder name: `01-setup` is number 1, `setup`.
/// SolidStart writes it as `(1)setup`.
pub fn order_prefix(name: &str) -> (Option<u32>, &str) {
    if let Some((number, clean)) = name.strip_prefix('(').and_then(|rest| rest.split_once(')'))
        && (1..=3).contains(&number.len())
        && number.bytes().all(|byte| byte.is_ascii_digit())
        && !clean.trim().is_empty()
    {
        return (number.parse().ok(), clean.trim_start());
    }
    let digits = name.bytes().take_while(u8::is_ascii_digit).count();
    let rest = &name[digits..];
    if !(1..=3).contains(&digits) {
        return (None, name);
    }
    let clean = match rest.as_bytes().first() {
        Some(b'-' | b'_') => rest[1..].trim_start_matches([' ', '-', '_']),
        Some(b'.' | b' ') if !rest[1..].starts_with(|c: char| c.is_ascii_digit()) => rest[1..].trim_start(),
        _ => return (None, name),
    };
    if clean.is_empty() || is_version(name) || rest == ".x" || rest.starts_with(".x-") || route_like_date(name) {
        return (None, name);
    }
    (name[..digits].parse().ok(), clean)
}

/// `3-10-deprecations` is about version 3.10, and not the third page. With a zero in front it is a number: `03-10-tips`.
fn is_version(name: &str) -> bool {
    let mut parts = name.split('-');
    let is_number = |part: &str| (1..=2).contains(&part.len()) && part.bytes().all(|b| b.is_ascii_digit());
    !name.starts_with('0') && parts.next().is_some_and(is_number) && parts.next().is_some_and(is_number)
}

fn route_like_date(name: &str) -> bool {
    name.split(['-', '_', '.', ' '])
        .all(|part| part.bytes().all(|b| b.is_ascii_digit()))
}

/// Splits `2026-12-18-lamps` into its day and its name.
pub fn dated(name: &str) -> Option<(&str, &str)> {
    let (date, rest) = name.split_at_checked(10)?;
    let is_date = date.bytes().enumerate().all(|(i, b)| match i {
        4 | 7 => b == b'-',
        _ => b.is_ascii_digit(),
    });
    let rest = rest.strip_prefix(['-', '_', ' '])?;
    (is_date && !rest.is_empty()).then_some((date, rest))
}

/// The address of a page. A folder never ends in `.md`, because the Markdown copy of the page beside it may have that name,
/// and never is a file of the site such as `llms.txt`.
pub fn route_for(source: &str) -> String {
    let path = if is_index(source) {
        parent_dir(source)
    } else {
        stem(source)
    };
    let mut route = String::with_capacity(path.len() + 2);
    route.push('/');
    let path = path.strip_prefix('_').unwrap_or(path);
    for segment in path.split('/').filter(|segment| !segment.is_empty()) {
        let short = notion::short_name(segment);
        let name = order_prefix(short.as_deref().unwrap_or(segment)).1;
        for (i, part) in name.split(char::is_whitespace).enumerate() {
            if i > 0 {
                route.push('-');
            }
            if part.contains(['#', '?', '%']) {
                route.push_str(&without_signs(part));
            } else {
                route.push_str(part);
            }
        }
        let is_file = route.ends_with(".md") || !route[1..].contains('/') && route.ends_with(".txt");
        if is_file && let Some(dot) = route.rfind('.') {
            route.replace_range(dot..=dot, "-");
        }
        route.push('/');
    }
    route
}

/// Takes out the signs that end or escape an address: `C#` becomes `C-sharp`, and `Why?` becomes `Why`.
fn without_signs(part: &str) -> String {
    let named = match part.strip_suffix('#') {
        Some(name) if !name.is_empty() => format!("{name}-sharp"),
        _ => part.to_string(),
    };
    let plain = named.replace('#', "-").replace(['?', '%'], "");
    if plain.is_empty() { "-".to_string() } else { plain }
}

/// Names of folders that are read letter by letter.
const ACRONYMS: [&str; 10] = ["api", "cli", "sdk", "faq", "ui", "css", "html", "sql", "seo", "ide"];

/// A readable name for a file or folder: `01-getting-started.md` becomes "Getting started", and `CONTRIBUTING.md`
/// "Contributing". Short names in capitals, such as `FAQ.md`, stay as they are.
pub fn humanize(name: &str) -> String {
    let name = notion::clean_name(stem(name));
    let mut words = order_prefix(name).1.replace(['-', '_'], " ");
    let is_loud = words.len() > 5 && words.bytes().all(|byte| byte.is_ascii_uppercase() || byte == b' ');
    if is_loud {
        words.make_ascii_lowercase();
    }
    if ACRONYMS.contains(&words.trim()) {
        return words.trim().to_uppercase();
    }
    let mut chars = words.trim().chars();
    chars
        .next()
        .map_or_else(|| name.to_string(), |first| first.to_uppercase().chain(chars).collect())
}

pub fn parent_dir(source: &str) -> &str {
    source.rfind('/').map_or("", |i| &source[..i])
}

pub fn resolve(dir: &str, relative: &str) -> String {
    let mut parts: Vec<&str> = dir.split('/').filter(|p| !p.is_empty()).collect();
    for part in relative.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            other => parts.push(other),
        }
    }
    parts.join("/")
}

pub fn with_base(base: &str, path: &str) -> String {
    let base = base.trim_end_matches('/');
    let path = path.trim_start_matches('/');
    format!("{base}/{path}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes() {
        assert_eq!(route_for("index.mdx"), "/");
        assert_eq!(route_for("docs/index.md"), "/docs/");
        assert_eq!(route_for("README.md"), "/");
        assert_eq!(route_for("docs/_index.md"), "/docs/");
        assert!(!is_partial("docs/_index.md") && is_partial("_docs/_index.md") && is_partial("docs/_part.md"));
        assert_eq!(route_for("docs/Readme.md"), "/docs/");
        assert_eq!(route_for("docs/01-syntax.mdx"), "/docs/syntax/");
        assert_eq!(route_for("01-docs/02-guide/index.mdx"), "/docs/guide/");
        assert_eq!(route_for("docs/3. My page.md"), "/docs/My-page/");
        assert_eq!(route_for("docs/page.md.md"), "/docs/page-md/");
        assert_eq!(route_for("llms.txt.md"), "/llms-txt/");
        assert_eq!(route_for("langs/C#.md"), "/langs/C-sharp/");
        assert_eq!(route_for("why?/100% a#b.md"), "/why/100-a-b/");
        assert_eq!(route_for("GUIDE.MD"), "/GUIDE/");
        assert_eq!(route_for("docs/robots.txt.md"), "/docs/robots.txt/");
        assert_eq!(route_for("(2)guides/(0)css.mdx"), "/guides/css/");
        assert_eq!(route_for("(2)guides/(0)index.mdx"), "/guides/");
    }

    #[test]
    fn only_real_order_prefixes_are_removed() {
        assert_eq!(order_prefix("10-setup"), (Some(10), "setup"));
        assert_eq!(order_prefix("404"), (None, "404"));
        assert_eq!(order_prefix("3-10-changes"), (None, "3-10-changes"));
        assert_eq!(order_prefix("03-10-tips"), (Some(3), "10-tips"));
        assert_eq!(order_prefix("3-2fa"), (Some(3), "2fa"));
        assert_eq!(order_prefix("1.2.0"), (None, "1.2.0"));
        assert_eq!(order_prefix("1.2-notes"), (None, "1.2-notes"));
        assert_eq!(order_prefix("2024-01-02-news"), (None, "2024-01-02-news"));
        assert_eq!(order_prefix("12-24"), (None, "12-24"));
        assert_eq!(order_prefix("3d-models"), (None, "3d-models"));
    }

    #[test]
    fn readable_names() {
        assert_eq!(humanize("01-getting-started.md"), "Getting started");
        assert_eq!(humanize("élan_vital"), "Élan vital");
        assert_eq!(humanize("404.md"), "404");
        assert_eq!(humanize("CODE_OF_CONDUCT.md"), "Code of conduct");
        assert_eq!(humanize("FAQ.md"), "FAQ");
        assert_eq!(humanize("02-api"), "API");
    }

    #[test]
    fn resolves() {
        assert_eq!(resolve("docs/a", "../b/c.md"), "docs/b/c.md");
        assert_eq!(resolve("docs", "./img.png"), "docs/img.png");
        assert_eq!(with_base("/", "docs/x/"), "/docs/x/");
        assert_eq!(with_base("/v1/", "/docs/"), "/v1/docs/");
    }
}
