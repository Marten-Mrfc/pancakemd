//! Keeps HTML of the page inside the page. A `</div>` too many would close the element around the text, and an open
//! `<details>` or `<b>` would take in everything below it.

use std::borrow::Cow;

use super::Fragment;
use crate::jsx;

/// Elements that end by themselves.
const LOOSE: [&str; 15] = [
    "p", "li", "td", "th", "tr", "tbody", "thead", "tfoot", "dt", "dd", "option", "optgroup", "colgroup", "rp", "rt",
];
/// Elements that end an open paragraph before them.
const BLOCKS: [&str; 30] = [
    "address",
    "article",
    "aside",
    "blockquote",
    "center",
    "details",
    "dialog",
    "div",
    "dl",
    "fieldset",
    "figcaption",
    "figure",
    "footer",
    "form",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "header",
    "hr",
    "main",
    "nav",
    "ol",
    "p",
    "pre",
    "section",
    "table",
    "ul",
];
const TABLE: [&str; 8] = ["table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption"];
/// Elements whose text is not HTML. One that never ends would hide the rest of the page, so `<script name>` in a sentence
/// is text then.
const RAW: [&str; 4] = ["script", "style", "textarea", "title"];

pub(super) fn balance(fragment: &mut Fragment) {
    if let Cow::Owned(html) = balanced(&fragment.html) {
        fragment.html = html;
    }
    for slot in &mut fragment.slots {
        slot.children.iter_mut().for_each(balance);
    }
}

fn balanced(html: &str) -> Cow<'_, str> {
    let mut open: Vec<&str> = Vec::new();
    let mut out = String::new();
    let mut done = 0;
    let mut at = 0;
    while let Some(start) = html[at..].find('<').map(|i| at + i) {
        let rest = &html[start..];
        if rest.starts_with("<!--") {
            at = rest.find("-->").map_or(html.len(), |end| start + end + 3);
            continue;
        }
        let name = jsx::html_name(rest);
        let Some((end, _)) = Some(name)
            .filter(|name| !name.is_empty())
            .and_then(|_| jsx::tag_end(html, start, 0))
        else {
            at = start + 1;
            continue;
        };
        at = end;
        if rest.starts_with("</") {
            let index = opened(&open, name);
            if index.is_none() && name == "p" {
                continue;
            }
            let inside = open.split_off(index.map_or(open.len(), |index| index + 1));
            open.truncate(index.unwrap_or(open.len()));
            if index.is_none() || inside.iter().any(|name| !LOOSE.contains(name)) {
                out.push_str(&html[done..start]);
                close(&inside, &mut out);
                done = if index.is_none() { end } else { start };
            }
            continue;
        }
        if open.last() == Some(&"p") && BLOCKS.contains(&name) {
            open.pop();
        }
        let is_drawing = || open.iter().any(|name| matches!(*name, "svg" | "math"));
        if jsx::is_void(name) || html[..end].ends_with("/>") && is_drawing() {
            continue;
        }
        if RAW.contains(&name) {
            let close = format!("</{name}");
            let Some(length) = html[end..].find(&close) else {
                if start == 0 || html[..start].ends_with('\n') {
                    open.push(name);
                    break;
                }
                out.push_str(&html[done..start]);
                out.push_str("&lt;");
                done = start + 1;
                at = done;
                continue;
            };
            at = html[end + length..]
                .find('>')
                .map_or(html.len(), |i| end + length + i + 1);
            continue;
        }
        open.push(name);
    }
    if done == 0 && open.iter().all(|name| LOOSE.contains(name)) {
        return Cow::Borrowed(html);
    }
    out.push_str(&html[done..]);
    close(&open, &mut out);
    Cow::Owned(out)
}

/// Where the element that a closing tag belongs to was opened. Cells, list items and quotes keep what is in them.
fn opened(open: &[&str], name: &str) -> Option<usize> {
    let index = open.iter().rposition(|other| *other == name)?;
    let is_wall = |other: &&str| match *other {
        "table" => true,
        "td" | "th" | "caption" => !TABLE.contains(&name),
        "li" => !matches!(name, "ul" | "ol" | "menu"),
        "blockquote" => true,
        _ => false,
    };
    (!open[index + 1..].iter().any(is_wall)).then_some(index)
}

fn close(open: &[&str], out: &mut String) {
    for name in open.iter().rev().filter(|name| !LOOSE.contains(name)) {
        out.push_str("</");
        out.push_str(name);
        out.push('>');
    }
}

#[cfg(test)]
mod tests {
    use super::balanced;

    #[test]
    fn closes_what_is_open_and_drops_what_was_not() {
        for good in [
            "<div><p>a</p></div>",
            "<ul><li>a<li>b</ul><p>c",
            "<table><tr><td>a<td>b</table>",
            "<svg><g><path d=\"M0 0\"/></g></svg><br><img src=\"a>b\">",
            "<!-- <div> --><script>\"<b>\"</script>",
            "a < b </ c",
        ] {
            assert_eq!(balanced(good), good);
        }
        assert_eq!(balanced("a</section></div>"), "a");
        assert_eq!(balanced("<div><b>a</div>"), "<div><b>a</b></div>");
        assert_eq!(balanced("<p><b>a</p><p>c</b></p>"), "<p><b>a</b></p><p>c</p>");
        assert_eq!(balanced("<p>a<div></p>b</div>"), "<p>a<div></p>b</div>");
        assert_eq!(
            balanced("<div><table><td>a</div></td></table></div>"),
            "<div><table><td>a</td></table></div>"
        );
        assert_eq!(
            balanced("<div><ol><li>a</div></li></ol>"),
            "<div><ol><li>a</li></ol></div>"
        );
        assert_eq!(balanced("<details><b>a"), "<details><b>a</b></details>");
        assert_eq!(balanced("<style>a"), "<style>a</style>");
        assert_eq!(
            balanced("<p>by <script name>, <b>x</p>"),
            "<p>by &lt;script name>, <b>x</b></p>"
        );
    }
}
