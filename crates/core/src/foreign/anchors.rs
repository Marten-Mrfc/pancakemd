//! Links to a heading on the same page that miss it by a capital, an accent or a sign, such as `#Bezpecnost` for
//! "Bezpečnost". Lists of contents that people write themselves are full of them. On GitHub `#readme` is the top.

use std::collections::{HashMap, HashSet};

use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

use crate::links::{self, Target};
use crate::markdown::{Collected, Fragment};

const LINK: &str = "href=\"#";

pub fn mend(body: &mut Fragment, found: &mut Collected) {
    let is_missing =
        |target: &Target| matches!(target, Target::Anchor(id) if !id.is_empty() && !found.anchors.contains(id));
    if !found.links.iter().any(|link| is_missing(&link.target)) {
        return;
    }
    let mut known: HashMap<String, Option<&str>> = HashMap::new();
    for id in &found.anchors {
        known.entry(key(id)).and_modify(|id| *id = None).or_insert(Some(id));
    }
    let meant = |id: &str| {
        if id.eq_ignore_ascii_case("readme") || id.bytes().all(|byte| byte == b'#') {
            return Some(String::new());
        }
        let id = known.get(&key(id)).copied().flatten()?;
        (!id.contains(['"', '&', '<'])).then(|| id.to_string())
    };
    mend_fragment(body, &found.anchors, &meant);
    for link in &mut found.links {
        if let Target::Anchor(id) = &link.target
            && !found.anchors.contains(id)
            && let Some(id) = meant(id)
        {
            link.target = Target::Anchor(id);
        }
    }
}

fn mend_fragment(fragment: &mut Fragment, anchors: &HashSet<String>, meant: &impl Fn(&str) -> Option<String>) {
    let mut out = String::new();
    let mut done = 0;
    for (at, _) in fragment.html.match_indices(LINK) {
        let start = at + LINK.len();
        let Some(length) = fragment.html[start..].find('"') else {
            break;
        };
        let id = links::decode(&fragment.html[start..start + length]);
        if id.is_empty() || anchors.contains(id.as_str()) {
            continue;
        }
        if let Some(id) = meant(&id) {
            out.push_str(&fragment.html[done..start]);
            out.push_str(&id);
            done = start + length;
        }
    }
    if done > 0 {
        out.push_str(&fragment.html[done..]);
        fragment.html = out;
    }
    for slot in &mut fragment.slots {
        slot.children
            .iter_mut()
            .for_each(|children| mend_fragment(children, anchors, meant));
    }
}

/// The letters and digits without case and accents.
pub fn key(id: &str) -> String {
    id.nfd()
        .filter(|c| c.is_alphanumeric() && !is_combining_mark(*c))
        .flat_map(char::to_lowercase)
        .map(|c| if c == 'ı' { 'i' } else { c })
        .collect()
}
