use std::sync::OnceLock;

use fancy_regex::Regex;

use super::lang::Family;
use super::meta::{Kind, Lines, Meta};
use super::render::{Block, Fold, Line};
use crate::diagnostic::Diagnostic;
use crate::highlight::{PLAIN, Span, sample_spans, spans};

/// What a line is besides code: a command after a prompt, the output of one, or part of a diff.
#[derive(Default, Clone)]
struct Role {
    prompt: Option<String>,
    output: bool,
    header: bool,
    sign: Option<Kind>,
}

pub struct Source<'a> {
    pub code: &'a str,
    /// The colours of every line, for code that a program printed with colours.
    pub printed: &'a [Vec<Span>],
    pub grammar: &'a str,
    pub family: Family,
    pub is_diff: bool,
    pub console: bool,
    pub highlight: bool,
    pub is_sample: bool,
}

pub fn build(source: &Source, meta: &Meta, errors: &mut Vec<Diagnostic>) -> Block {
    let code = source.code.strip_suffix('\n').unwrap_or(source.code);
    let raw: Vec<&str> = code.split('\n').map(|l| l.strip_suffix('\r').unwrap_or(l)).collect();
    let (mut texts, roles) = if source.is_diff {
        read_diff(&raw)
    } else if source.family == Family::Terminal {
        read_session(&raw, source)
    } else {
        (raw.iter().map(|l| l.to_string()).collect(), Vec::new())
    };
    let notes: Vec<Vec<String>> = texts.iter_mut().map(take_notes).collect();
    let mut lines = colour(texts, &roles, source);
    for (line, notes) in lines.iter_mut().zip(notes) {
        line.notes = notes;
    }
    for (line, role) in lines.iter_mut().zip(&roles) {
        if let Some(prompt) = &role.prompt {
            line.attrs.push_str(" data-prompt=\"");
            super::render::escape(&mut line.attrs, prompt);
            line.attrs.push('"');
        }
        if role.output {
            line.attrs.push_str(" data-out");
        }
        if role.header {
            line.attrs.push_str(" data-hunk");
        }
        if let Some(kind) = role.sign {
            mark(line, kind);
        }
    }
    apply_marks(&mut lines, meta, errors);
    // A paragraph in Markdown is one long line, which nobody wants to scroll through.
    let is_prose = matches!(source.grammar, "md" | "markdown" | "mdx");
    let folds = folds(&meta.collapse, lines.len(), errors);
    let mut block = Block {
        lines,
        folds,
        first_number: meta.numbers.then(|| meta.start.unwrap_or(1)),
        wrap: meta.wrap.unwrap_or(is_prose),
        attrs: String::new(),
    };
    apply_focus(&mut block, meta, errors);
    block
}

fn colour(texts: Vec<String>, roles: &[Role], source: &Source) -> Vec<Line> {
    if source.highlight && !source.printed.is_empty() {
        let mut printed = source.printed.iter();
        let lines = texts.into_iter().map(|text| match printed.next() {
            Some(spans) if spans.last().is_some_and(|last| last.end == text.len()) => Line::new(text, spans.clone()),
            _ => Line::plain(text),
        });
        return lines.collect();
    }
    if !source.highlight || source.grammar == PLAIN {
        return texts.into_iter().map(Line::plain).collect();
    }
    let hidden = |i: usize| roles.get(i).is_some_and(|r| r.output || r.header);
    let mut code = String::with_capacity(texts.iter().map(|text| text.len() + 1).sum());
    for (i, text) in texts.iter().enumerate() {
        if i > 0 {
            code.push('\n');
        }
        code.push_str(if hidden(i) { "" } else { text });
    }
    let split = if source.is_sample { sample_spans } else { spans };
    let mut coloured = split(&code, source.grammar).unwrap_or_default().into_iter();
    let lines = texts.into_iter().enumerate().map(|(i, text)| match coloured.next() {
        Some(spans) if !hidden(i) => Line::new(text, spans),
        _ => Line::plain(text),
    });
    lines.collect()
}

fn mark(line: &mut Line, kind: Kind) {
    if !line.attrs.contains(" data-mark=") {
        line.attrs.push_str(&format!(" data-mark=\"{}\"", kind.tag()));
    }
}

/// Added and removed win over a neutral mark on the same line.
fn apply_marks(lines: &mut [Line], meta: &Meta, errors: &mut Vec<Diagnostic>) {
    let neutral = meta.marks.iter().filter(|m| m.kind == Kind::Mark);
    let changes = meta.marks.iter().filter(|m| m.kind != Kind::Mark);
    for item in changes.chain(neutral) {
        let Some(range) = clamp(&item.lines, lines.len(), "marked", errors) else {
            continue;
        };
        if let Some(label) = &item.label {
            lines[*range.start() - 1].label = Some(label.clone());
        }
        for number in range {
            mark(&mut lines[number - 1], item.kind);
        }
    }
}

fn apply_focus(block: &mut Block, meta: &Meta, errors: &mut Vec<Diagnostic>) {
    let total = block.lines.len();
    let ranges: Vec<Lines> = meta
        .focus
        .iter()
        .filter_map(|lines| clamp(lines, total, "in focus", errors))
        .collect();
    if ranges.is_empty() {
        return;
    }
    block.attrs.push_str(" data-focus");
    for number in ranges.into_iter().flatten() {
        let line = &mut block.lines[number - 1];
        if !line.attrs.contains(" data-focused") {
            line.attrs.push_str(" data-focused");
        }
    }
}

fn folds(ranges: &[Lines], total: usize, errors: &mut Vec<Diagnostic>) -> Vec<Fold> {
    let mut folds: Vec<Fold> = Vec::new();
    let mut ranges: Vec<Lines> = ranges
        .iter()
        .filter_map(|lines| clamp(lines, total, "folded", errors))
        .collect();
    ranges.sort_by_key(|r| *r.start());
    for lines in ranges {
        if folds.last().is_some_and(|last| last.lines.end() >= lines.start()) {
            errors.push(Diagnostic::warning(
                "code/overlap",
                format!(
                    "the folded lines {}-{} overlap another fold",
                    lines.start(),
                    lines.end()
                ),
            ));
            continue;
        }
        let count = lines.end() - lines.start() + 1;
        folds.push(Fold {
            lines,
            label: count_label(count, "line"),
            open: false,
            attrs: String::new(),
        });
    }
    folds
}

pub fn count_label(count: usize, unit: &str) -> String {
    let plural = if count == 1 { "" } else { "s" };
    format!("{count} {unit}{plural}")
}

fn clamp(lines: &Lines, total: usize, what: &str, errors: &mut Vec<Diagnostic>) -> Option<Lines> {
    let (from, to) = (*lines.start(), *lines.end());
    if to <= total {
        return Some(from..=to);
    }
    errors.push(missing_line(to, what, total));
    (from <= total).then_some(from..=total)
}

pub fn missing_line(line: usize, what: &str, total: usize) -> Diagnostic {
    let message = format!("line {line} is {what}, but the code has {}", count_label(total, "line"));
    Diagnostic::warning("code/missing-line", message)
}

/// Takes the numbers out of a comment that has nothing else, such as `// (1)` at the end of a line.
fn take_notes(text: &mut String) -> Vec<String> {
    static NOTES: OnceLock<Regex> = OnceLock::new();
    let end = text.trim_end();
    let end = end
        .strip_suffix("*/")
        .or_else(|| end.strip_suffix("-->"))
        .unwrap_or(end);
    let number = end.trim_end().strip_suffix(')');
    if !number.is_some_and(|before| before.ends_with(|c: char| c.is_ascii_digit())) {
        return Vec::new();
    }
    let regex = NOTES.get_or_init(|| {
        Regex::new(r"(?:^|\s+)(?://|#|--|/\*|<!--|;|%)\s*((?:\(\d{1,2}\)\s*)+)(?:\*/|-->)?\s*$").expect("notes pattern")
    });
    let Ok(Some(captures)) = regex.captures(text) else {
        return Vec::new();
    };
    let (Some(whole), Some(numbers)) = (captures.get(0), captures.get(1)) else {
        return Vec::new();
    };
    let split = |c: char| !c.is_ascii_digit();
    let notes = numbers
        .as_str()
        .split(split)
        .filter(|n| !n.is_empty())
        .map(str::to_string)
        .collect();
    let end = whole.start();
    text.truncate(end);
    notes
}

fn read_diff(raw: &[&str]) -> (Vec<String>, Vec<Role>) {
    let header = |i: usize| {
        let line = raw[i];
        line.starts_with("@@ ")
            || line.starts_with("diff --git ")
            || line.starts_with("index ") && line.contains("..")
            || line.starts_with("--- ") && raw.get(i + 1).is_some_and(|next| next.starts_with("+++ "))
            || line.starts_with("+++ ") && i > 0 && raw[i - 1].starts_with("--- ")
            || line.starts_with("\\ No newline")
    };
    let column = (0..raw.len()).all(|i| raw[i].is_empty() || raw[i].starts_with([' ', '+', '-']) || header(i));
    let mut roles = Vec::with_capacity(raw.len());
    let mut texts: Vec<String> = Vec::with_capacity(raw.len());
    for (i, line) in raw.iter().enumerate() {
        let sign = match line.bytes().next() {
            _ if header(i) => None,
            Some(b'+') => Some(Kind::Ins),
            Some(b'-') => Some(Kind::Del),
            _ => None,
        };
        roles.push(Role {
            header: header(i),
            sign,
            ..Role::default()
        });
        let text = match sign {
            _ if header(i) => line,
            Some(_) if column => &line[1..],
            Some(_) => line[1..].strip_prefix(' ').unwrap_or(&line[1..]),
            None if column => line.strip_prefix(' ').unwrap_or(line),
            None => line,
        };
        texts.push(text.to_string());
    }
    let padded = |i: usize| roles[i].header || texts[i].trim().is_empty() || texts[i].starts_with(' ');
    if column && (0..texts.len()).all(padded) {
        for (text, role) in texts.iter_mut().zip(&roles) {
            if !role.header && text.starts_with(' ') {
                text.remove(0);
            }
        }
    }
    (texts, roles)
}

/// The end of a prompt with the space behind it: `$`, `PS C:\>`, `C:\>` or `user@host:~$`.
fn prompt(line: &str) -> Option<usize> {
    let is_name = |c: char| c.is_alphanumeric() || matches!(c, '_' | '.' | '-');
    let until = |end: usize| match line[end..].chars().next() {
        None => Some(end),
        Some(' ') => Some(end + 1),
        _ => None,
    };
    let has_drive = |text: &str| matches!(text.as_bytes(), [letter, b':', ..] if letter.is_ascii_alphabetic());
    let folder = match line.strip_prefix("PS") {
        Some(rest) => rest.starts_with('>') || rest.strip_prefix(' ').is_some_and(has_drive),
        None => has_drive(line) && line[2..].starts_with('\\'),
    };
    if line.starts_with('$') {
        return until(1);
    }
    if let Some(end) = line.find('>').filter(|_| folder)
        && let Some(end) = until(end + 1)
    {
        return Some(end);
    }
    let (user, rest) = line.split_once('@')?;
    let (host, _) = rest.split_once(':')?;
    let end = line.find(char::is_whitespace).unwrap_or(line.len());
    let is_prompt = [user, host]
        .iter()
        .all(|name| !name.is_empty() && name.chars().all(is_name))
        && line[..end].ends_with(['$', '#'])
        && end > user.len() + host.len() + 2;
    until(end).filter(|_| is_prompt)
}

fn read_session(raw: &[&str], source: &Source) -> (Vec<String>, Vec<Role>) {
    let bare = source.console && raw.first().is_some_and(|l| l.starts_with("> ") || l.starts_with("# "));
    let prompt_end = |line: &str| {
        if bare && (line.starts_with("> ") || line.starts_with("# ")) {
            return Some(2);
        }
        let candidate = line.starts_with('$') || line.contains('>') || line.contains('@');
        if !candidate {
            return None;
        }
        prompt(line)
    };
    if !raw.iter().any(|line| prompt_end(line).is_some()) {
        if let [line] = raw
            && !line.trim().is_empty()
        {
            let role = Role {
                prompt: Some(
                    if matches!(source.grammar, "powershell" | "ps1" | "ps" | "bat" | "batch" | "cmd") {
                        ">"
                    } else {
                        "$"
                    }
                    .into(),
                ),
                ..Role::default()
            };
            return (vec![line.to_string()], vec![role]);
        }
        return (raw.iter().map(|l| l.to_string()).collect(), Vec::new());
    }
    let mut roles = Vec::with_capacity(raw.len());
    let mut texts = Vec::with_capacity(raw.len());
    let mut continues = false;
    for line in raw {
        let mut role = Role::default();
        let text = match prompt_end(line) {
            Some(end) => {
                role.prompt = Some(line[..end].trim_end().to_string());
                &line[end..]
            }
            None if continues => line,
            None => {
                role.output = true;
                line
            }
        };
        continues = !role.output && text.ends_with(['\\', '`', '^']);
        roles.push(role);
        texts.push(text.to_string());
    }
    (texts, roles)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_prompts() {
        let prompts = [
            ("$ npm i", 2),
            ("$", 1),
            ("PS> ls", 4),
            ("PS C:\\Users\\me> ls", 16),
            ("C:\\>", 4),
            ("me@host-1:~/a$ ls", 15),
            ("root@a.b:/# ls", 12),
        ];
        for (line, end) in prompts {
            assert_eq!(prompt(line), Some(end), "{line}");
        }
        for line in [
            "$HOME/a",
            "PSx> a",
            "C:/a> b",
            "a > b",
            "npm i @a/b",
            "me@host: $ ls",
            "git@host:a/b.git",
            "@a:$",
        ] {
            assert_eq!(prompt(line), None, "{line}");
        }
    }
}
