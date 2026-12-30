use unicode_normalization::UnicodeNormalization;

const MAX_CHARS: usize = 40;

const LONGEST_STOPWORD: usize = 5;

/// Common words that say nothing about a page. They count in titles and headings only.
/// `STOPWORDS` in theme/search-words.ts is the same list.
const STOPWORDS: [&str; 60] = [
    "a", "aan", "an", "and", "are", "as", "at", "be", "bij", "by", "can", "dat", "de", "deze", "een", "en", "for",
    "from", "has", "have", "het", "how", "i", "if", "in", "into", "is", "it", "its", "je", "naar", "niet", "not", "of",
    "on", "ook", "or", "our", "so", "that", "the", "their", "then", "there", "these", "this", "to", "van", "voor",
    "was", "we", "were", "what", "when", "will", "with", "wordt", "you", "your", "zijn",
];

/// Where the words with each first letter begin in the list.
const BY_LETTER: [u8; 27] = {
    let mut starts = [0; 27];
    let mut letter = 0;
    while letter < 27 {
        let mut i = 0;
        while i < STOPWORDS.len() && STOPWORDS[i].as_bytes()[0] < b'a' + letter as u8 {
            i += 1;
        }
        starts[letter] = i as u8;
        letter += 1;
    }
    starts
};

pub fn is_stopword(word: &str) -> bool {
    let first = word.bytes().next().unwrap_or_default();
    if word.len() > LONGEST_STOPWORD || !first.is_ascii_lowercase() {
        return false;
    }
    let letter = usize::from(first - b'a');
    let same = usize::from(BY_LETTER[letter])..usize::from(BY_LETTER[letter + 1]);
    STOPWORDS[same].contains(&word)
}

/// Calls `emit` for every word to index, in lower case and without accents, and whether it is part of a longer name.
///
/// `dimLamp` and `dim_lamp` give the whole name and its parts, `C++` and `C#` keep their symbols, `1.21` stays one
/// word, and text in scripts without spaces gives pairs of characters. `words` in theme/search-words.ts must agree.
pub fn words(text: &str, mut emit: impl FnMut(&str, bool)) {
    let mut scan = Scan::default();
    let mut rest = text;
    while let Some(other) = first_large(rest.as_bytes()) {
        let start = rest[..other].rfind(is_space).map_or(0, |at| at + 1);
        let end = rest[other..].find(is_space).map_or(rest.len(), |at| other + at);
        ascii_words(&rest[..start], &mut scan, &mut emit);
        unicode_words(&rest[start..end], &mut scan, &mut emit);
        rest = &rest[end..];
    }
    ascii_words(rest, &mut scan, &mut emit);
}

fn is_space(c: char) -> bool {
    c.is_ascii_whitespace()
}

/// Where the first character is that is not ASCII.
fn first_large(bytes: &[u8]) -> Option<usize> {
    const BLOCK: usize = 32;
    let (blocks, _) = bytes.as_chunks::<BLOCK>();
    let small = blocks.iter().take_while(|block| block.is_ascii()).count() * BLOCK;
    let rest = bytes[small..].iter().position(|byte| !byte.is_ascii())?;
    Some(small + rest)
}

const OTHER: u8 = 0;
const LOWER: u8 = 1;
const UPPER: u8 = 2;
const DIGIT: u8 = 3;

const KINDS: [u8; 256] = {
    let mut kinds = [OTHER; 256];
    let mut byte = 0;
    while byte < 128 {
        let c = byte as u8;
        if c.is_ascii_lowercase() {
            kinds[byte] = LOWER;
        } else if c.is_ascii_uppercase() {
            kinds[byte] = UPPER;
        } else if c.is_ascii_digit() {
            kinds[byte] = DIGIT;
        }
        byte += 1;
    }
    kinds
};

fn kind(byte: u8) -> u8 {
    KINDS[usize::from(byte)]
}

/// The same as `unicode_words` for the text that most pages consist of, without looking at characters one by one twice.
fn ascii_words(text: &str, scan: &mut Scan, emit: &mut impl FnMut(&str, bool)) {
    let bytes = text.as_bytes();
    let at = |i: usize| bytes.get(i).copied().unwrap_or(b' ');
    let skip = |from: usize, is: fn(u8) -> bool| {
        let rest = bytes.get(from..).unwrap_or_default();
        from + rest.iter().take_while(|byte| is(**byte)).count()
    };
    let mut i = 0;
    loop {
        i = skip(i, |byte| kind(byte) == OTHER);
        if i >= bytes.len() {
            return;
        }
        let start = i;
        i = skip(i, |byte| kind(byte) == LOWER);
        if kind(at(i)) == OTHER && !matches!(at(i), b'_' | b'+' | b'#') {
            if i - start > 1 || start == 0 || bytes[start - 1] != b'\'' {
                send(&text[start..i], false, emit);
            }
            continue;
        }
        scan.after_apostrophe = start > 0 && bytes[start - 1] == b'\'';
        i = start;
        loop {
            let (c, next) = (at(i), at(i + 1));
            if kind(c) == LOWER {
                let end = skip(i, |byte| kind(byte) == LOWER);
                scan.word.push_str(&text[i..end]);
                scan.last = char::from(bytes[end - 1]);
                i = end;
                continue;
            }
            if kind(c) != OTHER {
                scan.push(c as char, kind(c) == UPPER && kind(next) == LOWER);
            } else if c == b'_' && (next == b'_' || kind(next) != OTHER) {
                scan.cut();
            } else if c == b'.' && scan.last.is_ascii_digit() && kind(next) == DIGIT {
                scan.push('.', false);
            } else {
                break;
            }
            i += 1;
        }
        let symbol = match (at(i), at(i + 1)) {
            (b'#', _) => "#",
            (b'+', b'+') => "++",
            _ => "",
        };
        if !symbol.is_empty() && kind(at(i + symbol.len())) == OTHER {
            scan.symbol(symbol, emit);
        }
        i += symbol.len();
        scan.finish(emit);
    }
}

fn unicode_words(text: &str, scan: &mut Scan, emit: &mut impl FnMut(&str, bool)) {
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if is_unspaced(c) {
            scan.finish(emit);
            scan.pair(c, emit);
            continue;
        }
        scan.end_pairs(emit);
        if is_word(c) {
            let upper_then_lower = c.is_uppercase() && chars.peek().is_some_and(|n| n.is_lowercase());
            scan.push(c, upper_then_lower);
            continue;
        }
        if is_mark(c) {
            continue;
        }
        let next = chars.peek().copied();
        if c == '_' && !scan.word.is_empty() && next.is_some_and(|n| is_word(n) || n == '_') {
            scan.cut();
            continue;
        }
        if c == '.' && scan.last.is_numeric() && next.is_some_and(char::is_numeric) {
            scan.push(c, false);
            continue;
        }
        let symbol = match c {
            '#' => Some("#"),
            '+' if next == Some('+') => {
                chars.next();
                Some("++")
            }
            _ => None,
        };
        if let Some(symbol) = symbol.filter(|_| !scan.word.is_empty() && !chars.peek().is_some_and(|n| is_word(*n))) {
            scan.symbol(symbol, emit);
        }
        scan.finish(emit);
        scan.after_apostrophe = matches!(c, '\'' | '’');
    }
    scan.end_pairs(emit);
    scan.finish(emit);
}

pub fn fold(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars().filter(|c| !is_mark(*c)) {
        fold_into(c, &mut out);
    }
    out
}

#[derive(Default)]
struct Scan {
    word: String,
    cuts: Vec<usize>,
    last: char,
    after_apostrophe: bool,
    pair: Option<char>,
    buffer: String,
}

impl Scan {
    fn push(&mut self, c: char, upper_then_lower: bool) {
        let hump = c.is_uppercase() && (self.last.is_lowercase() || (self.last.is_uppercase() && upper_then_lower));
        if hump {
            self.cut();
        }
        fold_into(c, &mut self.word);
        self.last = c;
    }

    fn cut(&mut self) {
        if self.cuts.last() != Some(&self.word.len()) && !self.word.is_empty() {
            self.cuts.push(self.word.len());
        }
    }

    fn symbol(&mut self, symbol: &str, emit: &mut impl FnMut(&str, bool)) {
        self.buffer.clear();
        self.buffer.push_str(&self.word);
        self.buffer.push_str(symbol);
        send(&self.buffer, false, emit);
    }

    fn finish(&mut self, emit: &mut impl FnMut(&str, bool)) {
        if self.word.is_empty() {
            self.after_apostrophe = false;
            return;
        }
        if !(self.after_apostrophe && self.word.len() == 1) {
            send(&self.word, false, emit);
        }
        if !self.cuts.is_empty() {
            self.cuts.push(self.word.len());
            let mut start = 0;
            for end in &self.cuts {
                let part = &self.word[start..*end];
                if part.len() > 1 && part.len() < self.word.len() {
                    send(part, true, emit);
                }
                start = *end;
            }
            self.cuts.clear();
        }
        self.word.clear();
        self.last = '\0';
        self.after_apostrophe = false;
    }

    fn pair(&mut self, c: char, emit: &mut impl FnMut(&str, bool)) {
        if let Some(previous) = self.pair {
            self.buffer.clear();
            self.buffer.push(previous);
            self.buffer.push(c);
            emit(&self.buffer, false);
        }
        self.pair = Some(c);
    }

    /// The last character of a run is indexed alone, so that searching for one character finds it there too.
    fn end_pairs(&mut self, emit: &mut impl FnMut(&str, bool)) {
        if let Some(last) = self.pair.take() {
            emit(last.encode_utf8(&mut [0; 4]), false);
        }
    }
}

fn send(word: &str, part: bool, emit: &mut impl FnMut(&str, bool)) {
    let single_digit = word.len() == 1 && word.as_bytes()[0].is_ascii_digit();
    if single_digit || (word.len() > MAX_CHARS && word.chars().count() > MAX_CHARS) {
        return;
    }
    emit(word, part);
}

fn is_word(c: char) -> bool {
    c.is_alphanumeric()
}

fn is_mark(c: char) -> bool {
    ('\u{300}'..='\u{36F}').contains(&c)
}

fn is_unspaced(c: char) -> bool {
    c >= '\u{E00}'
        && matches!(c,
            '\u{E00}'..='\u{EFF}' | '\u{1000}'..='\u{109F}' | '\u{1780}'..='\u{17FF}' | '\u{3040}'..='\u{30FF}'
            | '\u{3400}'..='\u{4DBF}' | '\u{4E00}'..='\u{9FFF}' | '\u{F900}'..='\u{FAFF}' | '\u{20000}'..='\u{3FFFF}')
}

fn fold_into(c: char, out: &mut String) {
    if c.is_ascii() {
        out.push(c.to_ascii_lowercase());
        return;
    }
    for lower in c.to_lowercase().filter(|l| !is_mark(*l)) {
        match lower {
            'ß' => out.push_str("ss"),
            'æ' => out.push_str("ae"),
            'œ' => out.push_str("oe"),
            'ø' => out.push('o'),
            'ł' => out.push('l'),
            'đ' => out.push('d'),
            'ı' => out.push('i'),
            'ς' => out.push('σ'),
            _ if std::iter::once(lower).nfd().any(is_mark) => {
                out.extend(std::iter::once(lower).nfd().filter(|part| !is_mark(*part)));
            }
            _ => out.push(lower),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(text: &str) -> Vec<String> {
        let mut out = Vec::new();
        words(text, |word, _| out.push(word.to_string()));
        out
    }

    /// The same cases run against the browser's version in tests/unit/search-words.test.ts.
    #[test]
    fn agrees_with_the_shared_cases() {
        let cases: Vec<(String, Vec<String>)> =
            serde_json::from_str(include_str!("../../../../tests/support/search-words.json")).unwrap();
        for (text, expected) in cases {
            assert_eq!(list(&text), expected, "{text}");
        }
    }

    #[test]
    fn both_scanners_agree_on_ascii() {
        let alphabet = b"abAB12__..++##''- ";
        let mut seed = 7_u32;
        for _ in 0..20_000 {
            let mut chunk = String::new();
            for _ in 0..12 {
                seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                chunk.push(alphabet[(seed >> 16) as usize % alphabet.len()] as char);
            }
            let mut fast = Vec::new();
            ascii_words(&chunk, &mut Scan::default(), &mut |word, part| {
                fast.push((word.to_string(), part))
            });
            let mut slow = Vec::new();
            for word in chunk.split(' ') {
                unicode_words(word, &mut Scan::default(), &mut |word, part| {
                    slow.push((word.to_string(), part))
                });
            }
            assert_eq!(fast, slow, "{chunk}");
            let mut mixed = Vec::new();
            words(&format!("é{chunk} é {chunk}\né"), |word, _| {
                mixed.push(word.to_string())
            });
            let plain = slow.iter().map(|(word, _)| word.as_str());
            let after: Vec<&str> = mixed
                .iter()
                .map(String::as_str)
                .skip_while(|word| *word != "e")
                .collect();
            let around = ["e"].into_iter().chain(plain).chain(["e"]);
            assert!(after.ends_with(&around.collect::<Vec<_>>()), "{chunk}: {mixed:?}");
        }
    }

    #[test]
    fn stopwords_are_sorted() {
        assert_eq!(STOPWORDS.iter().map(|word| word.len()).max(), Some(LONGEST_STOPWORD));
        assert!(STOPWORDS.is_sorted());
        assert!(STOPWORDS.iter().all(|word| is_stopword(word)));
        assert!(is_stopword("the") && is_stopword("een") && !is_stopword("lamp"));
    }
}
