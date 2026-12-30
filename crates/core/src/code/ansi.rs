//! What a program prints with colours: the text without its escape codes, and the colours as spans.

use crate::highlight::Span;

const ESCAPE: char = '\u{1b}';
/// Classes for black, red, green, yellow, blue, magenta, cyan and white. The theme sees to their contrast.
const COLORS: [&str; 8] = ["", "pc-e", "pc-s", "pc-a", "pc-f", "pc-k", "pc-t", ""];
const FAINT: &str = "pc-c";

#[derive(Default, Clone, Copy, PartialEq)]
struct Look {
    color: Option<&'static str>,
    is_faint: bool,
    is_bold: bool,
    is_italic: bool,
}

impl Look {
    fn span(self, end: usize) -> Span {
        let class = self.color.unwrap_or(if self.is_faint { FAINT } else { "" });
        let style = match self {
            _ if self.is_bold => Some("pc-b"),
            _ if self.is_italic => Some("pc-i"),
            _ => None,
        };
        Span { end, class, style }
    }

    /// Follows the numbers of one `ESC[…m`.
    fn follow(&mut self, codes: &str) {
        let mut codes = codes
            .split([';', ':'])
            .map(|code| code.parse::<u8>().unwrap_or_default());
        while let Some(code) = codes.next() {
            match code {
                0 => *self = Look::default(),
                1 => self.is_bold = true,
                2 => self.is_faint = true,
                3 => self.is_italic = true,
                22 => (self.is_bold, self.is_faint) = (false, false),
                23 => self.is_italic = false,
                30..=37 => self.color = Some(COLORS[usize::from(code - 30)]),
                90 => self.color = Some(FAINT),
                91..=97 => self.color = Some(COLORS[usize::from(code - 90)]),
                39 => self.color = None,
                38 => self.color = any_color(&mut codes),
                48 | 58 => _ = any_color(&mut codes),
                _ => {}
            }
        }
    }
}

/// The class for a colour out of 256, or for one written as red, green and blue.
fn any_color(codes: &mut impl Iterator<Item = u8>) -> Option<&'static str> {
    let kind = codes.next()?;
    let mut next = || codes.next().unwrap_or_default();
    if kind == 2 {
        return Some(nearest(next(), next(), next()));
    }
    let number = next();
    Some(match number {
        8 => FAINT,
        0..=15 => COLORS[usize::from(number % 8)],
        16..=231 => {
            let level = |part: u8| [0, 95, 135, 175, 215, 255][usize::from(part % 6)];
            let number = number - 16;
            nearest(level(number / 36), level(number / 6), level(number))
        }
        _ => FAINT,
    })
}

/// The class whose hue is closest. Greys are faint, unless they are nearly black or white.
fn nearest(red: u8, green: u8, blue: u8) -> &'static str {
    let (most, least) = (red.max(green).max(blue), red.min(green).min(blue));
    if most - least < 40 {
        return if (60..200).contains(&most) { FAINT } else { "" };
    }
    let middle = u16::from(least) + u16::from(most - least) / 2;
    let is_high = |part: u8| usize::from(u16::from(part) > middle);
    COLORS[is_high(red) + 2 * is_high(green) + 4 * is_high(blue)]
}

/// The text without escape codes, and the spans of every line.
pub fn read(code: &str) -> (String, Vec<Vec<Span>>) {
    let mut text = String::with_capacity(code.len());
    let mut lines = vec![Vec::new()];
    let mut look = Look::default();
    let mut start = 0;
    let mut rest = code;
    let close = |spans: &mut Vec<Span>, look: Look, end: usize| {
        if spans.last().map_or(0, |span| span.end) < end {
            spans.push(look.span(end));
        }
    };
    while let Some(at) = rest.find([ESCAPE, '\n']) {
        text.push_str(&rest[..at]);
        let spans = lines.last_mut().expect("there is always a line");
        close(spans, look, text.len() - start);
        if rest[at..].starts_with('\n') {
            text.push('\n');
            start = text.len();
            lines.push(Vec::new());
            rest = &rest[at + 1..];
            continue;
        }
        let (codes, after) = sequence(&rest[at + 1..]);
        if let Some(codes) = codes {
            look.follow(codes);
        }
        rest = after;
    }
    text.push_str(rest);
    let spans = lines.last_mut().expect("there is always a line");
    close(spans, look, text.len() - start);
    (text, lines)
}

/// The numbers of a colour code behind an escape, and what comes after the code. Other codes have no numbers.
fn sequence(after: &str) -> (Option<&str>, &str) {
    if let Some(body) = after.strip_prefix('[') {
        let Some(end) = body.find(|c: char| ('@'..='~').contains(&c)) else {
            return (None, "");
        };
        let codes = body[end..].starts_with('m').then_some(&body[..end]);
        return (codes, &body[end + 1..]);
    }
    if let Some(body) = after.strip_prefix(']') {
        let end = body.find(['\u{7}', ESCAPE, '\n']).unwrap_or(body.len());
        let rest = &body[end..];
        let rest = rest.strip_prefix("\u{1b}\\").or_else(|| rest.strip_prefix('\u{7}'));
        return (None, rest.unwrap_or(&body[end..]));
    }
    let mut chars = after.chars();
    match chars.next() {
        Some('\n') | None => (None, after),
        Some(_) => (None, chars.as_str()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn looks(code: &str) -> Vec<(usize, &'static str, Option<&'static str>)> {
        let (_, lines) = read(code);
        lines
            .into_iter()
            .flatten()
            .map(|span| (span.end, span.class, span.style))
            .collect()
    }

    #[test]
    fn takes_the_codes_out() {
        let link =
            "\u{1b}]8;;https://a.b\u{1b}\\page\u{1b}]8;;\u{7} \u{1b}[2K\u{1b}[1mé\u{1b}[22m\n\u{1b}[31mb\nc\u{1b}[0m";
        assert_eq!(read(link).0, "page é\nb\nc");
        for broken in [
            "\u{1b}",
            "\u{1b}[",
            "\u{1b}[31",
            "\u{1b}]8;;",
            "\u{1b}\n",
            "\u{1b}[31mé\u{1b}é",
        ] {
            read(broken);
        }
    }

    #[test]
    fn colours_go_on_until_they_end() {
        assert_eq!(
            looks("a\u{1b}[31mb\nc\u{1b}[39md"),
            [(1, "", None), (2, "pc-e", None), (1, "pc-e", None), (2, "", None)]
        );
        assert_eq!(looks("\u{1b}[1;32mok\u{1b}[m"), [(2, "pc-s", Some("pc-b"))]);
        assert_eq!(looks("\u{1b}[2mok"), [(2, "pc-c", None)]);
    }

    #[test]
    fn finds_the_closest_of_many_colours() {
        assert_eq!(looks("\u{1b}[38;2;79;125;245ma"), [(1, "pc-f", None)]);
        assert_eq!(looks("\u{1b}[38;5;196ma"), [(1, "pc-e", None)]);
        assert_eq!(looks("\u{1b}[38;5;244ma"), [(1, "pc-c", None)]);
        assert_eq!(looks("\u{1b}[48;5;1;33ma"), [(1, "pc-a", None)]);
    }
}
