//! Reads the selectors that say where a grammar adds patterns to another one.

use crate::store::test;
use crate::style::Questions;

/// `-1` goes before the patterns of the place itself, the others after them.
pub struct Injection {
    pub priority: i32,
    pub test: Vec<u32>,
}

struct Parser<'q> {
    tokens: Vec<String>,
    at: usize,
    questions: &'q mut Questions,
}

fn is_name_part(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | ':')
}

fn tokens(selector: &str) -> Vec<String> {
    let chars: Vec<char> = selector.chars().collect();
    let mut found = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        if matches!(chars[i], 'L' | 'R') && chars.get(i + 1) == Some(&':') {
            found.push(chars[i..i + 2].iter().collect());
            i += 2;
        } else if is_name_part(chars[i]) {
            let name: String = chars[i..]
                .iter()
                .take_while(|c| is_name_part(**c) || **c == '-')
                .collect();
            i += name.len();
            found.push(name);
        } else {
            if matches!(chars[i], ',' | '|' | '-' | '(' | ')') {
                found.push(chars[i].to_string());
            }
            i += 1;
        }
    }
    found
}

pub fn parse(selector: &str, questions: &mut Questions) -> Vec<Injection> {
    let mut parser = Parser {
        tokens: tokens(selector),
        at: 0,
        questions,
    };
    let mut found = Vec::new();
    while let Some(token) = parser.peek() {
        let priority = match token {
            "L:" => -1,
            "R:" => 1,
            _ => 0,
        };
        if priority != 0 {
            parser.at += 1;
        }
        let test = parser.all();
        found.push(Injection { priority, test });
        if parser.peek() != Some(",") {
            break;
        }
        parser.at += 1;
    }
    found
}

fn joined(parts: Vec<Vec<u32>>, kind: u32) -> Vec<u32> {
    let count = u32::try_from(parts.len()).unwrap_or_default();
    let mut test: Vec<u32> = parts.into_iter().flatten().collect();
    test.push(kind | count << 8);
    test
}

impl Parser<'_> {
    fn peek(&self) -> Option<&str> {
        self.tokens.get(self.at).map(String::as_str)
    }

    fn name(&mut self) -> Option<String> {
        let name = self.peek().filter(|token| token.contains(is_name_part))?.to_string();
        self.at += 1;
        Some(name)
    }

    fn operand(&mut self) -> Option<Vec<u32>> {
        match self.peek()? {
            "-" => {
                self.at += 1;
                let mut test = self.operand().unwrap_or_else(|| joined(Vec::new(), test::ALL));
                test.push(test::NOT);
                Some(test)
            }
            "(" => {
                self.at += 1;
                let test = self.any();
                if self.peek() == Some(")") {
                    self.at += 1;
                }
                Some(test)
            }
            _ => {
                let mut path = vec![self.name()?];
                while let Some(name) = self.name() {
                    path.push(name);
                }
                let bit = self.questions.bit(&path);
                Some(vec![test::BIT | u32::from(bit) << 8])
            }
        }
    }

    fn all(&mut self) -> Vec<u32> {
        let mut parts = Vec::new();
        while let Some(part) = self.operand() {
            parts.push(part);
        }
        joined(parts, test::ALL)
    }

    fn any(&mut self) -> Vec<u32> {
        let mut parts = vec![self.all()];
        while matches!(self.peek(), Some("|" | ",")) {
            while matches!(self.peek(), Some("|" | ",")) {
                self.at += 1;
            }
            parts.push(self.all());
        }
        joined(parts, test::ANY)
    }
}
