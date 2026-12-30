use std::collections::{BTreeMap, HashMap, HashSet};

use crate::links::{self, Link, Target};

/// Names in code that lead to a page, from `code.links` in the config.
#[derive(Debug, Default)]
pub struct CodeLinks {
    names: HashMap<String, Linked>,
    /// The same addresses, to check that their pages exist.
    pub targets: Vec<Link>,
}

#[derive(Debug)]
struct Linked {
    href: String,
    /// The page that explains the name as a whole, where a link would lead to itself.
    route: Option<String>,
}

impl CodeLinks {
    /// Addresses start at the content folder.
    pub fn new(written: &BTreeMap<String, String>, base: &str) -> Self {
        let mut found = CodeLinks::default();
        for (name, url) in written {
            let resolved = links::resolve(url, "", base);
            let route = match &resolved.target {
                Some(Target::Page { route, anchor: None }) => Some(route.clone()),
                _ => None,
            };
            if let Some(target) = resolved.target {
                found.targets.push(Link {
                    target,
                    raw: url.clone(),
                    file: "pancakemd.config.ts".into(),
                    line: 0,
                });
            }
            let linked = Linked {
                href: resolved.href,
                route,
            };
            found.names.insert(name.trim_end_matches("()").to_string(), linked);
        }
        found
    }

    /// The address for `name` or `name()`, as seen from a page.
    pub fn find(&self, code: &str, from: &str) -> Option<&str> {
        if self.names.is_empty() {
            return None;
        }
        let linked = self.names.get(code.trim_end_matches("()"))?;
        (linked.route.as_deref() != Some(from)).then_some(linked.href.as_str())
    }
}

/// Links the first use of every name in one piece of code, so the keyboard does not stop at each of them.
pub struct Linker<'l> {
    links: &'l CodeLinks,
    from: &'l str,
    used: HashSet<&'l str>,
}

impl<'l> Linker<'l> {
    pub fn new(links: &'l CodeLinks, from: &'l str) -> Self {
        Linker {
            links,
            from,
            used: HashSet::new(),
        }
    }

    /// Whether there are no names to link at all.
    pub fn is_idle(&self) -> bool {
        self.links.names.is_empty()
    }

    pub fn next(&mut self, name: &str) -> Option<&'l str> {
        let href = self.links.find(name, self.from)?;
        self.used.insert(href).then_some(href)
    }
}
