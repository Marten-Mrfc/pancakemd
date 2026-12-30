use std::collections::HashMap;
use std::sync::{Arc, LazyLock, PoisonError, RwLock};

use pancakemd_highlight::Piece;
use pancakemd_highlight::style::{BOLD, ITALIC};

/// CSS classes for the colours in `code/theme.json`, where colour 1 is plain text.
const ROLES: [&str; 11] = [
    "", "pc-c", "pc-p", "pc-k", "pc-s", "pc-n", "pc-f", "pc-t", "pc-y", "pc-a", "pc-e",
];

/// The name for text without colours.
pub const PLAIN: &str = "plain";

/// Words that make a grammar read a text as SQL.
const SQL: [&str; 9] = [
    "select", "insert", "update", "delete", "create", "replace", "alter", "and", "with",
];

/// A piece of a line in one style, up to a place in that line.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Span {
    pub end: usize,
    pub class: &'static str,
    pub style: Option<&'static str>,
}

impl Span {
    pub fn plain(end: usize) -> Self {
        Span {
            end,
            class: "",
            style: None,
        }
    }
}

/// Reads the list of grammars in the background.
pub fn warm_up() {
    knows(PLAIN);
}

pub fn knows(lang: &str) -> bool {
    pancakemd_highlight::language(lang).is_some() || lang == PLAIN
}

/// A language whose name looks like this one, for a hint about a typing mistake.
pub fn closest(lang: &str) -> Option<&'static str> {
    crate::code::meta::suggest(lang, pancakemd_highlight::languages())
}

/// Splits every line of code into coloured spans. None for a language that is not known.
pub fn spans(code: &str, lang: &str) -> Option<Vec<Vec<Span>>> {
    let language = pancakemd_highlight::language(lang)?;
    let lines = pancakemd_highlight::read(code, language);
    Some(
        code.split('\n')
            .zip(lines)
            .map(|(text, pieces)| joined(text, &pieces))
            .collect(),
    )
}

/// Lets spaces have the style of what comes after them, which saves a `<span>` in code such as `export async`.
fn joined(text: &str, pieces: &[Piece]) -> Vec<Span> {
    let mut spans: Vec<Span> = Vec::with_capacity(pieces.len());
    let mut start = 0;
    let mut places = pieces.iter().peekable();
    while let Some(piece) = places.next() {
        let end = piece.end as usize;
        let is_space = text[start..end].bytes().all(|byte| byte.is_ascii_whitespace());
        start = end;
        if is_space && places.peek().is_some() {
            continue;
        }
        let span = Span {
            end,
            class: ROLES[usize::from(piece.role)],
            style: font_class(piece.font),
        };
        match spans.last_mut() {
            Some(last) if last.class == span.class && last.style == span.style => last.end = span.end,
            _ => spans.push(span),
        }
    }
    spans
}

/// The spans of a sample by its language and its outline.
type Samples = RwLock<HashMap<String, Arc<Vec<Vec<Span>>>>>;

/// Enough for the samples of a very large API. Later ones are split each time.
const REMEMBERED: usize = 5000;

/// The same as `spans`, for samples that differ only in the texts between quotes: addresses, names and values. Each
/// kind of sample is split once.
pub fn sample_spans(code: &str, lang: &str) -> Option<Vec<Vec<Span>>> {
    static KNOWN: LazyLock<Samples> = LazyLock::new(RwLock::default);
    let (outline, texts) = without_texts(code);
    if texts.is_empty() {
        return spans(code, lang);
    }
    let key = format!("{lang}\n{outline}");
    let known = KNOWN.read().unwrap_or_else(PoisonError::into_inner).get(&key).cloned();
    let split = match known {
        Some(split) => split,
        None => {
            let split = Arc::new(spans(&outline, lang)?);
            let mut known = KNOWN.write().unwrap_or_else(PoisonError::into_inner);
            if known.len() < REMEMBERED {
                known.insert(key, split.clone());
            }
            split
        }
    };
    Some(moved(&outline, &texts, &split))
}

/// The code with an `x` for every simple text between quotes, and those texts with their places in the result.
fn without_texts(code: &str) -> (String, Vec<(usize, &str)>) {
    let mut outline = String::with_capacity(code.len());
    let mut texts = Vec::new();
    let mut rest = code;
    while let Some(start) = rest.find(['"', '\'']) {
        let quote = &rest[start..=start];
        let is_prefixed = rest[..start].ends_with(|c: char| c.is_alphanumeric() || c == '\\');
        let (before, after) = rest.split_at(start + 1);
        outline.push_str(before);
        rest = after;
        let Some(text) = after
            .find(quote)
            .map(|end| &after[..end])
            .filter(|text| is_simple(text))
        else {
            continue;
        };
        if is_prefixed {
            continue;
        }
        texts.push((outline.len(), text));
        outline.push('x');
        outline.push_str(quote);
        rest = &after[text.len() + 1..];
    }
    outline.push_str(rest);
    (outline, texts)
}

/// Whether a text always is one token. Grammars look for SQL and for special characters in a text.
fn is_simple(text: &str) -> bool {
    let is_edge = |c: char| c.is_ascii_alphanumeric();
    let is_inside = |c: char| is_edge(c) || "-_./: ".contains(c);
    let first = text.split(' ').next().unwrap_or_default();
    text.starts_with(is_edge)
        && text.ends_with(|c| is_edge(c) || c == '/')
        && text.chars().all(is_inside)
        && text != "use strict"
        && !SQL.iter().any(|word| first.eq_ignore_ascii_case(word))
}

/// Moves the spans to where they are once the texts are back in the code.
fn moved(outline: &str, texts: &[(usize, &str)], split: &[Vec<Span>]) -> Vec<Vec<Span>> {
    let mut texts = texts.iter().peekable();
    let mut at = 0;
    let lines = outline.split('\n').zip(split).map(|(line, spans)| {
        let mut added = 0;
        let spans = spans.iter().map(|span| {
            while let Some((_, text)) = texts.next_if(|(place, _)| *place < at + span.end) {
                added += text.len() - 1;
            }
            Span {
                end: span.end + added,
                ..*span
            }
        });
        let spans = spans.collect();
        at += line.len() + 1;
        spans
    });
    lines.collect()
}

fn font_class(font: u8) -> Option<&'static str> {
    if font & BOLD != 0 {
        return Some("pc-b");
    }
    (font & ITALIC != 0).then_some("pc-i")
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Code with the colours that VS Code gives it: the length and the role of every piece, a text for each line.
    fn blocks() -> Vec<(String, String, Vec<String>)> {
        let file = include_str!("../../highlight/tests/blocks.jsonl");
        let blocks = file.lines().map(|line| {
            let block: serde_json::Value = serde_json::from_str(line).unwrap();
            let text = |key: &str| block[key].as_str().unwrap().to_string();
            let colors = serde_json::from_value(block["colors"].clone()).unwrap();
            (text("lang"), text("code"), colors)
        });
        blocks.collect()
    }

    fn shown(code: &str, lang: &str) -> Vec<String> {
        let lines = pancakemd_highlight::read(code, pancakemd_highlight::language(lang).unwrap());
        let shown = code.split('\n').zip(lines).map(|(text, pieces)| {
            let mut start = 0;
            let pieces = pieces.iter().map(|piece| {
                let end = piece.end as usize;
                let size = text[start..end].encode_utf16().count();
                start = end;
                let letter = b"-cpksnftyae"[usize::from(piece.role)] as char;
                format!("{size}{letter}{}", ["", "b", "i", "bi"][usize::from(piece.font)])
            });
            pieces.collect::<Vec<_>>().join(" ")
        });
        shown.collect()
    }

    #[test]
    fn code_has_the_colours_of_vs_code() {
        for (lang, code, colors) in blocks() {
            assert_eq!(shown(&code, &lang), colors, "{lang}: {code}");
        }
    }

    #[test]
    fn code_that_was_read_before_keeps_its_colours() {
        let mut blocks = blocks();
        blocks.reverse();
        for (lang, code, colors) in blocks.iter().chain(blocks.iter().rev()) {
            let twice = format!("{code}\n{code}");
            shown(&twice, lang);
            assert_eq!(shown(code, lang), *colors, "{lang}: {code}");
            assert_eq!(shown(&twice, lang), shown(&twice, lang), "{lang}: {code}");
        }
    }

    #[test]
    fn strange_code_ends_soon() {
        let mut seed = 7_u64;
        let mut random = move |below: usize| {
            seed = seed
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            (seed >> 33) as usize % below
        };
        let blocks = blocks();
        let signs = [
            "(", "<", "{", "[", "\"", "'", "`", "*", "\\", "$", "${", "/*", "é", "\u{2028}", " ", "a", "=>", "\0",
        ];
        for (lang, code, _) in &blocks {
            let sign = signs[random(signs.len())];
            let mut mixed: Vec<char> = code.chars().collect();
            for _ in 0..8 {
                let (from, to) = (random(mixed.len()), random(mixed.len()));
                mixed.swap(from, to);
                mixed.splice(from..from, signs[random(signs.len())].chars());
            }
            let mixed: String = mixed.into_iter().collect();
            for code in [sign.repeat(400), format!("{code}{}", sign.repeat(40)), mixed] {
                let lines = spans(&code, lang).unwrap();
                for (text, spans) in code.split('\n').zip(&lines) {
                    let end = spans.last().map_or(0, |span| span.end);
                    assert_eq!(end, text.trim_end_matches('\r').len(), "{lang}: {code}");
                    assert!(spans.windows(2).all(|pair| pair[0].end < pair[1].end));
                }
            }
        }
    }

    #[test]
    fn every_language_is_ready() {
        for lang in pancakemd_highlight::languages() {
            assert!(spans("a = \"b\" # c", lang).is_some(), "{lang}");
        }
        assert!(knows("plain") && knows("ts") && !knows("typoscript"));
        assert_eq!(closest("javascrpt"), Some("javascript"));
    }

    #[test]
    fn spaces_join_what_comes_after_them() {
        let lines = spans("export  async function", "ts").unwrap();
        assert_eq!(lines[0].len(), 1);
        assert_eq!(lines[0][0].class, "pc-k");
    }

    #[test]
    fn samples_get_the_same_colours_as_other_code() {
        let samples = [
            (
                "sh",
                "curl -X DELETE \"https://a.com/{a}/1\" \\\n  -H 'Accept: text/plain' \\\n  -d '{\n  \"a\": \"it'\\''s\"\n}'",
            ),
            (
                "js",
                "\"use strict\";\nconst r = await fetch(\"https://a.com/x\", {\n  method: \"PUT\",\n  headers: { \"X-Key\": 'k', Accept: \"a/b\" },\n});",
            ),
            (
                "json",
                "{\n  \"id\": \"a\\\"b\",\n  \"list\": [\"x y\", \"\", 1, null],\n  \"id\": {\"b\": \"c\"}\n}",
            ),
            ("json", "[]"),
            (
                "python",
                "r = requests.get(\n    \"https://a.com\",\n    json={\"a\": None, 'b': f\"x{1}\", \"c\": r\"a.b\"},\n)\nopen(\"a.png\", \"rb\")",
            ),
            (
                "php",
                "<?php\n$c = curl_init('https://a.com/x');\ncurl_setopt($c, CURLOPT_CUSTOMREQUEST, 'DELETE');\n$q = \"select a from b\";\n$s = \"it is $c\";",
            ),
            (
                "ruby",
                "require \"net/http\"\nuri = URI(\"https://a.com/#{1}\")\nh = { \"a\" => 'b', \"c\": nil }",
            ),
            (
                "go",
                "req, _ := http.NewRequest(\"GET\", \"https://a.com/%d\", nil)\nx := `{\n  \"a\": \"b\"\n}`\nr := 'a'",
            ),
            (
                "java",
                "var body = \"\"\"\n    {\n      \"a\": \"b\"\n    }\n    \"\"\";\nclient.send(\"https://a.com\");",
            ),
        ];
        for (lang, code) in samples {
            for code in [code.to_string(), code.replace("a.com", "longer.example.org/path")] {
                assert!(spans(&code, lang).is_some());
                assert_eq!(sample_spans(&code, lang), spans(&code, lang), "{lang}: {code}");
            }
        }
    }

    #[test]
    fn only_simple_texts_are_left_out_of_a_sample() {
        let (outline, texts) = without_texts("f(\"a b\", 'DELETE', \"$x\", b\"c\", \"\", \"d/\")");
        assert_eq!(outline, "f(\"x\", 'DELETE', \"$x\", b\"c\", \"\", \"x\")");
        assert_eq!(texts.iter().map(|text| text.1).collect::<Vec<_>>(), ["a b", "d/"]);
    }
}
