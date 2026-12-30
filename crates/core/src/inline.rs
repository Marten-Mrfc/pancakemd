use std::collections::HashMap;

use crate::directive::{Directive, parse_directive};

pub type Variables = HashMap<String, String>;

const WPM: usize = 220;

/// An inline directive with a label, such as `:kbd[Ctrl+K]`, whose colon is at `i`.
pub fn directive_at(text: &str, i: usize) -> Option<(Directive, usize)> {
    let bytes = text.as_bytes();
    let name_len = bytes[i + 1..]
        .iter()
        .take_while(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
        .count();
    if name_len == 0 || !bytes[i + 1].is_ascii_alphabetic() || bytes.get(i + 1 + name_len) != Some(&b'[') {
        return None;
    }
    let previous = text[..i].chars().next_back();
    if matches!(previous, Some(':' | '\\')) {
        return None;
    }
    let is_var = &text[i + 1..=i + name_len] == "var";
    if !is_var && previous.is_some_and(char::is_alphanumeric) {
        return None;
    }
    let (mut directive, used) = parse_directive(&text[i + 1..])?;
    let label = directive.label.take()?;
    if label.contains("\n\n") {
        return None;
    }
    directive.label = Some(join_lines(&label));
    let end = i + 1 + used;
    directive.written = Some(text[i..end].to_string());
    Some((directive, end))
}

fn join_lines(label: &str) -> String {
    if !label.contains('\n') {
        return label.to_string();
    }
    let lines: Vec<&str> = label
        .lines()
        .map(|l| l.trim_start_matches([' ', '\t', '>']).trim_end())
        .collect();
    lines.join(" ")
}

/// Position of the `==` that closes a highlight opened at `i`.
pub fn mark_end(text: &str, i: usize) -> Option<usize> {
    let rest = text.get(i..)?;
    if !rest.starts_with("==") || rest.starts_with("===") || text[..i].ends_with('=') {
        return None;
    }
    let start = i + 2;
    if text[start..].chars().next()?.is_whitespace() {
        return None;
    }
    let close = text[start..].find("==")? + start;
    let before = text[..close].chars().next_back()?;
    if before.is_whitespace() || close == start || text[start..close].contains("\n\n") {
        return None;
    }
    Some(close)
}

/// End of a bare web address that starts at `i`, following GitHub's rules for trailing punctuation.
pub fn url_end(text: &str, i: usize) -> Option<usize> {
    let rest = &text[i..];
    let host_start = ["https://", "http://", "www."]
        .iter()
        .find(|p| rest.get(..p.len()).is_some_and(|s| s.eq_ignore_ascii_case(p)))?
        .len();
    if text[..i]
        .chars()
        .next_back()
        .is_some_and(|c| c.is_alphanumeric() || matches!(c, '/' | '_'))
    {
        return None;
    }
    if !rest[host_start..].starts_with(|c: char| c.is_alphanumeric()) {
        return None;
    }
    let mut end = rest
        .find(|c: char| c.is_whitespace() || matches!(c, '<' | '`' | '"' | '|'))
        .unwrap_or(rest.len());
    loop {
        let url = &rest[..end];
        let last = url.chars().next_back()?;
        let unbalanced = last == ')' && url.matches(')').count() > url.matches('(').count();
        if !unbalanced
            && !matches!(
                last,
                '?' | '!' | '.' | ',' | ':' | ';' | '*' | '_' | '~' | '\'' | ']' | '}'
            )
        {
            break;
        }
        end -= last.len_utf8();
    }
    let has_dot = rest[host_start..end].contains('.') || rest[host_start..end].starts_with("localhost");
    (end > host_start && has_dot).then_some(i + end)
}

/// A bare email address around the `@` at `at`, as GitHub links it. It must not start before `from`. Unlike GitHub,
/// the last part has to be letters, so that `package@1.2.0` stays text, and `git@host:repo` is left alone.
pub fn email_at(text: &str, at: usize, from: usize) -> Option<(usize, usize)> {
    let is_local = |byte: &u8| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'+' | b'-');
    let is_domain = |byte: &u8| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-');
    let bytes = text.as_bytes();
    let start = at - bytes[from..at].iter().rev().take_while(|byte| is_local(byte)).count();
    let mut end = at + 1 + bytes[at + 1..].iter().take_while(|byte| is_domain(byte)).count();
    while bytes[..end].ends_with(b".") {
        end -= 1;
    }
    let before = text[..start].chars().next_back();
    if start == at || before.is_some_and(|c| c.is_alphanumeric() || matches!(c, '/' | ':' | '@' | '\\')) {
        return None;
    }
    let (rest, last) = text.get(at + 1..end)?.rsplit_once('.')?;
    let is_name = !rest.is_empty() && !last.is_empty() && last.bytes().all(|byte| byte.is_ascii_alphabetic());
    let goes_on = matches!(bytes.get(end), Some(b'/' | b'@'))
        || bytes.get(end) == Some(&b':') && bytes.get(end + 1).is_some_and(|b| !b.is_ascii_whitespace());
    (is_name && !goes_on).then_some((start, end))
}

pub fn count_words(text: &str) -> usize {
    if text.is_ascii() {
        return text
            .split_ascii_whitespace()
            .filter(|w| w.bytes().any(|b| b.is_ascii_alphanumeric()))
            .count();
    }
    let ideographs = text.chars().filter(|c| is_ideograph(*c)).count();
    let words = text
        .split(|c: char| c.is_whitespace() || is_ideograph(c))
        .filter(|w| w.chars().any(char::is_alphanumeric))
        .count();
    ideographs / 2 + words
}

fn is_ideograph(c: char) -> bool {
    matches!(c, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}' | '\u{ac00}'..='\u{d7af}')
}

pub fn reading_minutes(words: usize) -> usize {
    words.div_ceil(WPM).max(1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn urls_stop_where_a_reader_expects() {
        let url = |text: &'static str| url_end(text, 0).map(|end| &text[..end]);
        assert_eq!(url("https://a.dev/x_y?z=1. Next"), Some("https://a.dev/x_y?z=1"));
        assert_eq!(url("https://a.dev/w_(b))"), Some("https://a.dev/w_(b)"));
        assert_eq!(url("www.a.dev, and"), Some("www.a.dev"));
        assert_eq!(url("http://localhost:4321/"), Some("http://localhost:4321/"));
        assert_eq!(url("https://"), None);
        assert_eq!(url("www.nothing"), None);
    }

    #[test]
    fn email_addresses_are_found_around_their_at_sign() {
        let email = |text: &'static str| email_at(text, text.find('@').unwrap(), 0).map(|(a, b)| &text[a..b]);
        assert_eq!(email("Mail a.b+c@mail.example.org."), Some("a.b+c@mail.example.org"));
        assert_eq!(email("ask team@example.com: now"), Some("team@example.com"));
        assert_eq!(email("pancakemd@0.1.0"), None);
        assert_eq!(email("git@github.com:owner/repo.git"), None);
        assert_eq!(email("https://user@example.com"), None);
        assert_eq!(email("a@b"), None);
        assert_eq!(email("@scope/name.js"), None);
    }

    #[test]
    fn directives_need_a_boundary() {
        assert!(directive_at("a :kbd[x]", 2).is_some());
        assert!(directive_at("std::vec[0]", 4).is_none());
        assert!(directive_at("key:value[0]", 3).is_none());
        assert!(directive_at("v:var[latest]", 1).is_some());
        assert_eq!(
            directive_at(":x[a `]` b]", 0).unwrap().0.label.as_deref(),
            Some("a `]` b")
        );
    }

    #[test]
    fn counts_words() {
        assert_eq!(count_words("two words - ."), 2);
        assert_eq!(count_words("één woord"), 2);
        assert_eq!(count_words("漢字漢字"), 2);
    }
}
