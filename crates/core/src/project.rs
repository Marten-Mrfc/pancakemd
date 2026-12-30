//! The repository around the content folder. On a code host, pages link to the source code, use pictures from anywhere
//! and have a README next to the folder with the documentation.

use std::path::{Path, PathBuf};

use crate::code::files;
use crate::content::{Content, is_media};
use crate::links::{self, Resolved, Target};
use crate::route;
use crate::translation;

/// Where pictures from outside of the content folder are published.
pub const OUTSIDE: &str = "_files/";
/// Start of the name of a picture from a notebook.
pub const FROM_NOTEBOOK: &str = "notebook-";
/// The source name of the README outside of the content folder that is the first page of the site.
pub const FRONT: &str = "README.md";

#[derive(Debug, Clone, Default)]
pub struct Project {
    pub root: PathBuf,
    /// The content folder, seen from the root. Empty when it is the root.
    pub place: String,
    /// Address of a file on the web, with `{path}` for its path from the root.
    pub web: Option<String>,
    /// Title of the README when it has none itself.
    pub name: Option<String>,
    /// The folder was not made for this site, so a link to a folder is one to the repository.
    pub is_loose: bool,
    /// Path from the root of the README that is the first page.
    pub front: Option<String>,
    /// Folder for the pictures from notebooks.
    pub cache: Option<PathBuf>,
}

impl Project {
    fn inside(&self, path: &str) -> Option<String> {
        if self.place.is_empty() {
            return Some(path.to_string());
        }
        let rest = path.strip_prefix(self.place.as_str())?;
        (rest.is_empty() || rest.starts_with('/')).then(|| rest.trim_start_matches('/').to_string())
    }

    fn outside_path(&self, path: &str) -> Option<PathBuf> {
        let file = self.root.join(path);
        file.exists().then_some(file)
    }

    /// The front page as a path from the content folder.
    pub fn front_file(&self) -> Option<String> {
        let front = self.front.as_deref()?;
        let up = self.place.split('/').filter(|part| !part.is_empty()).count();
        Some(format!("{}{front}", "../".repeat(up)))
    }
}

/// macOS and Windows find a file whatever its capitals are, but a web server does not.
fn has_these_capitals(path: &Path, file: &str) -> bool {
    let ignores_capitals = cfg!(any(target_os = "macos", windows));
    !ignores_capitals || path.canonicalize().map_or(true, |real| !is_other_case(&real, file))
}

/// Whether the end of a path is the file with other capitals.
fn is_other_case(real: &Path, file: &str) -> bool {
    let lower = |path: &Path| PathBuf::from(path.to_string_lossy().to_lowercase());
    !real.ends_with(file) && lower(real).ends_with(file.to_lowercase())
}

impl Content {
    /// Whether this is the README of the project, which is not in the content folder.
    pub fn is_front(&self, source: &str) -> bool {
        source == FRONT && self.front().is_some()
    }

    pub fn front(&self) -> Option<&str> {
        let front = self.project.as_ref()?.front.as_deref()?;
        (!self.dir.join(FRONT).exists()).then_some(front)
    }

    /// Turns an address in a source file into the address on the site, or on the web for a file that is not on the site.
    pub fn resolve(&self, url: &str, source: &str, base: &str) -> Resolved {
        if let Some((page, id)) = url.split_once("?id=").filter(|_| !url.contains("://")) {
            return self.resolve(&format!("{page}#{id}"), source, base);
        }
        let is_loose = self.project.as_ref().is_some_and(|project| project.is_loose);
        if let Some(rest) = url.strip_prefix("@/").filter(|_| is_loose) {
            return self.resolve(&format!("/{rest}"), source, base);
        }
        let end = url.find(['?', '#']).unwrap_or(url.len());
        if let Some(folder) = url[..end]
            .strip_suffix("/index")
            .filter(|_| is_loose && !url.contains("://"))
        {
            return self.resolve(&format!("{folder}/{}", &url[end..]), source, base);
        }
        let found = links::resolve(url, source, base);
        if !matches!(found.target, Some(Target::Page { .. } | Target::Asset(_))) {
            return found;
        }
        if let Some((_, rest)) = url.split_once("}}/").filter(|(start, _)| start.contains("{{")) {
            return self.resolve(&format!("/{rest}"), source, base);
        }
        let split = url.find(['?', '#']).unwrap_or(url.len());
        let (path, suffix) = (links::decode(&url[..split]), &url[split..]);
        let from_address = || route::resolve(route::stem(source.strip_prefix('_').unwrap_or(source)), &path);
        let is_address = is_loose && path.starts_with("../") && path.ends_with('/') && !route::is_index(source);
        if is_address && !self.has_folder(&files::resolve(route::parent_dir(source), &path)) {
            self.names().used_by(source);
            if let Some(crate::foreign::names::Found::File(file)) = self.names().exact(&from_address()) {
                return links::resolve_file(&file, suffix, base);
            }
        }
        let is_front = self.is_front(source);
        let is_page = route::is_source(&path);
        let from_here = files::resolve(route::parent_dir(source), &path);
        let is_rooted = path.starts_with('/');
        let leaves = !is_rooted && from_here.starts_with("../");
        let is_sure =
            !is_front && !leaves && !self.media_only && !is_loose && (is_page || is_media(&path)) && !self.is_vault();
        let here = if is_rooted {
            path.trim_start_matches('/')
        } else {
            from_here.as_str()
        };
        let is_same = |route: &str| route.trim_matches('/') == here.trim_end_matches('/');
        let was_asked = matches!(&found.target, Some(Target::Page { route, .. }) if is_same(route));
        if is_sure || !is_front && !leaves && (self.has(&found) || !was_asked && self.has_page(here)) {
            return found;
        }
        let inside = |file: &str| links::resolve_file(file, suffix, base);
        if let Some(project) = self.project.as_ref().filter(|_| self.fallback.is_none()) {
            let at_root = |path: String| path.trim_start_matches("../").to_string();
            let own = match is_front {
                true => project.front.clone().unwrap_or_default(),
                false => route::resolve(&project.place, source),
            };
            let at = match is_rooted {
                true => files::resolve("", &path),
                false => at_root(files::resolve(route::parent_dir(&own), &path)),
            };
            if project.front.as_deref() == Some(at.as_str()) && self.front().is_some() {
                return inside(FRONT);
            }
            if let Some(on_site) = project
                .inside(&at)
                .map(|file| (self.has_page(&file), inside(&file)))
                .filter(|(is_page, site)| *is_page || self.has(site))
                .map(|(_, site)| site)
            {
                return on_site;
            }
            if let Some(outside) = self.outside(project, &at, suffix, base) {
                return outside;
            }
            if is_loose && is_media(&path) && (is_rooted || path.contains('/')) {
                let at = files::resolve("", &path);
                let beside = route::parent_dir(&project.place).trim_end_matches('/');
                for folder in ["", "static/", "public/", "assets/", "src/"] {
                    let at = files::resolve(beside, &format!("{folder}{at}"));
                    if let Some(outside) = self
                        .outside(project, &at, suffix, base)
                        .filter(|found| found.target.is_some())
                    {
                        return outside;
                    }
                }
            }
        }
        if let Some(page) = path.strip_suffix(".html") {
            let page = format!("{page}.md{suffix}");
            let written = links::resolve(&page, source, base);
            if self.has(&written) {
                return written;
            }
        }
        if is_rooted && is_loose {
            self.names().used_by(source);
            if let Some(file) = self.names().rooted(&path, source) {
                return inside(&file);
            }
        }
        if is_loose && is_page && !is_rooted {
            self.names().used_by(source);
            if let Some(crate::foreign::names::Found::File(file)) = self.names().exact(&from_here) {
                return inside(&file);
            }
            if let Some(file) = self.names().rooted(&format!("/{}", route::stem(&path)), "") {
                return inside(&file);
            }
        }
        if is_loose && !is_page && !is_rooted && !path.starts_with('.') && path.contains('/') {
            self.names().used_by(source);
            if let Some(file) = self.names().rooted(&format!("/{path}"), "") {
                return inside(&file);
            }
        }
        if is_loose && let Some(name) = dated_name(&path) {
            self.names().used_by(source);
            if let Some(crate::foreign::names::Found::File(file)) = self.names().find(&name, source) {
                return inside(&file);
            }
        }
        if is_loose && path.starts_with("../") && !is_media(&path) {
            self.names().used_by(source);
            if let Some(file) = self.names().rooted(&from_address(), source) {
                return inside(&file);
            }
        }
        if is_loose && is_media(&path) {
            let end = path.trim_start_matches(['.', '/']);
            self.names().used_by(source);
            let original = from_here
                .split_once('/')
                .filter(|(first, _)| translation::name_of(first).is_some());
            if let Some((_, rest)) = original
                && self.asset(&format!("en/{rest}")).is_file()
            {
                return inside(&format!("en/{rest}"));
            }
            if end.contains('/')
                && let Some(crate::foreign::names::Found::File(file)) = self.names().find(end, source)
            {
                return inside(&file);
            }
        }
        let is_name = !path.contains('/') && (is_page || !path.contains('.'));
        if is_loose && is_name {
            self.names().used_by(source);
        }
        if (self.is_vault() || is_loose && is_name)
            && let Some(crate::foreign::names::Found::File(file)) = self.names().find(&path, source)
        {
            return inside(&file);
        }
        found
    }

    /// A file in the repository that is not on the site: a picture comes along, and everything else is on the web.
    fn outside(&self, project: &Project, at: &str, suffix: &str, base: &str) -> Option<Resolved> {
        if at.is_empty() {
            return None;
        }
        let file = project.outside_path(at)?;
        if file.is_file() && is_media(at) && self.may_use(at, &file) {
            return Some(links::resolve_file(&format!("{OUTSIDE}{at}"), suffix, base));
        }
        let in_content = !project.is_loose && project.inside(at).is_some();
        let web = project.web.as_deref().filter(|_| !in_content || file.is_file())?;
        Some(Resolved {
            href: format!("{}{suffix}", web.replace("{path}", &links::encode(at))),
            target: None,
        })
    }

    /// Whether there is a file for this address.
    fn has(&self, found: &Resolved) -> bool {
        match &found.target {
            Some(Target::Asset(file)) => {
                self.is_wanted(file)
                    && !self.is_excluded(file)
                    && self.asset(file).is_file()
                    && self.may_use(file, &self.asset(file))
            }
            Some(Target::Page { route, .. }) => self.has_page(route.trim_matches('/')),
            _ => false,
        }
    }

    /// Whether there is a page for a path in the content folder, with or without the end of its file name.
    fn has_page(&self, name: &str) -> bool {
        let name = name.trim_end_matches('/');
        if name.is_empty() && self.front().is_some() {
            return true;
        }
        let is_there = |file: &str| {
            route::is_source(file)
                && !file.starts_with('.')
                && !self.is_excluded(file)
                && !crate::content::is_ignored(file)
                && self.path(file).is_file()
                && has_these_capitals(&self.path(file), file)
        };
        let indexes = [
            "index.md",
            "README.md",
            "_index.md",
            "index.mdx",
            "readme.md",
            "index.markdown",
            "index.qmd",
            "index.Rmd",
        ];
        if name.is_empty() {
            return indexes.into_iter().any(is_there);
        }
        let ends = ["", ".md", ".mdx", ".ipynb", ".markdown", ".qmd", ".Rmd"];
        ends.into_iter().any(|end| is_there(&format!("{name}{end}")))
            || self.has_folder(name) && indexes.into_iter().any(|index| is_there(&format!("{name}/{index}")))
    }

    fn has_folder(&self, name: &str) -> bool {
        let original = self.fallback.as_ref().map(|fallback| fallback.dir.join(name));
        self.path(name).is_dir() || original.is_some_and(|folder| folder.is_dir())
    }

    /// The file behind a path that starts with `_files/`.
    pub fn outside_file(&self, file: &str) -> Option<PathBuf> {
        let project = self.project.as_ref()?;
        if self.is_front(file) {
            return Some(project.root.join(project.front.as_deref()?));
        }
        let path = file.strip_prefix(OUTSIDE)?;
        if path.starts_with(FROM_NOTEBOOK) && !path.contains('/') {
            return Some(project.cache.as_ref()?.join(path));
        }
        Some(project.root.join(Path::new(path)))
    }
}

/// The file name of a post, from the address that Jekyll gives it: `/blog/2024/01/25/lamps/` is `2024-01-25-lamps`.
fn dated_name(path: &str) -> Option<String> {
    let path = path.strip_prefix('/')?.trim_end_matches('/');
    let mut parts = path.strip_suffix(".html").unwrap_or(path).rsplit('/');
    let (name, day, month, year) = (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
    let name = format!("{year}-{month}-{day}-{name}");
    route::dated(&name).is_some().then_some(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn other_capitals() {
        assert!(is_other_case(Path::new("/a/api/setup.md"), "api/Setup.md"));
        assert!(!is_other_case(Path::new("/a/api/setup.md"), "api/setup.md"));
        assert!(!is_other_case(Path::new("/elsewhere/part.md"), "api/setup.md"));
    }

    #[test]
    fn links_to_the_rest_of_the_repository() {
        let root = std::env::temp_dir().join(format!("pancakemd-project-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        for file in [
            "README.md",
            "LICENSE",
            "src/main.rs",
            "art/logo.png",
            "docs/a.md",
            "docs/b/c.md",
            "docs/02 Long name.md",
            "docs/shot.png",
        ] {
            fs::create_dir_all(root.join(file).parent().unwrap()).unwrap();
            fs::write(root.join(file), "x").unwrap();
        }
        let content = Content {
            dir: root.join("docs"),
            project: Some(Project {
                root: root.clone(),
                place: "docs".into(),
                web: Some("https://host/r/blob/main/{path}".into()),
                front: Some("README.md".into()),
                ..Project::default()
            }),
            ..Content::default()
        };
        let href = |url: &str, source: &str| content.resolve(url, source, "/x/").href;
        assert_eq!(href("docs/a.md#b", "README.md"), "/x/a/#b");
        assert_eq!(href("a?id=b", "a.md"), "/x/a/#b");
        assert_eq!(href("./docs/shot.png", "README.md"), "/x/shot.png");
        assert_eq!(href("art/logo.png", "README.md"), "/x/_files/art/logo.png");
        assert_eq!(href("LICENSE", "README.md"), "https://host/r/blob/main/LICENSE");
        assert_eq!(
            href("../../src/main.rs#L3", "b/c.md"),
            "https://host/r/blob/main/src/main.rs#L3"
        );
        assert_eq!(href("../src", "a.md"), "https://host/r/blob/main/src");
        assert_eq!(href("../README.md", "a.md"), "/x/");
        assert_eq!(href("/docs/a.md", "README.md"), "/x/a/");
        assert_eq!(href("b/c.html", "a.md"), "/x/b/c/");
        assert_eq!(href("02 Long name.md", "a.md"), "/x/Long-name/");
        assert_eq!(href("docs/02%20Long%20name.md", "README.md"), "/x/Long-name/");
        assert_eq!(href("./nothing.md", "a.md"), "/x/nothing/");
        assert_eq!(href("https://a.b", "a.md"), "https://a.b");
        assert_eq!(content.path("README.md"), root.join("README.md"));
        assert_eq!(content.path("_files/art/logo.png"), root.join("art/logo.png"));
        assert!(content.files().unwrap().contains(&"README.md".to_string()));
        fs::remove_dir_all(&root).unwrap();
    }
}
