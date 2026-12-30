use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Error,
    Warning,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize)]
pub struct Diagnostic {
    pub level: Level,
    pub code: &'static str,
    pub message: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub file: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
    /// What `pancakemd check --fix` changes in the file. Only there when one answer is clear.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<Box<[Edit]>>,
}

/// A text to replace, on the line of the problem or another one.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize)]
pub struct Edit {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<u32>,
    pub find: String,
    pub replace: String,
}

impl Diagnostic {
    pub fn warning(code: &'static str, message: impl Into<String>) -> Self {
        Diagnostic {
            level: Level::Warning,
            code,
            message: message.into(),
            file: String::new(),
            line: None,
            hint: None,
            fix: None,
        }
    }

    pub fn error(code: &'static str, message: impl Into<String>) -> Self {
        Diagnostic {
            level: Level::Error,
            ..Diagnostic::warning(code, message)
        }
    }

    pub fn at(mut self, line: u32) -> Self {
        self.line = Some(line);
        self
    }

    pub fn file(mut self, file: &str) -> Self {
        self.file = file.to_string();
        self
    }

    pub fn hint(mut self, hint: impl Into<String>) -> Self {
        self.hint = Some(hint.into());
        self
    }

    pub fn fix(mut self, find: impl Into<String>, replace: impl Into<String>) -> Self {
        self.fix = Some(Box::new([Edit {
            line: None,
            find: find.into(),
            replace: replace.into(),
        }]));
        self
    }

    pub fn did_you_mean(mut self, suggestion: Option<impl AsRef<str>>) -> Self {
        if let Some(suggestion) = suggestion {
            self.hint = Some(format!("Did you mean {}?", suggestion.as_ref()));
        }
        self
    }

    pub fn text(&self) -> String {
        let mut out = self.message.clone();
        if let Some(hint) = &self.hint {
            out.push_str(". ");
            out.push_str(hint);
        }
        out
    }
}

pub fn closest<'a>(word: &str, candidates: impl IntoIterator<Item = &'a str>) -> Option<&'a str> {
    let mut distance = Distance::to(word);
    let limit = (distance.word.len() / 3).clamp(1, 4);
    let mut best: Option<(usize, &str)> = None;
    for candidate in candidates {
        let max = best.map_or(limit, |(distance, _)| distance.saturating_sub(1));
        let Some(distance) = distance.within(candidate, max) else {
            continue;
        };
        if distance == 0 {
            return Some(candidate);
        }
        best = Some((distance, candidate));
    }
    best.map(|(_, candidate)| candidate)
}

/// Whether a word can only be a misspelling of `meant`: one or two mistakes, no other number, and no other candidate
/// that is as close. `setup-v3` is as likely a page that has to be written as a mistake for `setup-v2`.
pub fn is_clear<'a>(word: &str, meant: &str, candidates: impl IntoIterator<Item = &'a str>) -> bool {
    let digits = |text: &str| text.chars().filter(char::is_ascii_digit).collect::<String>();
    let mut distance = Distance::to(word);
    let limit = if distance.word.len() < 5 { 1 } else { 2 };
    let Some(found) = distance.within(meant, limit) else {
        return false;
    };
    digits(word) == digits(meant)
        && !candidates
            .into_iter()
            .any(|other| other != meant && distance.within(other, found).is_some())
}

/// Counts the typing mistakes between one word and many others, without looking at the case of letters.
struct Distance {
    word: Vec<char>,
    letters: u64,
    other: Vec<char>,
    rows: [Vec<usize>; 3],
}

impl Distance {
    fn to(word: &str) -> Self {
        let word: Vec<char> = word.chars().flat_map(char::to_lowercase).collect();
        Distance {
            letters: letters(&word),
            word,
            other: Vec::new(),
            rows: Default::default(),
        }
    }

    fn within(&mut self, other: &str, max: usize) -> Option<usize> {
        let a = &self.word;
        if other.len() + max < a.len() || other.len() > (a.len() + max) * 4 {
            return None;
        }
        if other.is_ascii() && other.len() > a.len() + max {
            return None;
        }
        self.other.clear();
        self.other.extend(other.chars().flat_map(char::to_lowercase));
        let b = &self.other;
        let found = letters(b);
        let missing = (self.letters & !found)
            .count_ones()
            .max((found & !self.letters).count_ones());
        if a.len().abs_diff(b.len()) > max || missing as usize > max {
            return None;
        }
        let [before, previous, current] = &mut self.rows;
        before.clear();
        before.resize(b.len() + 1, 0);
        previous.clear();
        previous.extend(0..=b.len());
        for (i, ca) in a.iter().enumerate() {
            current.clear();
            current.push(i + 1);
            let mut least = i + 1;
            for (j, cb) in b.iter().enumerate() {
                let mut cost = (previous[j] + usize::from(ca != cb))
                    .min(previous[j + 1] + 1)
                    .min(current[j] + 1);
                if i > 0 && j > 0 && a[i - 1] == *cb && b[j - 1] == *ca {
                    cost = cost.min(before[j - 1] + 1);
                }
                least = least.min(cost);
                current.push(cost);
            }
            if least > max {
                return None;
            }
            std::mem::swap(before, previous);
            std::mem::swap(previous, current);
        }
        previous.last().copied().filter(|d| *d <= max)
    }
}

/// One bit for each letter that occurs. A letter that only one of two words has is at least one mistake.
fn letters(word: &[char]) -> u64 {
    word.iter().fold(0, |bits, c| bits | 1 << (u32::from(*c) % 64))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn suggests_near_matches_only() {
        assert_eq!(closest("titel", ["title", "order"]), Some("title"));
        assert_eq!(closest("setpu.md", ["setup.md", "start.md"]), Some("setup.md"));
        assert_eq!(closest("glossary", ["title", "order"]), None);
        assert_eq!(closest("Entry", ["entry"]), Some("entry"));
        assert_eq!(closest("", ["entry"]), None);
        assert_eq!(closest("ÜBERSICHT", ["übersihct"]), Some("übersihct"));
        assert_eq!(closest("abcdefghi", ["abcxyzghi", "abdcefgih"]), Some("abdcefgih"));
    }

    #[test]
    fn is_clear_only_without_another_answer() {
        assert!(is_clear("titel", "title", ["title", "order"]));
        assert!(is_clear("Setup", "setup", ["setup", "setups"]));
        assert!(!is_clear("card", "cards", ["cards", "cart"]));
        assert!(!is_clear("setup-v3", "setup-v2", ["setup-v2"]));
        assert!(!is_clear("installing", "install", ["install"]));
    }
}
