use std::collections::BTreeSet;

use super::program::compile;
use super::syntax::{parse, word};
use super::tables::{Letters, Tables};
use super::view::Mask;
use crate::matcher::{Classes, Line, Matcher, Program, Start};
use crate::op::NO;

/// The first match in a text, then its groups.
fn find(pattern: &str, text: &str) -> Option<Vec<String>> {
    let parsed = parse(pattern, false).unwrap_or_else(|problem| panic!("{pattern}: {problem}"));
    let used: BTreeSet<u32> = (1..=parsed.groups).collect();
    let mut tables = Tables::default();
    tables.set(&word());
    let compiled = compile(&parsed, &used, &[], &mut tables);
    let mut letters = Letters::default();
    letters.join(&mut tables);
    let (sets, letters) = (tables.sets.concat(), letters.words());
    let masks: Vec<u32> = tables.masks.iter().flat_map(|mask| mask.0).collect();
    let tables = crate::matcher::Tables {
        sets: &sets,
        masks: &masks,
        letters: &letters,
    };
    let program = Program {
        code: &compiled.code,
        tables: &tables,
        slots: compiled.slots as usize,
    };
    let mut classes = Classes::default();
    classes.read(text.as_bytes());
    let line = Line {
        text: text.as_bytes(),
        classes: &classes,
    };
    let start = Start {
        is_first_line: true,
        anchor: None,
    };
    let mut matcher = Matcher::default();
    let place = (0..=text.len())
        .filter(|place| text.is_char_boundary(*place))
        .find(|place| {
            let is_match = matcher.matches(&program, line, *place, start, &[]);
            let (view, at) = (compiled.view, *place);
            let class = |mask: Mask, class: u8| mask.has(usize::from(class));
            let can = class(view.before, classes.bytes[at])
                && class(view.at, classes.bytes[at + 1])
                && class(view.next, classes.bytes[at + 2])
                && class(view.solid, line.solid(at))
                && class(view.sign, line.sign(at))
                && classes.bytes.iter().any(|byte| class(compiled.need, *byte));
            assert!(can || !is_match, "{pattern} is ruled out at {place} of {text}");
            is_match
        });
    place?;
    let text_of = |slots: &[u32]| match slots {
        [from, to] if *from != NO && *to != NO => text[*from as usize..*to as usize].to_string(),
        _ => "-".to_string(),
    };
    let groups = parsed.groups as usize + 1;
    Some(matcher.slots[..groups * 2].chunks(2).map(text_of).collect())
}

#[test]
fn patterns_match_as_in_oniguruma() {
    let cases = [
        ("a(b|c)*d", "xabcbd", "abcbd b"),
        ("a(b)?c", "ac", "ac -"),
        ("(a|ab)(c|bcd)", "abcd", "abcd a bcd"),
        ("x*", "aaa", ""),
        ("a{,2}", "aaa", "aa"),
        ("a{2}", "aaa", "aa"),
        ("{a}", "{a}", "{a}"),
        ("a{1,2}{2}", "aaaaa", "aaaa"),
        (".{2,3}?x", "abcx", "abcx"),
        ("a+?b", "aab", "aab"),
        ("(?<=ab|c)d", "xd abd", "d"),
        ("(?<!a)b", "ab bb", "b"),
        ("(?<!^)a", "aba", "a"),
        ("a(?=b)", "ac ab", "a"),
        ("a(?!b)", "ab ac", "a"),
        ("(\\w)\\1", "abccd", "cc c"),
        ("(?i)(ab)\\1", "xABab", "ABab AB"),
        ("(?i:a)b", "AB Ab", "Ab"),
        ("(?<p>\\((?:[^()]|\\g<p>)*\\))", "x(a(b)c)", "(a(b)c) (a(b)c)"),
        ("[]a]+", "x]a]", "]a]"),
        ("[^]a]+", "]axy]", "xy"),
        ("[^^]\\b(\\w+)", "^ ab", " ab ab"),
        ("[a-z&&[^aeiou]]+", "aeixyz", "xyz"),
        ("[[:alpha:]_]+", "1a_b", "a_b"),
        ("\\h+", "xyz09aF", "09aF"),
        ("^b", "a\nb", "b"),
        ("a$", "ab\na", "a"),
        ("(?x) a # one\n b", "ab", "ab"),
        ("é+", "aéé", "éé"),
        ("\\w+", " naïve ", "naïve"),
        ("\\bb", "ab bc", "b"),
        ("a\\Kb", "ab", "b"),
        ("/\\*(?~\\*/)\\*/", "/* a */ */", "/* a */"),
        ("(?:a|b)++c", "ababc", "ababc"),
        ("a+{1,0}b", "aab", "aab"),
        ("(?>a*)b", "aab", "aab"),
        ("\\x{e9}|\\u00ea", "ê", "ê"),
        ("(?:(a)|b)*", "ab", "ab a"),
    ];
    for (pattern, text, expected) in cases {
        let found = find(pattern, text).unwrap_or_else(|| panic!("{pattern} does not match {text}"));
        assert_eq!(found.join(" "), expected, "{pattern} on {text}");
    }
}

#[test]
fn patterns_that_do_not_match() {
    let cases = [
        ("a++a", "aaa"),
        ("(?>a*)a", "aaa"),
        ("a*+{1,0}a", "aaa"),
        ("(?<=b)a", "a"),
        ("\\Aa", "ba"),
        ("a(?=$)", "ab"),
        ("(?i)[^a]", "aA"),
        ("(a)?\\1b", "b"),
        ("\\d", "é"),
    ];
    for (pattern, text) in cases {
        assert_eq!(find(pattern, text), None, "{pattern} on {text}");
    }
}

#[test]
fn mistakes_are_told() {
    for pattern in ["(a", "a)", "[a", "\\g<9>", "(?<n>a)\\k<m>"] {
        assert!(parse(pattern, false).is_err(), "{pattern}");
    }
}

#[test]
fn hopeless_patterns_end() {
    assert_eq!(find("(?:a|aa|a*)*b", &"a".repeat(60)), None);
}
