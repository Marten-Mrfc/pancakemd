use std::borrow::Cow;
use std::ops::Range;
use std::sync::LazyLock;

use fancy_regex::Regex;
use serde_json::{Map, Value, json};

use super::block::{count_label, missing_line};
use super::links::{CodeLinks, Linker};
use super::meta::Meta;
use super::render::{self, Block, Fold, Line};
use crate::diagnostic::Diagnostic;
use crate::highlight::{self, Span};

#[derive(Debug, Clone, Copy, PartialEq)]
enum Level {
    Error,
    Warn,
    Info,
    Debug,
}

const LEVELS: [Level; 4] = [Level::Error, Level::Warn, Level::Info, Level::Debug];

impl Level {
    fn name(self) -> &'static str {
        match self {
            Level::Error => "error",
            Level::Warn => "warn",
            Level::Info => "info",
            Level::Debug => "debug",
        }
    }

    fn parse(word: &str) -> Option<Level> {
        match word.to_ascii_lowercase().as_str() {
            "error" | "err" | "err!" | "severe" | "fatal" | "critical" | "crit" | "panic" | "alert" | "emerg"
            | "stderr" => Some(Level::Error),
            "warn" | "warning" => Some(Level::Warn),
            "info" | "notice" | "information" | "http" | "log" => Some(Level::Info),
            "debug" | "trace" | "verbose" | "silly" | "fine" | "finer" | "finest" => Some(Level::Debug),
            _ => None,
        }
    }

    fn from_number(number: i64) -> Level {
        match number {
            ..30 => Level::Debug,
            30..40 => Level::Info,
            40..50 => Level::Warn,
            _ => Level::Error,
        }
    }
}

/// Names of levels that count anywhere near the start of a line, when they are in capitals.
const LOUD: [&str; 13] = [
    "TRACE", "DEBUG", "FINE", "INFO", "NOTICE", "WARN", "WARNING", "ERROR", "ERR", "SEVERE", "FATAL", "CRITICAL",
    "PANIC",
];
/// Names that count behind a bracket or `level=`, in any case. The ones before `notice` also count as the first word.
const QUIET: [&str; 10] = [
    "trace", "debug", "info", "warn", "warning", "error", "fatal", "panic", "notice", "critical",
];
const FIRST_WORDS: usize = 8;

fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

fn is_one_of(word: &str, names: &[&str]) -> bool {
    names.iter().any(|name| word.eq_ignore_ascii_case(name))
}

fn end_of_word(text: &str) -> usize {
    text.find(|c| !is_word(c)).unwrap_or(text.len())
}

/// Codes that give a terminal its colours.
fn without_codes(code: &str) -> Cow<'_, str> {
    let is_inside = |c: char| c.is_ascii_digit() || matches!(c, ';' | '?');
    let mut parts = code.split("\u{1b}[");
    let first = parts.next().unwrap_or_default();
    if first.len() == code.len() {
        return Cow::Borrowed(code);
    }
    let mut clean = first.to_string();
    for part in parts {
        match part.trim_start_matches(is_inside) {
            rest if rest.starts_with(|c: char| c.is_ascii_alphabetic()) => clean.push_str(&rest[1..]),
            _ => {
                clean.push_str("\u{1b}[");
                clean.push_str(part);
            }
        }
    }
    Cow::Owned(clean)
}

/// The end of the name that `docker compose` puts in front of a line: `web-1  | `.
fn container(line: &str) -> usize {
    let Some((name, rest)) = line.split_once(' ') else {
        return 0;
    };
    let is_name = !name.is_empty() && name.chars().all(|c| is_word(c) || matches!(c, '.' | '-'));
    match rest.trim_start_matches(' ').strip_prefix("| ") {
        Some(message) if is_name => line.len() - message.len(),
        _ => 0,
    }
}

/// The level in a line of npm.
fn npm_level(line: &str) -> Option<Range<usize>> {
    let word = line.strip_prefix("npm ")?.split(' ').next()?;
    let is_level = matches!(word, "ERR!" | "error" | "WARN" | "warn" | "notice" | "http" | "info");
    is_level.then(|| 4..4 + word.len())
}

/// The end of the time at the start of a line.
fn time(line: &str) -> usize {
    static TIME: LazyLock<Regex> = LazyLock::new(|| {
        let source = concat!(
            r#"^(?:time=")?\[?(?:"#,
            r"(?:[0-9]{4}[-/.][0-9]{2}[-/.][0-9]{2}[T ]|[0-9]{1,2}[ /-]?[A-Z][a-z]{2}[ /-]?[0-9]{4}[ :]",
            r"|[A-Z][a-z]{2} +[0-9]{1,2} )?",
            r"[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:[.,][0-9]+)?(?: ?[AP]M)?(?:Z| ?[+-][0-9]{2}:?[0-9]{2})?",
            r#")(?:\]|")?(?![\w:])"#
        );
        Regex::new(source).expect("time pattern")
    });
    let has_time = |four: &[u8]| four[1] == b':' && [four[0], four[2], four[3]].iter().all(u8::is_ascii_digit);
    if !line.as_bytes().windows(4).take(MOST_TIME).any(has_time) {
        return 0;
    }
    TIME.find(line).ok().flatten().map_or(0, |found| found.end())
}

/// How far into a line the hour can end.
const MOST_TIME: usize = 48;

/// The end of what separates a level from the message: a bracket, a thread in brackets and a colon.
fn after_level(text: &str) -> usize {
    let rest = text.strip_prefix([']', ')', '>']).unwrap_or(text);
    let thread = rest.trim_start().strip_prefix('[');
    let behind = thread.and_then(|thread| Some(thread.split_once(']')?.1).filter(|rest| rest.starts_with(':')));
    let rest = behind.unwrap_or(rest);
    text.len() - rest.strip_prefix(':').unwrap_or(rest).trim_start().len()
}

/// The length of a name in brackets, such as `[Server thread]`.
fn source(message: &str) -> usize {
    let Some((name, rest)) = message.strip_prefix('[').and_then(|text| text.split_once(']')) else {
        return 0;
    };
    let is_name = !name.contains('[') && (1..=60).contains(&name.chars().count());
    let is_apart = rest.is_empty() || rest.starts_with(char::is_whitespace);
    if is_name && is_apart { name.len() + 2 } else { 0 }
}

/// A line of a stack trace.
fn is_frame(message: &str) -> bool {
    let text = message.trim_start();
    let starts_with_digit = |text: &str| text.starts_with(|c: char| c.is_ascii_digit());
    if let Some(place) = text.strip_prefix("at ") {
        return place.starts_with(|c| is_word(c) || "$./<>[]@~-".contains(c));
    }
    if let Some(more) = text.strip_prefix("... ") {
        let rest = more.trim_start_matches(|c: char| c.is_ascii_digit());
        return starts_with_digit(more) && matches!(rest, " more" | " common frames omitted");
    }
    let file = text.strip_prefix("File \"");
    file.is_some_and(|file| file.split("\", line ").skip(1).any(starts_with_digit))
}

/// The line that says what went wrong, above a stack trace.
fn is_cause(message: &str) -> bool {
    let starts = [
        "Caused by: ",
        "Suppressed: ",
        "Exception in thread ",
        "Traceback (most recent",
    ];
    if starts.iter().any(|start| message.trim_start().starts_with(start)) {
        return true;
    }
    let name = message.split(':').next().unwrap_or_default();
    ["Exception", "Error", "Throwable"]
        .iter()
        .any(|end| name.ends_with(end))
        && name
            .split('.')
            .all(|part| !part.is_empty() && part.chars().all(|c| is_word(c) || c == '$'))
}

#[derive(Default)]
struct Parsed {
    level: Option<Level>,
    /// The part that is a time stamp, thread and level, from the start of the line.
    head: usize,
    word: Range<usize>,
    source: Range<usize>,
    frame: bool,
    cause: bool,
}

pub fn fill(props: &mut Map<String, Value>, code: &str, meta: &Meta, errors: &mut Vec<Diagnostic>) {
    let clean = without_codes(code);
    let clean = clean.strip_suffix('\n').unwrap_or(&clean);
    let parsed: Vec<(&str, Parsed)> = clean
        .split('\n')
        .map(|line| line.strip_suffix('\r').unwrap_or(line))
        .map(|line| (line, parse(line)))
        .collect();
    let mut counts = [0usize; LEVELS.len()];
    let mut current: Option<Level> = None;
    let mut lines = Vec::with_capacity(parsed.len());
    for (text, info) in &parsed {
        let starts = info.level.is_some() && !info.frame;
        if starts && let Some(level) = info.level {
            current = Some(level);
            counts[LEVELS.iter().position(|l| *l == level).unwrap_or(0)] += 1;
        } else if info.head > 0 && !info.frame {
            current = None;
        }
        let mut line = line(text, info);
        if let Some(level) = current {
            line.attrs = format!(" data-level=\"{}\"", level.name());
        }
        if starts {
            line.attrs.push_str(" data-entry");
        }
        if info.frame {
            line.attrs.push_str(" data-frame");
        }
        lines.push(line);
    }
    mark_lines(&mut lines, meta, errors);
    let folds = if meta.collapse_traces {
        fold_traces(&parsed, &lines)
    } else {
        Vec::new()
    };
    let block = Block {
        lines,
        folds,
        first_number: meta.numbers.then(|| meta.start.unwrap_or(1)),
        wrap: meta.wrap.unwrap_or(false),
        attrs: String::new(),
    };
    let marks = render::find_texts(&block.lines, &meta.texts, errors);
    let counts: Map<String, Value> = LEVELS
        .iter()
        .zip(counts)
        .map(|(level, n)| (level.name().into(), json!(n)))
        .collect();
    props.insert("language".into(), "Log".into());
    props.insert("lines".into(), json!(block.lines.len()));
    props.insert("counts".into(), Value::Object(counts));
    props.insert(
        "html".into(),
        render::html(&block, &marks, &mut Linker::new(&CodeLinks::default(), "")).into(),
    );
}

fn mark_lines(lines: &mut [Line], meta: &Meta, errors: &mut Vec<Diagnostic>) {
    let total = lines.len();
    for item in &meta.marks {
        if *item.lines.end() > total {
            errors.push(missing_line(*item.lines.end(), "marked", total));
        }
        for number in item.lines.clone().filter(|n| *n <= total) {
            let line = &mut lines[number - 1];
            if number == *item.lines.start() {
                line.label = item.label.clone();
            }
            if !line.attrs.contains(" data-mark=") {
                line.attrs.push_str(&format!(" data-mark=\"{}\"", item.kind.tag()));
            }
        }
    }
}

/// Keeps the first frame of every trace, which is usually the one that matters, and folds the rest.
fn fold_traces(parsed: &[(&str, Parsed)], lines: &[Line]) -> Vec<Fold> {
    let mut folds = Vec::new();
    let mut i = 0;
    while i < parsed.len() {
        let run = parsed[i..].iter().take_while(|(_, info)| info.frame).count();
        if run >= 3 {
            let attrs = lines[i].attrs.split_inclusive('"').take(2).collect::<String>();
            folds.push(Fold {
                lines: i + 2..=i + run,
                label: count_label(run - 1, "more frame"),
                open: false,
                attrs: if attrs.starts_with(" data-level") {
                    attrs
                } else {
                    String::new()
                },
            });
        }
        i += run.max(1);
    }
    folds
}

fn parse(line: &str) -> Parsed {
    if line.starts_with('{')
        && line.ends_with('}')
        && let Some(level) = json_level(line)
    {
        return Parsed {
            level: Some(level),
            ..Parsed::default()
        };
    }
    let offset = container(line);
    let rest = &line[offset..];
    if let Some(word) = npm_level(rest) {
        return Parsed {
            level: Level::parse(&rest[word.clone()]),
            head: offset + word.end,
            word: offset + word.start..offset + word.end,
            ..Parsed::default()
        };
    }
    let time = time(rest);
    let mut parsed = Parsed {
        head: offset + time,
        ..Parsed::default()
    };
    if let Some(word) = level_word(rest, time) {
        let after = after_level(&rest[word.end..]);
        parsed.level = Level::parse(rest[word.clone()].trim());
        parsed.head = offset + word.end + after;
        parsed.word = offset + word.start..offset + word.end;
    } else if parsed.head == 0 && !line.starts_with(char::is_whitespace) && !is_cause(line) && !is_frame(line) {
        return parsed;
    }
    let message = &line[parsed.head..];
    parsed.frame = is_frame(message);
    parsed.cause = !parsed.frame && is_cause(message);
    let source = source(message);
    if parsed.head > 0 && source > 0 {
        parsed.source = parsed.head..parsed.head + source;
    }
    parsed
}

/// The first word that can be a level: one in capitals, one behind a bracket or `level=`, or the first of the line.
fn find_level(line: &str) -> Option<Range<usize>> {
    let start = line.len() - line.trim_start().len();
    let first = start..start + end_of_word(&line[start..]);
    let follows = &line[first.end..];
    let is_apart = || {
        let dash = follows.trim_start();
        let is_dash = dash.len() < follows.len() && dash.starts_with('-');
        follows.starts_with([':', '[']) || is_dash && dash[1..].starts_with(char::is_whitespace)
    };
    if is_one_of(&line[first.clone()], &QUIET[..FIRST_WORDS]) && is_apart() {
        return Some(0..first.end);
    }
    let mut at = 0;
    while let Some(skipped) = line[at..].find(is_word) {
        let from = at + skipped;
        at = from + end_of_word(&line[from..]);
        let (before, word, after) = (&line[..from], &line[from..at], &line[at..]);
        let is_loud = LOUD.contains(&word) || word == "LOG" && after.starts_with(':');
        let is_named = || {
            let key = before.strip_suffix('=')?;
            Some(is_one_of(
                key.rsplit(|c| !is_word(c)).next()?,
                &["level", "lvl", "severity"],
            ))
        };
        let is_quiet = || is_one_of(word, &QUIET) && (before.ends_with(['[', '<']) || is_named() == Some(true));
        if is_loud || is_quiet() {
            return Some(from..at);
        }
    }
    None
}

/// The level belongs to the start of a line. A word like "ERROR" far into a sentence is just a word.
fn level_word(rest: &str, time: usize) -> Option<Range<usize>> {
    let word = find_level(rest)?;
    let between = rest.get(time..word.start)?;
    let near = between.len() <= 60 && !between.contains(": ") && !between.contains("]:");
    let shape = time > 0 || between.trim().is_empty() || between.trim_end().ends_with(['[', '/', '<', '=']);
    (near && shape).then_some(word)
}

fn json_level(line: &str) -> Option<Level> {
    let value: Map<String, Value> = serde_json::from_str(line).ok()?;
    ["level", "severity", "lvl", "log.level", "levelname"]
        .iter()
        .find_map(|key| match value.get(*key)? {
            Value::String(word) => Level::parse(word),
            Value::Number(number) => number.as_i64().map(Level::from_number),
            _ => None,
        })
}

fn line(text: &str, info: &Parsed) -> Line {
    if text.starts_with('{')
        && info.level.is_some()
        && let Some(spans) = highlight::spans(text, "json").and_then(|lines| lines.into_iter().next())
    {
        return Line::new(text.to_string(), spans);
    }
    let mut spans = Vec::new();
    let mut at = 0;
    let mut push = |end: usize, class: &'static str| {
        if end > at {
            spans.push(Span {
                end,
                class,
                style: None,
            });
            at = end;
        }
    };
    push(info.word.start, "pc-log-head");
    push(info.word.end, "pc-log-level");
    push(info.head, "pc-log-head");
    push(info.source.start, "");
    push(info.source.end, "pc-log-source");
    push(text.len(), if info.cause { "pc-log-cause" } else { "" });
    Line::new(text.to_string(), spans)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn level(line: &str) -> Option<&'static str> {
        parse(line).level.map(Level::name)
    }

    #[test]
    fn recognises_levels() {
        let cases = [
            ("[12:00:01 INFO]: [Lantern] Loading", "info"),
            ("[12:00:01 WARN]: x", "warn"),
            ("[12:00:01] [Server thread/ERROR]: x", "error"),
            ("[12:00:01] [Server thread/WARN] [net.minecraft.Foo/]: x", "warn"),
            ("[21Dec2026 12:00:01.123] [main/DEBUG] [cpw.mods/CORE]: x", "debug"),
            ("2026-12-21 12:00:01,123 [main] ERROR com.foo.Bar - x", "error"),
            ("2026-12-21T12:00:01.123+01:00  WARN 1 --- [main] c.e.App : x", "warn"),
            ("2026-12-21 12:00:01 [warning] x", "warn"),
            ("time=\"2026-12-21T12:00:01Z\" level=error msg=\"x\"", "error"),
            ("[2026-12-21T12:00:01Z INFO  app] x", "info"),
            ("ERROR:root:x", "error"),
            ("error: could not compile", "error"),
            ("npm ERR! code E404", "error"),
            ("npm warn deprecated x", "warn"),
            ("web-1  | 2026-12-21 12:00:01 ERROR x", "error"),
            ("{\"level\":50,\"msg\":\"x\"}", "error"),
            ("{\"severity\":\"WARNING\",\"message\":\"x\"}", "warn"),
        ];
        for (line, expected) in cases {
            assert_eq!(level(line), Some(expected), "{line}");
        }
    }

    #[test]
    fn leaves_ordinary_sentences_alone() {
        for line in [
            "Done (3.2s)! For help, type \"help\"",
            "There was an ERROR in the text",
            "[12:00:01] Player said: ERROR",
            "the error handler started",
            "",
        ] {
            assert_eq!(level(line), None, "{line}");
        }
    }

    #[test]
    fn traces_belong_to_the_entry_before_them() {
        let code = "[12:00:01 INFO]: a\n[12:00:02 ERROR]: b\njava.lang.IllegalStateException: c\n\tat x.A.b(A.kt:1)\n\tat x.A.c(A.kt:2)\n\tat x.A.d(A.kt:3)\nCaused by: d\n\t... 3 more\n";
        let mut props = Map::new();
        let mut errors = Vec::new();
        let meta = super::super::meta::parse("collapse-traces", &mut errors);
        fill(&mut props, code, &meta, &mut errors);
        let html = props["html"].as_str().unwrap();
        assert_eq!(props["counts"], json!({"error": 1, "warn": 0, "info": 1, "debug": 0}));
        assert_eq!(html.matches("data-level=\"error\"").count(), 8);
        assert!(html.contains("<summary>2 more frames</summary>"));
        assert!(html.contains("<span class=\"pc-log-cause\">Caused by: d</span>"));
        assert!(errors.is_empty());
    }
}
