use std::borrow::Cow;

/// The quotation marks of a language. Where a language is not listed, double quotes stay as written.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Quotes {
    double: Option<[char; 2]>,
    single: Option<[char; 2]>,
}

impl Quotes {
    pub fn of(language: &str) -> Self {
        let code = language.split(['-', '_']).next().unwrap_or_default().to_lowercase();
        let (double, single) = match code.as_str() {
            "en" | "nl" | "pt" | "tr" | "ko" | "id" | "vi" => (Some(['“', '”']), Some(['‘', '’'])),
            "de" | "cs" | "sk" | "sl" | "is" => (Some(['„', '“']), Some(['‚', '‘'])),
            "pl" | "ro" | "hu" => (Some(['„', '”']), None),
            "sv" | "fi" => (Some(['”', '”']), Some(['’', '’'])),
            _ => (None, None),
        };
        Quotes { double, single }
    }

    fn pair(self, quote: u8) -> Option<[char; 2]> {
        if quote == b'"' { self.double } else { self.single }
    }
}

/// Quotes that are still open in a paragraph, so a closing one is only made for an opening one.
#[derive(Debug, Default)]
pub struct Open {
    double: bool,
    single: bool,
}

/// Turns `"a"` into “a”, `it's` into it’s, `...` into …, and ` -- ` and `---` into dashes, in `source[start..end]`.
/// The characters around the range decide which way a quote goes. `--flag` and measures such as `5"` stay as they are.
pub fn polish<'a>(source: &'a str, start: usize, end: usize, quotes: Quotes, open: &mut Open) -> Cow<'a, str> {
    let bytes = source.as_bytes();
    let text = &source[start..end];
    if !text.bytes().any(|b| matches!(b, b'"' | b'\'' | b'.' | b'-')) {
        return Cow::Borrowed(text);
    }
    let mut out = String::new();
    let mut last = start;
    let mut i = start;
    while i < end {
        let Some((length, replacement)) = replace(source, bytes, i, end, quotes, open) else {
            i += 1;
            continue;
        };
        out.push_str(&source[last..i]);
        out.push(replacement);
        i += length;
        last = i;
    }
    if last == start {
        return Cow::Borrowed(text);
    }
    out.push_str(&source[last..end]);
    Cow::Owned(out)
}

fn replace(source: &str, bytes: &[u8], i: usize, end: usize, quotes: Quotes, open: &mut Open) -> Option<(usize, char)> {
    let before = |at: usize| source[..at].chars().next_back();
    let after = |at: usize| source[at..].chars().next();
    match bytes[i] {
        quote @ (b'"' | b'\'') if before(i) != Some('\\') => {
            curl(quote, before(i), &source[i + 1..], quotes, open).map(|c| (1, c))
        }
        b'.' if source[i..end].starts_with("...") => {
            let alone = before(i) != Some('.') && before(i) != Some('/') && !matches!(after(i + 3), Some('.' | '/'));
            let word =
                after(i + 3).is_some_and(char::is_alphanumeric) && before(i).is_none_or(|c| !c.is_alphanumeric());
            (alone && !word).then_some((3, '…'))
        }
        b'-' if source[i..end].starts_with("--") => {
            let length = source[i..end].bytes().take_while(|b| *b == b'-').count();
            if length == 3 {
                let near = [before(i), after(i + 3)];
                let is_dash = near.iter().all(|c| c.is_some_and(|c| c != '|' && c != '-' && c != '>'));
                return is_dash.then_some((3, '—'));
            }
            let spaced = length == 2 && before(i) == Some(' ') && after(i + 2).is_some_and(char::is_whitespace);
            spaced.then_some((2, '–'))
        }
        _ => None,
    }
}

fn curl(quote: u8, before: Option<char>, rest: &str, quotes: Quotes, open: &mut Open) -> Option<char> {
    let after = rest.chars().next();
    let in_word = before.is_some_and(|c| c.is_alphanumeric() || "`)]>".contains(c));
    let is_open = if quote == b'"' {
        &mut open.double
    } else {
        &mut open.single
    };
    if quote == b'\'' && in_word && after.is_some_and(char::is_alphabetic) {
        return Some('’');
    }
    let starts = before.is_none_or(|c| c.is_whitespace() || "([{\"'*_~/-–—".contains(c));
    let has_text = after.is_some_and(|c| !c.is_whitespace());
    if starts && has_text && !*is_open {
        let digits = rest.bytes().take_while(u8::is_ascii_digit).count();
        if quote == b'\'' && digits == 2 && !rest[2..].starts_with('\'') {
            return Some('’');
        }
        let [opening, _] = quotes.pair(quote)?;
        *is_open = true;
        return Some(opening);
    }
    if *is_open && before.is_some_and(|c| !c.is_whitespace()) {
        *is_open = false;
        return quotes.pair(quote).map(|[_, closing]| closing);
    }
    let plural = quote == b'\'' && matches!(before, Some('s' | 'x' | 'z'));
    plural.then_some('’')
}

/// The same for a text on its own, such as a title.
pub fn polish_text(text: &str, quotes: Quotes) -> String {
    polish(text, 0, text.len(), quotes, &mut Open::default()).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn en(text: &str) -> String {
        polish_text(text, Quotes::of("en"))
    }

    #[test]
    fn quotes_follow_the_words_around_them() {
        assert_eq!(en(r#"Say "hi" (or "bye")."#), "Say “hi” (or “bye”).");
        assert_eq!(en(r#"**"Bold"** and "*soft*""#), "**“Bold”** and “*soft*”");
        assert_eq!(
            en("It's the users' 'own' choice since '98"),
            "It’s the users’ ‘own’ choice since ’98"
        );
        assert_eq!(
            en("`x`'s and [a](b)'s are not '0' or '10'"),
            "`x`’s and [a](b)’s are not ‘0’ or ‘10’"
        );
        assert_eq!(en(r#""She said 'no'.""#), "“She said ‘no’.”");
    }

    #[test]
    fn measures_flags_and_paths_stay() {
        for text in [
            r#"a 5" pipe"#,
            "use --force",
            "a--b",
            "../../x",
            ".../x",
            "1.2.3",
            "...args",
            r#"a \" b"#,
            " \" ",
        ] {
            assert_eq!(en(text), text);
        }
        assert_eq!(en("Wait... now -- go"), "Wait… now – go");
    }

    #[test]
    fn languages_have_their_own_marks() {
        assert_eq!(polish_text(r#"Das "Haus""#, Quotes::of("de-AT")), "Das „Haus“");
        assert_eq!(polish_text(r#"L'eau "vive""#, Quotes::of("fr")), r#"L’eau "vive""#);
    }
}
