//! Feeds as RSS, Atom and JSON: one for every page with dated `:::update` blocks, and one for every folder with dated
//! pages.

use std::fmt::Write;

use serde_json::{Value, json};

use crate::export::{ExportOptions, File, absolute, flag};
use crate::images::escape;
use crate::markdown::{Component, Fragment, Kind, SLOT};
use crate::page::Page;
use crate::route;

const NEWEST: usize = 50;
const WEEKDAYS: [&str; 7] = ["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"];
const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

pub const NAMES: [&str; 3] = ["feed.xml", "atom.xml", "feed.json"];

struct Item<'p> {
    title: &'p str,
    link: String,
    date: &'p str,
    html: String,
}

/// Address of the feed of a page. A page in another language than its site has none. `dated` has the routes of all pages with a date.
pub fn address(page: &Page, dated: &[String]) -> Option<String> {
    let is_folder = || {
        let mut inside = dated
            .iter()
            .filter(|route| **route != page.route && route.starts_with(&page.route));
        route::is_index(&page.source) && inside.next().is_some()
    };
    let has_feed = !page.fallback && flag(page, "feed") && (updates(page).next().is_some() || is_folder());
    has_feed.then(|| format!("{}feed.xml", page.route))
}

pub fn page_date(page: &Page) -> Option<&str> {
    date(page.frontmatter.get("date"))
}

pub fn files(pages: &[&Page], options: &ExportOptions, base: &str) -> Vec<File> {
    let Some(site) = options.site.as_deref() else {
        return Vec::new();
    };
    pages
        .iter()
        .flat_map(|page| {
            let Some(path) = page.feed.as_deref() else {
                return Vec::new();
            };
            let at = |path: &str| absolute(Some(site), base, path);
            let mut items: Vec<Item> = updates(page).map(|update| of_update(update, page, site, &at)).collect();
            if items.is_empty() {
                items.extend(pages.iter().filter_map(|inner| of_page(inner, page, site, &at)));
            }
            items.sort_by(|a, b| b.date.cmp(a.date));
            items.truncate(NEWEST);
            let name = if page.route == "/" {
                options.title.clone()
            } else {
                format!("{} | {}", page.title, options.title)
            };
            let about = page.description.as_deref().or(options.description.as_deref());
            let about = about.unwrap_or(&name);
            let link = at(&page.route);
            let file = |other: &str| format!("{}{other}", page.route);
            let atom_path = file("atom.xml");
            let json_path = file("feed.json");
            [
                (path, rss(&name, about, &link, &at(path), &items)),
                (&atom_path, atom(&name, about, &link, &at(&atom_path), &items)),
                (&json_path, json_feed(&name, about, &link, &at(&json_path), &items)),
            ]
            .map(|(path, feed)| (path.trim_start_matches('/').to_string(), feed))
            .into()
        })
        .collect()
}

fn updates(page: &Page) -> impl Iterator<Item = &Component> {
    let is_update = |slot: &&Component| slot.kind != Kind::Code && slot.name.eq_ignore_ascii_case("update");
    let slots = page.body.slots.iter().filter(is_update);
    slots.filter(|slot| date(slot.props.get("date")).is_some())
}

fn of_update<'p>(update: &'p Component, page: &Page, site: &str, at: &impl Fn(&str) -> String) -> Item<'p> {
    let text = |name: &str| update.props.get(name).and_then(Value::as_str);
    let link = format!("{}#{}", at(&page.route), text("id").unwrap_or_default());
    let html = update.children.as_ref().map(plain_html).unwrap_or_default();
    Item {
        title: text("label").unwrap_or("Update"),
        date: date(update.props.get("date")).unwrap_or_default(),
        html: with_full_addresses(&html, site, &at(&page.route)),
        link,
    }
}

fn of_page<'p>(inner: &'p Page, folder: &Page, site: &str, at: &impl Fn(&str) -> String) -> Option<Item<'p>> {
    if inner.route == folder.route || !inner.route.starts_with(&folder.route) || inner.fallback {
        return None;
    }
    if inner.frontmatter.get("unlisted") == Some(&Value::Bool(true)) {
        return None;
    }
    let date = page_date(inner)?;
    let link = at(&inner.route);
    let mut html = with_full_addresses(&plain_html(&inner.body), site, &link);
    if html.trim().is_empty() {
        let text = inner.description.as_deref().or(inner.excerpt.as_deref());
        html = escape(text.unwrap_or_default());
    }
    Some(Item {
        title: &inner.title,
        date,
        html,
        link,
    })
}

/// The text of components without their frame, because feed readers have no styles or scripts.
fn plain_html(fragment: &Fragment) -> String {
    let mut parts = fragment.html.split(SLOT);
    let mut out = parts.next().unwrap_or_default().to_string();
    for (slot, after) in fragment.slots.iter().zip(parts) {
        match (&slot.children, slot.kind) {
            (Some(children), _) => out.push_str(&plain_html(children)),
            (None, Kind::Code) => out.push_str(slot.props.get("html").and_then(Value::as_str).unwrap_or_default()),
            (None, _) => {
                let label = slot.props.get("label").and_then(Value::as_str);
                out.push_str(&escape(label.unwrap_or_default()));
            }
        }
        out.push_str(after);
    }
    out
}

fn with_full_addresses(html: &str, site: &str, page: &str) -> String {
    let site = site.trim_end_matches('/');
    let mut out = String::with_capacity(html.len());
    let mut rest = html;
    while let Some(start) = rest.find("<source ") {
        out.push_str(&rest[..start]);
        rest = rest[start..].split_once('>').map_or("", |(_, after)| after);
    }
    out.push_str(rest);
    out.replace("href=\"/", &format!("href=\"{site}/"))
        .replace("src=\"/", &format!("src=\"{site}/"))
        .replace("href=\"#", &format!("href=\"{page}#"))
}

fn rss(title: &str, about: &str, link: &str, address: &str, items: &[Item]) -> String {
    let mut out = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<rss version=\"2.0\" xmlns:atom=\"http://www.w3.org/2005/Atom\"><channel>\n\
         <title>{}</title><link>{link}</link><description>{}</description>\n\
         <atom:link href=\"{address}\" rel=\"self\" type=\"application/rss+xml\"/>\n",
        escape(title),
        escape(about)
    );
    for item in items {
        let title = escape(item.title);
        let link = escape(&item.link);
        let html = escape(&item.html);
        let date = rfc_822(item.date);
        let _ = writeln!(
            out,
            "<item><title>{title}</title><link>{link}</link><guid>{link}</guid><pubDate>{date}</pubDate><description>{html}</description></item>"
        );
    }
    out.push_str("</channel></rss>\n");
    out
}

fn atom(title: &str, about: &str, link: &str, address: &str, items: &[Item]) -> String {
    let updated = items.first().map_or("1970-01-01", |item| item.date);
    let title = escape(title);
    let mut out = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<feed xmlns=\"http://www.w3.org/2005/Atom\">\n\
         <title>{title}</title><subtitle>{}</subtitle><id>{link}</id><updated>{updated}T00:00:00Z</updated>\n\
         <author><name>{title}</name></author><link href=\"{link}\"/><link href=\"{address}\" rel=\"self\"/>\n",
        escape(about)
    );
    for item in items {
        let title = escape(item.title);
        let link = escape(&item.link);
        let html = escape(&item.html);
        let date = item.date;
        let _ = writeln!(
            out,
            "<entry><title>{title}</title><link href=\"{link}\"/><id>{link}</id><updated>{date}T00:00:00Z</updated><content type=\"html\">{html}</content></entry>"
        );
    }
    out.push_str("</feed>\n");
    out
}

fn json_feed(title: &str, about: &str, link: &str, address: &str, items: &[Item]) -> String {
    let items: Vec<Value> = items
        .iter()
        .map(|item| {
            json!({
                "id": item.link,
                "url": item.link,
                "title": item.title,
                "content_html": item.html,
                "date_published": format!("{}T00:00:00Z", item.date),
            })
        })
        .collect();
    json!({
        "version": "https://jsonfeed.org/version/1.1",
        "title": title,
        "description": about,
        "home_page_url": link,
        "feed_url": address,
        "items": items,
    })
    .to_string()
}

/// The day at the start of a date such as 2026-12-18 or 2026-12-18T10:00:00Z.
fn date(value: Option<&Value>) -> Option<&str> {
    let day = value?.as_str()?.get(..10)?;
    parts(day).map(|_| day)
}

fn parts(day: &str) -> Option<(i64, i64, i64)> {
    let mut numbers = day.split('-').map(|part| part.parse::<i64>().ok());
    let (year, month, day) = (numbers.next()??, numbers.next()??, numbers.next()??);
    let is_date = numbers.next().is_none() && (1..=12).contains(&month) && (1..=31).contains(&day);
    is_date.then_some((year, month, day))
}

fn rfc_822(day: &str) -> String {
    let Some((year, month, day)) = parts(day) else {
        return String::new();
    };
    let shifted = if month <= 2 { year - 1 } else { year };
    let era = shifted.div_euclid(400);
    let of_era = shifted - era * 400;
    let of_year = (153 * (if month > 2 { month - 3 } else { month + 9 }) + 2) / 5 + day - 1;
    let since_1970 = era * 146_097 + of_era * 365 + of_era / 4 - of_era / 100 + of_year - 719_468;
    let weekday = WEEKDAYS[since_1970.rem_euclid(7) as usize];
    let name = MONTHS[(month - 1) as usize];
    format!("{weekday}, {day:02} {name} {year:04} 00:00:00 GMT")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates_get_the_right_weekday() {
        assert_eq!(rfc_822("2026-12-21"), "Mon, 21 Dec 2026 00:00:00 GMT");
        assert_eq!(rfc_822("2000-02-29"), "Tue, 29 Feb 2000 00:00:00 GMT");
        assert_eq!(rfc_822("1970-01-01"), "Thu, 01 Jan 1970 00:00:00 GMT");
        assert_eq!(date(Some(&"2026-13-01".into())), None);
        assert_eq!(date(Some(&"soon".into())), None);
        assert_eq!(date(Some(&"2026-12-18T10:00:00Z".into())), Some("2026-12-18"));
    }
}
