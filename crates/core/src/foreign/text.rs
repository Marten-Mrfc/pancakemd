//! Links between double brackets, emoji codes and other things inside a line.

use super::names::{self, Found};
use super::{Writer, mkdocs, shortcodes};
use crate::images::is_raster;
use crate::plain::code_spans;
use crate::route;
use crate::slug::slugify;

const MAX_EMOJI: usize = 40;

/// The emoji whose code starts at the colon at `at`, and where the code ends.
fn emoji_at(text: &str, at: usize) -> Option<(&'static str, usize)> {
    let before = text[..at].chars().next_back();
    if before.is_some_and(|c| c.is_alphanumeric() || matches!(c, ':' | '\\' | '/' | '=')) {
        return None;
    }
    let bytes = &text.as_bytes()[at + 1..];
    let is_part = |b: &&u8| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'_' | b'+' | b'-');
    let len = bytes.iter().take(MAX_EMOJI).take_while(is_part).count();
    if len == 0 || bytes.get(len) != Some(&b':') || bytes.get(len + 1) == Some(&b':') {
        return None;
    }
    let emoji = emojis::get_by_shortcode(&text[at + 1..=at + len])?;
    Some((emoji.as_str(), at + len + 2))
}

/// Whether a text ends with `:name[label]`, whose attributes are PancakeMD's own.
fn is_directive(before: &str) -> bool {
    let mut depth = 0;
    let start = before.char_indices().rev().find_map(|(at, c)| {
        match c {
            ']' => depth += 1,
            '[' => depth -= 1,
            _ => {}
        }
        (depth == 0).then_some(at)
    });
    let name = start.map_or("", |start| &before[..start]);
    let word = name.trim_end_matches(|c: char| c.is_ascii_lowercase() || c == '-');
    before.ends_with(']') && word.len() < name.len() && word.ends_with(':')
}

pub fn has_emoji(text: &str) -> bool {
    text.match_indices(':').any(|(at, _)| emoji_at(text, at).is_some())
}

impl Writer<'_> {
    pub(super) fn line(&self, line: &str, out: &mut String) {
        if !line.contains(['[', ':', '%', '^', '{', '+', '<']) {
            out.push_str(line);
            return;
        }
        let small = mkdocs::small_tags(line).filter(|_| self.has_attributes);
        let line = self.without_block_id(small.as_deref().unwrap_or(line), out);
        for (part, is_code) in code_spans(line) {
            if is_code {
                let shown = shortcodes::shown_tags(part).filter(|_| self.has_attributes);
                out.push_str(shown.as_deref().unwrap_or(part));
            } else {
                self.text(part, part.len() == line.len(), out);
            }
        }
    }

    /// A code host makes the address of a heading from the name of an emoji, not from the emoji.
    pub(super) fn heading(&self, line: &str, out: &mut String) {
        let start = out.len();
        if let Some((text, id)) = line.trim_end().rsplit_once(" :id=")
            && !id.contains(' ')
        {
            self.line(text, out);
            out.push_str(&format!(" {{#{id}}}\n"));
            return;
        }
        if self.has_attributes
            && let Some((text, braces)) = line.trim_end().rsplit_once("{:")
            && let Some((attributes, _)) = mkdocs::attributes(&format!("{{:{braces}"))
        {
            self.line(text.trim_end(), out);
            let id = attributes.split_whitespace().find_map(|word| word.strip_prefix('#'));
            out.push_str(&id.map_or("\n".to_string(), |id| format!(" {{#{id}}}\n")));
            return;
        }
        self.line(line, out);
        let text = line.trim_start_matches('#').trim();
        if !has_emoji(line) || text.contains(['[', '<', '{']) {
            return;
        }
        let end = start + out[start..].trim_end().len();
        out.insert_str(end, &format!(" {{#{}}}", slugify(text)));
    }

    fn text(&self, text: &str, is_whole_line: bool, out: &mut String) {
        let mut done = 0;
        let mut at = 0;
        while let Some(found) = text[at..].find(['[', ':', '%', '{', '+']).map(|i| at + i) {
            let rest = &text[found..];
            let replaced = match rest.as_bytes()[0] {
                b':' => emoji_at(text, found)
                    .map(|(emoji, end)| (emoji.to_string(), end))
                    .or_else(|| mkdocs::icon_at(text, found).filter(|_| self.has_attributes))
                    .map(|(shown, end)| (found, shown, end)),
                b'{' if self.has_attributes && rest[1..].starts_with(['{', '%']) => {
                    shortcodes::inline_at(rest).map(|(shown, len)| (found, shown, found + len))
                }
                b'{' if self.has_attributes => {
                    let before = text[..found].chars().next_back();
                    let is_image = || self.is_after_image(&text[..found]);
                    let is_behind = match before {
                        Some('_') => rest[1..].trim_start().starts_with([':', '.', '#']) || rest.contains("=\""),
                        Some(c) => matches!(c, ')' | '*' | ']'),
                        None => out.ends_with('`'),
                    };
                    match mkdocs::attributes(rest).filter(|_| is_behind && !is_image() && !is_directive(&text[..found]))
                    {
                        Some((attributes, len)) => {
                            out.push_str(&text[done..found]);
                            mkdocs::attach(attributes, out);
                            done = found + len;
                            at = done;
                            continue;
                        }
                        None => None,
                    }
                }
                b'+' if self.has_attributes => mkdocs::keys_at(text, found).map(|(keys, end)| (found, keys, end)),
                b'[' if rest.starts_with("[[") => self.wiki_link(text, found, is_whole_line),
                b'%' if rest.starts_with("%%") => rest[2..]
                    .find("%%")
                    .filter(|_| self.is_vault())
                    .map(|len| (found, String::new(), found + len + 4)),
                _ => None,
            };
            let Some((start, new, end)) = replaced else {
                at = found + 1;
                while text.as_bytes().get(at) == Some(&b'[') {
                    at += 1;
                }
                continue;
            };
            out.push_str(&text[done..start]);
            out.push_str(&new);
            done = end;
            at = end;
        }
        out.push_str(&text[done..]);
    }

    /// Whether a picture ends here. Its width between braces is for the picture.
    fn is_after_image(&self, before: &str) -> bool {
        before.ends_with(')')
            && before
                .rfind("](")
                .and_then(|middle| before[..middle].rfind('['))
                .is_some_and(|start| before[..start].ends_with('!'))
    }

    /// `[[Page]]`, `[[Page#Heading|text]]` and, with an exclamation mark, a picture or a whole page.
    fn wiki_link(&self, text: &str, at: usize, is_whole_line: bool) -> Option<(usize, String, usize)> {
        let inner = &text[at + 2..];
        let len = inner.find("]]")?;
        let end = at + len + 4;
        let inner = &inner[..len];
        if inner.trim().is_empty() || inner.contains(['[', ']', '\n']) || text[end..].starts_with(['(', '[']) {
            return None;
        }
        let is_embed = text[..at].ends_with('!') && !text[..at].ends_with("\\!");
        if text[..at].ends_with('\\') {
            return None;
        }
        let start = if is_embed { at - 1 } else { at };
        let inner = inner.replace("\\|", "|");
        let (target, label) = match inner.split_once('|') {
            Some((target, label)) => (target.trim(), Some(label.trim())),
            None => (inner.trim(), None),
        };
        let (name, part) = target.split_once('#').unwrap_or((target, ""));
        let names = self.content.names();
        let found = if name.is_empty() {
            Some(Found::Here)
        } else {
            names.find(name.trim(), self.source)
        };
        // A wiki on GitHub has the text before the page.
        let (found, part, label) = match (found, label) {
            (None, Some(page)) => {
                let (name, part) = page.split_once('#').unwrap_or((page, ""));
                (names.find(name, self.source)?, part, Some(target))
            }
            // Logseq has such links as tags too, for which there is no page.
            (None, None) if self.content.is_logseq() => {
                return Some((start, page_name(name).to_string(), end));
            }
            (found, label) => (found.or_else(|| self.missing(name))?, part, label),
        };
        names.used_by(self.source);
        let part = part.rsplit('#').next().unwrap_or_default().trim();
        let anchor = match part {
            "" => String::new(),
            block if block.starts_with('^') => format!("#{block}"),
            heading => format!("#{}", slugify(heading)),
        };
        let file = match &found {
            Found::File(file) | Found::Missing(file) => file.as_str(),
            Found::Here => "",
        };
        let address = if file.is_empty() {
            anchor.clone()
        } else {
            format!("{}{anchor}", names::relative(self.source, file))
        };
        let is_alone = is_whole_line && text[..start].trim().is_empty() && text[end..].trim().is_empty();
        let new = match is_embed && !(route::is_markdown(file) && file == self.source) {
            true => embed(file, &address, label, part, is_alone),
            false => None,
        };
        let new = new.unwrap_or_else(|| {
            let page = page_name(name);
            let shown = match label.filter(|label| !label.is_empty()) {
                Some(label) => label.to_string(),
                None if page.is_empty() => part.trim_start_matches('^').to_string(),
                None if part.is_empty() || part.starts_with('^') => page.to_string(),
                None => format!("{page} > {part}"),
            };
            format!(
                "[{}]({address})",
                shown.replace('[', "\\[").replace(']', "\\]").replace('|', "\\|")
            )
        });
        Some((start, new, end))
    }

    /// In a vault a link to a note that is not there is still a link, so it is reported. Elsewhere it may be anything.
    fn missing(&self, name: &str) -> Option<Found> {
        self.is_vault()
            .then(|| Found::Missing(format!("{}.md", route::stem(name.trim()))))
    }

    /// `^name` at the end of a paragraph is where links to that paragraph go.
    fn without_block_id<'l>(&self, line: &'l str, out: &mut String) -> &'l str {
        let Some((text, id)) = names::block_id(line).filter(|_| self.is_vault()) else {
            return line;
        };
        let mark = format!("<span id=\"^{id}\"></span>");
        let start = text.len() - text.trim_start_matches([' ', '>', '-', '*', '+']).len();
        out.push_str(&text[..start]);
        out.push_str(&mark);
        &text[start..]
    }
}

fn page_name(name: &str) -> &str {
    route::stem(name.rsplit('/').next().unwrap_or(name).trim())
}

fn embed(file: &str, address: &str, label: Option<&str>, part: &str, is_alone: bool) -> Option<String> {
    let lower = file.to_ascii_lowercase();
    let ends = |all: &[&str]| all.iter().any(|end| lower.ends_with(end));
    if is_raster(file) || ends(&[".svg", ".gif", ".avif"]) {
        let (alt, size) = match label.and_then(|label| Some((label, label.rsplit('|').next()?))) {
            Some((label, last)) if last.starts_with(|c: char| c.is_ascii_digit()) => {
                (label.strip_suffix(last).unwrap_or("").trim_end_matches('|'), Some(last))
            }
            Some((label, _)) => (label, None),
            None => ("", None),
        };
        let width = size.map(|size| format!("{{width={}}}", size.split('x').next().unwrap_or(size)));
        let address = address.split('#').next().unwrap_or(address);
        return Some(format!("![{alt}]({address}){}", width.unwrap_or_default()));
    }
    if ends(&[".mp4", ".webm", ".mov", ".ogv"]) {
        return Some(format!("<video controls src=\"{address}\"></video>"));
    }
    if ends(&[".mp3", ".wav", ".m4a", ".ogg", ".flac", ".3gp"]) {
        return Some(format!("<audio controls src=\"{address}\"></audio>"));
    }
    if !route::is_markdown(file) || !is_alone {
        return None;
    }
    let section = match part {
        "" => String::new(),
        part => format!(" section=\"{}\"", part.replace('"', "&quot;")),
    };
    let address = crate::links::decode(address.split('#').next().unwrap_or(address));
    Some(format!("::include{{file=\"{address}\"{section}}}"))
}
