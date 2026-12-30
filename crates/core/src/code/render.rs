use std::fmt::Write;
use std::ops::Range;

use fancy_regex::Regex;

use super::links::Linker;
use super::meta::{Kind, Lines, Pattern};
use crate::diagnostic::Diagnostic;
use crate::highlight::Span;

#[derive(Default)]
pub struct Line {
    pub text: String,
    pub spans: Vec<Span>,
    /// HTML attributes of the line, each with a space in front.
    pub attrs: String,
    pub label: Option<String>,
    /// Numbers of the notes below the block that belong to this line.
    pub notes: Vec<String>,
}

impl Line {
    pub fn new(text: String, spans: Vec<Span>) -> Self {
        Line {
            text,
            spans,
            ..Line::default()
        }
    }

    pub fn plain(text: String) -> Self {
        let whole = Span::plain(text.len());
        Line::new(text, vec![whole])
    }
}

/// Lines inside a closed or open `<details>`.
pub struct Fold {
    pub lines: Lines,
    pub label: String,
    pub open: bool,
    /// HTML attributes of the fold, each with a space in front.
    pub attrs: String,
}

#[derive(Default)]
pub struct Block {
    pub lines: Vec<Line>,
    pub folds: Vec<Fold>,
    /// Number of the first line when line numbers are shown.
    pub first_number: Option<usize>,
    pub wrap: bool,
    pub attrs: String,
}

type Mark = (Range<usize>, Kind);

/// Finds marked text in every line. Reports patterns that are invalid or match nothing.
pub fn find_texts(lines: &[Line], patterns: &[(Kind, Pattern)], errors: &mut Vec<Diagnostic>) -> Vec<Vec<Mark>> {
    let mut found: Vec<Vec<Mark>> = vec![Vec::new(); lines.len()];
    if patterns.is_empty() {
        return found;
    }
    for (kind, pattern) in patterns {
        let mut hits = 0;
        let (name, regex) = match pattern {
            Pattern::Text(text) => {
                for (line, marks) in lines.iter().zip(&mut found) {
                    let places = line.text.match_indices(text.as_str()).filter(|_| !text.is_empty());
                    let before = marks.len();
                    marks.extend(places.map(|(start, text)| (start..start + text.len(), *kind)));
                    hits += marks.len() - before;
                }
                if hits == 0 {
                    errors.push(missing_text(&format!("\"{text}\"")));
                }
                continue;
            }
            Pattern::Regex(source) => (format!("/{source}/"), Regex::new(source)),
        };
        let Ok(regex) = regex else {
            errors.push(Diagnostic::warning(
                "code/bad-pattern",
                format!("{name} is not a valid pattern"),
            ));
            continue;
        };
        for (line, marks) in lines.iter().zip(&mut found) {
            for captures in regex.captures_iter(&line.text).map_while(Result::ok) {
                let groups: Vec<Range<usize>> = captures.iter().flatten().map(|m| m.range()).collect();
                let wanted = if groups.len() > 1 { &groups[1..] } else { &groups[..] };
                for range in wanted.iter().filter(|r| !r.is_empty()) {
                    marks.push((range.clone(), *kind));
                    hits += 1;
                }
            }
        }
        if hits == 0 {
            errors.push(missing_text(&name));
        }
    }
    for marks in &mut found {
        merge(marks);
    }
    found
}

fn missing_text(name: &str) -> Diagnostic {
    let message = format!("{name} is marked but does not occur in the code");
    Diagnostic::warning("code/missing-text", message)
}

fn merge(marks: &mut Vec<Mark>) {
    marks.sort_by_key(|(range, _)| (range.start, range.end));
    let mut out: Vec<Mark> = Vec::with_capacity(marks.len());
    for (range, kind) in marks.drain(..) {
        match out.last_mut() {
            Some((last, last_kind)) if range.start < last.end => {
                if *last_kind == kind {
                    last.end = last.end.max(range.end);
                } else if range.end > last.end {
                    let start = last.end;
                    out.push((start..range.end, kind));
                }
            }
            _ => out.push((range, kind)),
        }
    }
    *marks = out;
}

pub fn html(block: &Block, marks: &[Vec<Mark>], linker: &mut Linker) -> String {
    let size: usize = block
        .lines
        .iter()
        .map(|line| line.text.len() + line.spans.len() * 28)
        .sum();
    let mut out = String::with_capacity(size + block.lines.len() * 32 + 128);
    out.push_str("<pre class=\"pc-pre\"");
    out.push_str(&block.attrs);
    if block.wrap {
        out.push_str(" data-wrap");
    }
    if let Some(first) = block.first_number {
        let digits = (first + block.lines.len().saturating_sub(1)).to_string().len();
        let _ = write!(out, " data-numbers style=\"--pc-digits:{digits}\"");
    }
    out.push_str("><code>");
    for (i, line) in block.lines.iter().enumerate() {
        let number = i + 1;
        if let Some(fold) = block.folds.iter().find(|f| *f.lines.start() == number) {
            let open = if fold.open { " open" } else { "" };
            let _ = write!(
                out,
                "<details class=\"pc-fold\"{}{open}><summary>{}</summary>",
                fold.attrs, fold.label
            );
        }
        push_line(
            &mut out,
            block,
            line,
            i,
            marks.get(i).map_or(&[], Vec::as_slice),
            linker,
        );
        if block.folds.iter().any(|f| *f.lines.end() == number) {
            out.push_str("</details>");
        }
    }
    out.push_str("</code></pre>");
    out
}

fn push_line(out: &mut String, block: &Block, line: &Line, index: usize, marks: &[Mark], linker: &mut Linker) {
    if let Some(label) = &line.label {
        out.push_str("<span class=\"pc-line-label\"");
        out.push_str(&line.attrs);
        out.push('>');
        escape(out, label);
        out.push_str("</span>");
    }
    out.push_str("<span class=\"pc-line\"");
    out.push_str(&line.attrs);
    if let Some(first) = block.first_number {
        let _ = write!(out, " data-n=\"{}\"", first + index);
    }
    if block.wrap {
        let indent = indent(line);
        if indent > 0 {
            let _ = write!(out, " style=\"--pc-indent:{indent}ch\"");
        }
    }
    out.push('>');
    push_spans(out, &line.text, &line.spans, marks, linker);
    for note in &line.notes {
        let _ = write!(out, "<span class=\"pc-note\" data-note=\"{note}\"></span>");
    }
    out.push_str("\n</span>");
}

/// How far the rest of a wrapped line moves in. With tabs, the total must stay a multiple of a tab: CSS adds two.
fn indent(line: &Line) -> usize {
    let mut width = 0;
    let mut has_tab = false;
    for c in line.text.chars() {
        match c {
            ' ' => width += 1,
            '\t' => {
                width += 4;
                has_tab = true;
            }
            _ => break,
        }
    }
    width.min(24) + if has_tab { 2 } else { 0 }
}

pub fn push_spans(out: &mut String, line: &str, spans: &[Span], marks: &[Mark], linker: &mut Linker) {
    let mut marks = marks.iter().peekable();
    let mut open: Option<&Mark> = None;
    let mut at = 0;
    for span in spans {
        while at < span.end {
            if let Some((range, kind)) = open.filter(|(range, _)| range.end <= at) {
                debug_assert!(range.end == at);
                let _ = write!(out, "</{}>", kind.tag());
                open = None;
            }
            if open.is_none()
                && let Some(mark) = marks.next_if(|(range, _)| range.start <= at)
            {
                let _ = write!(out, "<{}>", mark.1.tag());
                open = Some(mark);
            }
            let next = match open {
                Some((range, _)) => range.end,
                None => marks.peek().map_or(usize::MAX, |(range, _)| range.start),
            };
            let end = span.end.min(next.max(at + 1));
            push_span(out, &line[at..end], span, linker);
            at = end;
        }
    }
    if let Some((_, kind)) = open {
        let _ = write!(out, "</{}>", kind.tag());
    }
}

fn push_span(out: &mut String, text: &str, span: &Span, linker: &mut Linker) {
    let href = match span.class {
        "pc-c" | "pc-s" | "pc-p" => None,
        _ if linker.is_idle() => None,
        _ => linker.next(text.trim()),
    };
    if span.class.is_empty() && span.style.is_none() {
        push_text(out, text, href);
        return;
    }
    out.push_str("<span class=\"");
    out.push_str(span.class);
    if let Some(style) = span.style {
        out.push_str(if span.class.is_empty() { "" } else { " " });
        out.push_str(style);
    }
    out.push_str("\">");
    push_text(out, text, href);
    out.push_str("</span>");
}

fn push_text(out: &mut String, text: &str, href: Option<&str>) {
    let Some(href) = href else {
        escape(out, text);
        return;
    };
    let name = text.trim();
    let (before, after) = text.split_once(name).unwrap_or_default();
    out.push_str(before);
    out.push_str("<a href=\"");
    escape(out, href);
    out.push_str("\">");
    escape(out, name);
    out.push_str("</a>");
    out.push_str(after);
}

/// Escapes text for HTML.
pub fn escape(out: &mut String, text: &str) {
    let mut last = 0;
    for (i, byte) in text.bytes().enumerate() {
        let replacement = match byte {
            b'<' => "&lt;",
            b'>' => "&gt;",
            b'&' => "&amp;",
            b'"' => "&quot;",
            _ => continue,
        };
        out.push_str(&text[last..i]);
        out.push_str(replacement);
        last = i + 1;
    }
    out.push_str(&text[last..]);
}
