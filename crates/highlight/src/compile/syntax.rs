//! Reads the regular expressions of TextMate grammars, which follow the syntax of Oniguruma.

use regex_syntax::hir::{ClassUnicode, ClassUnicodeRange};

pub type Set = ClassUnicode;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Greed {
    Greedy,
    Lazy,
    Possessive,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Place {
    LineStart,
    LineEnd,
    TextStart,
    TextEnd,
    /// The end of the text, or before the line break that ends it.
    LastLineEnd,
    SearchStart,
    Edge,
    NoEdge,
}

#[derive(Debug, Clone)]
pub enum Node {
    Empty,
    Fail,
    One(Set),
    Seq(Vec<Node>),
    Alt(Vec<Node>),
    Repeat {
        body: Box<Node>,
        min: u32,
        max: Option<u32>,
        greed: Greed,
    },
    Group {
        index: u32,
        body: Box<Node>,
    },
    Look {
        ahead: bool,
        negative: bool,
        body: Box<Node>,
    },
    Atomic(Box<Node>),
    Place(Place),
    /// The text of one of these groups, the last one that took part.
    Back {
        groups: Vec<u32>,
        ignores_case: bool,
    },
    /// The text of a group in the pattern that began a rule, inside the pattern that ends it.
    Outer {
        group: u32,
        ignores_case: bool,
    },
    Call(u32),
    /// The match starts here.
    Keep,
    /// Any text without a match of the body in it.
    Absent(Box<Node>),
}

pub struct Pattern {
    pub root: Node,
    pub groups: u32,
}

#[derive(Clone, Copy, Default)]
struct Flags {
    ignore_case: bool,
    extended: bool,
    dot_all: bool,
    ascii: bool,
}

struct Reader<'p> {
    chars: Vec<char>,
    at: usize,
    source: &'p str,
    names: Vec<(String, u32)>,
    groups: u32,
    total: u32,
    /// Digits behind a backslash mean groups of the pattern that began the rule.
    outer: bool,
}

type Result<T> = std::result::Result<T, String>;

pub fn parse(source: &str, outer: bool) -> Result<Pattern> {
    let chars: Vec<char> = source.chars().collect();
    let (names, total) = groups_in(&chars);
    let mut reader = Reader {
        chars,
        at: 0,
        source,
        names,
        groups: 0,
        total,
        outer,
    };
    let root = reader.alternatives(Flags::default())?;
    if reader.at < reader.chars.len() {
        return Err(reader.problem("a bracket that was not opened"));
    }
    if reader.groups != reader.total {
        return Err(format!(
            "{} groups instead of {} in {source}",
            reader.groups, reader.total
        ));
    }
    Ok(Pattern {
        root,
        groups: reader.groups,
    })
}

/// The names and the number of groups, which a reference may need before the group itself is read.
fn groups_in(chars: &[char]) -> (Vec<(String, u32)>, u32) {
    let mut names = Vec::new();
    let mut count = 0;
    let mut depth = 0;
    let mut i = 0;
    while i < chars.len() {
        match chars[i] {
            '\\' => i += 1,
            '[' => {
                depth += 1;
                let rest = usize::from(chars.get(i + 1) == Some(&'^'));
                let is_letter = chars.get(i + 1 + rest) == Some(&']') && chars[i + 2 + rest..].contains(&']');
                i += rest + usize::from(is_letter);
            }
            ']' if depth > 0 => depth -= 1,
            '(' if depth == 0 => {
                let next = |n: usize| chars.get(i + n).copied().unwrap_or_default();
                let named = next(1) == '?' && (next(2) == '<' && !matches!(next(3), '=' | '!') || next(2) == '\'');
                if named {
                    let end = if next(2) == '<' { '>' } else { '\'' };
                    count += 1;
                    names.push((chars[i + 3..].iter().take_while(|c| **c != end).collect(), count));
                } else if next(1) != '?' {
                    count += 1;
                }
            }
            _ => {}
        }
        i += 1;
    }
    (names, count)
}

pub fn set(ranges: &[(char, char)]) -> Set {
    Set::new(ranges.iter().map(|(from, to)| ClassUnicodeRange::new(*from, *to)))
}

fn one(c: char) -> Set {
    set(&[(c, c)])
}

fn negated(mut set: Set) -> Set {
    set.negate();
    set
}

fn joined(sets: &[Set]) -> Set {
    let mut all = Set::empty();
    for set in sets {
        all.union(set);
    }
    all
}

/// A class of `regex-syntax` by its name between `\p{` and `}`.
fn unicode(name: &str) -> Option<Set> {
    let parsed = regex_syntax::parse(&format!("\\p{{{name}}}")).ok()?;
    match parsed.into_kind() {
        regex_syntax::hir::HirKind::Class(regex_syntax::hir::Class::Unicode(set)) => Some(set),
        _ => None,
    }
}

fn named(names: &[&str]) -> Set {
    joined(&names.iter().filter_map(|name| unicode(name)).collect::<Vec<_>>())
}

/// Classes that have the same name in `[[:name:]]` and `\p{name}`.
fn class(name: &str, ascii: bool) -> Option<Set> {
    let mut found = match name {
        "alpha" => named(&["Alphabetic"]),
        "alnum" => named(&["Alphabetic", "Nd"]),
        "ascii" => set(&[('\0', '\x7f')]),
        "blank" => named(&["Zs"]).tap(|s| s.union(&one('\t'))),
        "cntrl" => named(&["Cc", "Cf", "Cs", "Co", "Cn"]).tap(|s| s.intersect(&named(&["Cc"]))),
        "digit" => named(&["Nd"]),
        "graph" => negated(named(&["White_Space", "Cc", "Cn"])),
        "lower" => named(&["Lowercase"]),
        "print" => negated(named(&["Cc", "Cn"])).tap(|s| s.difference(&named(&["Zl", "Zp"]))),
        "punct" => named(&["P"]).tap(|s| s.union(&joined(&"$+<=>^`|~".chars().map(one).collect::<Vec<_>>()))),
        "space" => named(&["White_Space"]),
        "upper" => named(&["Uppercase"]),
        "xdigit" => hex(),
        "word" => named(&["L", "M", "Nd", "Pc"]),
        _ => return None,
    };
    if ascii {
        found.intersect(&set(&[('\0', '\x7f')]));
    }
    Some(found)
}

trait Tap: Sized {
    fn tap(mut self, change: impl FnOnce(&mut Self)) -> Self {
        change(&mut self);
        self
    }
}

impl Tap for Set {}

fn hex() -> Set {
    set(&[('0', '9'), ('a', 'f'), ('A', 'F')])
}

pub fn word() -> Set {
    class("word", false).unwrap_or_else(Set::empty)
}

fn property(name: &str) -> Option<Set> {
    let plain: String = name
        .chars()
        .filter(|c| !matches!(c, ' ' | '_' | '-'))
        .collect::<String>()
        .to_ascii_lowercase();
    match plain.as_str() {
        "any" => Some(everything()),
        "xids" => unicode("XID_Start"),
        "xidc" => unicode("XID_Continue"),
        "ids" => unicode("ID_Start"),
        "idc" => unicode("ID_Continue"),
        _ => class(&plain, false).or_else(|| unicode(name)),
    }
}

pub fn everything() -> Set {
    set(&[('\0', char::MAX)])
}

/// Both cases of every letter. The few letters outside ASCII that fold to one inside it stay out: nobody writes a
/// keyword with a Kelvin sign, and all other patterns would become slower.
fn both_cases(mut set: Set) -> Set {
    let folded = |ranges: &Set| {
        let mut folded = ranges.clone();
        let _ = folded.try_case_fold_simple();
        folded
    };
    let mut ascii = set.clone();
    ascii.intersect(&class("ascii", false).unwrap_or_else(Set::empty));
    let mut other = set.clone();
    other.difference(&ascii);
    let mut ascii = folded(&ascii);
    ascii.intersect(&class("ascii", false).unwrap_or_else(Set::empty));
    let mut other = folded(&other);
    other.difference(&class("ascii", false).unwrap_or_else(Set::empty));
    set.union(&ascii);
    set.union(&other);
    set
}

/// What stands for one item between square brackets.
enum Item {
    Char(char),
    Set(Set),
}

impl Reader<'_> {
    fn problem(&self, what: &str) -> String {
        format!("{what} at {} in {}", self.at, self.source)
    }

    fn peek(&self) -> Option<char> {
        self.chars.get(self.at).copied()
    }

    fn ahead(&self, n: usize) -> Option<char> {
        self.chars.get(self.at + n).copied()
    }

    fn take(&mut self, text: &str) -> bool {
        let found = text.chars().enumerate().all(|(i, c)| self.ahead(i) == Some(c));
        if found {
            self.at += text.chars().count();
        }
        found
    }

    fn next(&mut self) -> Result<char> {
        let c = self.peek().ok_or_else(|| self.problem("the pattern stops"))?;
        self.at += 1;
        Ok(c)
    }

    fn until(&mut self, end: char) -> Result<String> {
        let mut text = String::new();
        loop {
            match self.next()? {
                c if c == end => return Ok(text),
                c => text.push(c),
            }
        }
    }

    fn alternatives(&mut self, mut flags: Flags) -> Result<Node> {
        let mut found = Vec::new();
        loop {
            found.push(self.sequence(&mut flags)?);
            if !self.take("|") {
                break;
            }
        }
        Ok(match found.len() {
            1 => found.remove(0),
            _ => Node::Alt(found),
        })
    }

    fn sequence(&mut self, flags: &mut Flags) -> Result<Node> {
        let mut found: Vec<Node> = Vec::new();
        while let Some(c) = self.peek() {
            if matches!(c, '|' | ')') {
                break;
            }
            if flags.extended && c.is_whitespace() {
                self.at += 1;
                continue;
            }
            if flags.extended && c == '#' {
                while self.next().is_ok_and(|c| c != '\n') {}
                continue;
            }
            if self.take("(?#") {
                self.until(')')?;
                continue;
            }
            let atom = self.atom(flags)?;
            found.push(self.repeated(atom, *flags)?);
        }
        Ok(match found.len() {
            0 => Node::Empty,
            1 => found.remove(0),
            _ => Node::Seq(found),
        })
    }

    fn repeated(&mut self, mut atom: Node, flags: Flags) -> Result<Node> {
        loop {
            while flags.extended && self.peek().is_some_and(char::is_whitespace) {
                self.at += 1;
            }
            let Some(c) = self.peek() else { return Ok(atom) };
            let (mut min, mut max, is_interval) = match c {
                '*' => (0, None, false),
                '+' => (1, None, false),
                '?' => (0, Some(1), false),
                '{' => match self.interval() {
                    Some((min, max)) => (min, max, true),
                    None => return Ok(atom),
                },
                _ => return Ok(atom),
            };
            if !is_interval {
                self.at += 1;
            }
            let is_fixed = is_interval && max == Some(min);
            let is_swapped = max.is_some_and(|max| max < min);
            if is_swapped {
                (min, max) = (max.unwrap_or_default(), Some(min));
            }
            let greed = match self.peek() {
                _ if is_swapped => Greed::Possessive,
                Some('?') if !is_fixed => Greed::Lazy,
                Some('+') if !is_interval => Greed::Possessive,
                _ => Greed::Greedy,
            };
            if greed != Greed::Greedy && !is_swapped {
                self.at += 1;
            }
            atom = Node::Repeat {
                body: Box::new(atom),
                min,
                max,
                greed,
            };
        }
    }

    /// `{2}`, `{2,}`, `{,2}` or `{1,2}`. Anything else is a bracket in the text. `{2,1}` is the possessive `{1,2}`.
    fn interval(&mut self) -> Option<(u32, Option<u32>)> {
        let rest: String = self.chars[self.at + 1..].iter().take_while(|c| **c != '}').collect();
        self.chars.get(self.at + 1 + rest.chars().count())?;
        let number = |text: &str| text.parse::<u32>().ok();
        let is_number = |text: &str| text.chars().all(|c| c.is_ascii_digit());
        let (min, max) = match rest.split_once(',') {
            None => (number(&rest)?, Some(number(&rest)?)),
            Some(("", "")) => return None,
            Some((min, max)) if is_number(min) && is_number(max) => (number(min).unwrap_or(0), number(max)),
            Some(_) => return None,
        };
        self.at += rest.chars().count() + 2;
        Some((min, max))
    }

    fn atom(&mut self, flags: &mut Flags) -> Result<Node> {
        let c = self.next()?;
        Ok(match c {
            '(' => return self.group(flags),
            '[' => Node::One(self.brackets(*flags)?),
            '.' if flags.dot_all => Node::One(everything()),
            '.' => Node::One(negated(one('\n'))),
            '^' => Node::Place(Place::LineStart),
            '$' => Node::Place(Place::LineEnd),
            '\\' => return self.escape(*flags),
            c => self.literal(c, *flags),
        })
    }

    fn literal(&self, c: char, flags: Flags) -> Node {
        let set = one(c);
        Node::One(if flags.ignore_case { both_cases(set) } else { set })
    }

    fn group(&mut self, flags: &mut Flags) -> Result<Node> {
        let look = |ahead, negative| {
            move |body| Node::Look {
                ahead,
                negative,
                body: Box::new(body),
            }
        };
        if !self.take("?") {
            self.groups += 1;
            let index = self.groups;
            let body = Box::new(self.inside(*flags)?);
            return Ok(Node::Group { index, body });
        }
        if self.take(":") {
            return self.inside(*flags);
        }
        if self.take("=") {
            return self.inside(*flags).map(look(true, false));
        }
        if self.take("!") {
            return self.inside(*flags).map(look(true, true));
        }
        if self.take("<=") {
            return self.inside(*flags).map(look(false, false));
        }
        if self.take("<!") {
            return self.inside(*flags).map(look(false, true));
        }
        if self.take(">") {
            return Ok(Node::Atomic(Box::new(self.inside(*flags)?)));
        }
        if self.take("~") {
            return Ok(Node::Absent(Box::new(self.inside(*flags)?)));
        }
        if matches!(self.peek(), Some('<' | '\'')) {
            let end = if self.next()? == '<' { '>' } else { '\'' };
            self.until(end)?;
            self.groups += 1;
            let index = self.groups;
            let body = Box::new(self.inside(*flags)?);
            return Ok(Node::Group { index, body });
        }
        let mut changed = *flags;
        let mut on = true;
        loop {
            match self.next()? {
                '-' => on = false,
                'i' => changed.ignore_case = on,
                'x' => changed.extended = on,
                'm' => changed.dot_all = on,
                'W' | 'D' | 'S' | 'P' => changed.ascii = on,
                ':' => return self.inside(changed),
                ')' => return self.alternatives(changed),
                _ => return Err(self.problem("an unknown group")),
            }
        }
    }

    fn inside(&mut self, flags: Flags) -> Result<Node> {
        let body = self.alternatives(flags)?;
        if !self.take(")") {
            return Err(self.problem("a bracket that is not closed"));
        }
        Ok(body)
    }

    fn escape(&mut self, flags: Flags) -> Result<Node> {
        let c = self.next()?;
        let place = match c {
            'A' => Some(Place::TextStart),
            'z' => Some(Place::TextEnd),
            'Z' => Some(Place::LastLineEnd),
            'G' => Some(Place::SearchStart),
            'b' => Some(Place::Edge),
            'B' => Some(Place::NoEdge),
            _ => None,
        };
        if let Some(place) = place {
            return Ok(Node::Place(place));
        }
        match c {
            'K' => return Ok(Node::Keep),
            'O' => return Ok(Node::One(everything())),
            'N' => return Ok(Node::One(negated(one('\n')))),
            'R' => {
                let breaks = set(&[('\n', '\r'), ('\u{85}', '\u{85}'), ('\u{2028}', '\u{2029}')]);
                let pair = Node::Seq(vec![Node::One(one('\r')), Node::One(one('\n'))]);
                return Ok(Node::Atomic(Box::new(Node::Alt(vec![pair, Node::One(breaks)]))));
            }
            'X' => {
                let mark = Node::Repeat {
                    body: Box::new(Node::One(named(&["M"]))),
                    min: 0,
                    max: None,
                    greed: Greed::Possessive,
                };
                return Ok(Node::Seq(vec![Node::One(everything()), mark]));
            }
            'k' if self.take("<") => return self.reference(flags, false),
            'g' if self.take("<") => return self.reference(flags, true),
            '0'..='9' if self.outer || c != '0' => {
                let digits: String = self.chars[self.at - 1..]
                    .iter()
                    .take_while(|c| c.is_ascii_digit())
                    .collect();
                let number: u32 = digits.parse().map_err(|_| self.problem("a large number"))?;
                if self.outer {
                    self.at += digits.len() - 1;
                    return Ok(Node::Outer {
                        group: number,
                        ignores_case: flags.ignore_case,
                    });
                }
                if number <= 9 || number <= self.total {
                    self.at += digits.len() - 1;
                    return Ok(Node::Back {
                        groups: vec![number],
                        ignores_case: flags.ignore_case,
                    });
                }
            }
            _ => {}
        }
        self.at -= 1;
        Ok(match self.escaped(flags)? {
            Item::Char(c) => self.literal(c, flags),
            Item::Set(set) => Node::One(if flags.ignore_case { both_cases(set) } else { set }),
        })
    }

    fn reference(&mut self, flags: Flags, is_call: bool) -> Result<Node> {
        let name = self.until('>')?;
        let groups: Vec<u32> = match name.parse::<i64>() {
            Ok(number) if number < 0 => {
                vec![u32::try_from(i64::from(self.groups) + 1 + number).map_err(|_| self.problem("a wrong number"))?]
            }
            Ok(number) if name.starts_with('+') => {
                vec![u32::try_from(i64::from(self.groups) + number).map_err(|_| self.problem("a wrong number"))?]
            }
            Ok(number) => vec![u32::try_from(number).map_err(|_| self.problem("a wrong number"))?],
            Err(_) => self
                .names
                .iter()
                .filter(|(known, _)| *known == name)
                .map(|(_, index)| *index)
                .collect(),
        };
        match (groups.as_slice(), is_call) {
            ([], _) => Err(self.problem("a group that does not exist")),
            ([group, ..], true) if *group > self.total => Err(self.problem("a call of a group that does not exist")),
            ([group, ..], true) => Ok(Node::Call(*group)),
            (_, false) => Ok(Node::Back {
                groups,
                ignores_case: flags.ignore_case,
            }),
        }
    }

    /// An escape that means the same inside and outside brackets.
    fn escaped(&mut self, flags: Flags) -> Result<Item> {
        let c = self.next()?;
        let class = |name: &str| class(name, flags.ascii).unwrap_or_else(Set::empty);
        Ok(match c {
            'w' => Item::Set(class("word")),
            'W' => Item::Set(negated(class("word"))),
            'd' => Item::Set(class("digit")),
            'D' => Item::Set(negated(class("digit"))),
            's' => Item::Set(class("space")),
            'S' => Item::Set(negated(class("space"))),
            'h' => Item::Set(hex()),
            'H' => Item::Set(negated(hex())),
            'p' | 'P' if self.take("{") => {
                let name = self.until('}')?;
                let (name, inverse) = match name.strip_prefix('^') {
                    Some(name) => (name.to_string(), true),
                    None => (name, false),
                };
                let set = property(&name).ok_or_else(|| self.problem("an unknown class"))?;
                Item::Set(if inverse == (c == 'P') { set } else { negated(set) })
            }
            't' => Item::Char('\t'),
            'n' => Item::Char('\n'),
            'r' => Item::Char('\r'),
            'f' => Item::Char('\x0c'),
            'v' => Item::Char('\x0b'),
            'a' => Item::Char('\x07'),
            'e' => Item::Char('\x1b'),
            'x' if self.take("{") => {
                let code = self.until('}')?;
                Item::Char(self.code(code.trim(), 16)?)
            }
            'x' => {
                let code = self.digits(2, 16);
                Item::Char(self.code(if code.is_empty() { "0" } else { &code }, 16)?)
            }
            'u' => {
                let code = self.digits(4, 16);
                Item::Char(self.code(&code, 16)?)
            }
            '0'..='7' => {
                self.at -= 1;
                let code = self.digits(3, 8);
                Item::Char(self.code(&code, 8)?)
            }
            'c' => {
                let letter = self.next()?;
                Item::Char(char::from(u8::try_from(u32::from(letter) & 0x1f).unwrap_or_default()))
            }
            c => Item::Char(c),
        })
    }

    fn digits(&mut self, most: usize, radix: u32) -> String {
        let digits: String = self.chars[self.at..]
            .iter()
            .take(most)
            .take_while(|c| c.is_digit(radix))
            .collect();
        self.at += digits.len();
        digits
    }

    /// Halves of a surrogate pair cannot occur in text, so any other rare letter will do.
    fn code(&self, digits: &str, radix: u32) -> Result<char> {
        let code = u32::from_str_radix(digits, radix).map_err(|_| self.problem("a wrong code"))?;
        Ok(char::from_u32(code).unwrap_or('\u{fdd0}'))
    }

    /// The set between square brackets, read from behind the first one.
    fn brackets(&mut self, flags: Flags) -> Result<Set> {
        let is_negated = self.take("^");
        let mut before: Option<Set> = None;
        let mut current = Set::empty();
        let mut last: Option<char> = None;
        let mut is_first = true;
        loop {
            let start = self.at;
            let c = self.next()?;
            let item = match c {
                ']' if is_first && self.chars[self.at..].contains(&']') => Item::Char(']'),
                ']' => break,
                '[' if self.peek() == Some(':') => match self.posix(flags) {
                    Some(set) => Item::Set(set),
                    None => Item::Set(self.brackets(flags)?),
                },
                '[' => Item::Set(self.brackets(flags)?),
                '&' if self.take("&") => {
                    if let Some(before) = &before {
                        current.intersect(before);
                    }
                    before = Some(std::mem::replace(&mut current, Set::empty()));
                    last = None;
                    is_first = false;
                    continue;
                }
                '-' if last.is_some() && !matches!(self.peek(), Some(']') | None) => {
                    let from = last.take().unwrap_or_default();
                    let mark = self.at;
                    match self.range_end(flags)? {
                        Some(to) if from <= to => {
                            current.union(&set(&[(from, to)]));
                            continue;
                        }
                        Some(_) => return Err(self.problem("an empty range")),
                        None => {
                            self.at = mark;
                            Item::Char('-')
                        }
                    }
                }
                '\\' if self.peek() == Some('b') => {
                    self.at += 1;
                    Item::Char('\x08')
                }
                '\\' if matches!(self.peek(), Some('R' | 'X' | 'N' | 'O' | 'K')) => Item::Char(self.next()?),
                '\\' => self.escaped(flags)?,
                c => Item::Char(c),
            };
            debug_assert!(self.at > start);
            is_first = false;
            match item {
                Item::Char(c) => {
                    current.union(&one(c));
                    last = Some(c);
                }
                Item::Set(set) => {
                    current.union(&set);
                    last = None;
                }
            }
        }
        if let Some(before) = &before {
            current.intersect(before);
        }
        if flags.ignore_case {
            current = both_cases(current);
        }
        Ok(if is_negated { negated(current) } else { current })
    }

    /// The last letter of a range. None when a class follows the dash, which then is just a dash.
    fn range_end(&mut self, flags: Flags) -> Result<Option<char>> {
        Ok(match self.next()? {
            '[' => None,
            '\\' if self.peek() == Some('b') => {
                self.at += 1;
                Some('\x08')
            }
            '\\' => match self.escaped(flags)? {
                Item::Char(c) => Some(c),
                Item::Set(_) => None,
            },
            c => Some(c),
        })
    }

    /// `[:name:]`, read from behind its bracket.
    fn posix(&mut self, flags: Flags) -> Option<Set> {
        let rest: String = self.chars[self.at + 1..].iter().take(20).collect();
        let (name, _) = rest.split_once(":]")?;
        let plain = name.strip_prefix('^').unwrap_or(name);
        let set = class(plain, flags.ascii)?;
        self.at += name.chars().count() + 3;
        Some(if plain == name { set } else { negated(set) })
    }
}
