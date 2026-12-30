//! What can come next inside a rule: its patterns, with a table that rules most of them out by three bytes.

use crate::grammar;
use crate::matcher::{Line, Matcher, OTHER, Program, Start, Tables};
use crate::op::NO;
use crate::store::{BASE, RULE_BITS, program, rule};

const CLASSES: usize = 130;
const TABLES: [usize; 5] = [
    program::BEFORE,
    program::AT,
    program::NEXT,
    program::SOLID,
    program::SIGN,
];

/// Classes in groups of eight.
const GROUPS: usize = CLASSES.div_ceil(8);
const NO_CLASSES: [u32; 5] = [0; 5];

/// The pattern that ends the rule we are in.
pub const END: u32 = u32::MAX;

#[derive(Clone, Copy)]
struct Entry {
    /// A rule with its grammar, or `END`.
    rule: u32,
    /// The grammar of its pattern, and the number of the pattern there.
    own: u32,
    program: u32,
}

/// What is needed to try a pattern.
struct Trial {
    rule: u32,
    slots: u32,
    code: &'static [u32],
    tables: &'static Tables<'static>,
    /// Classes of which one must be on the line.
    need: [u64; 3],
}

pub struct Context {
    trials: Vec<Trial>,
    /// Words of 64 patterns for each class of a byte: the one before a place, at it, after that, the next solid one and
    /// the next sign.
    tables: Vec<u64>,
    width: usize,
    /// The patterns that can match behind the place where the search starts.
    later: Vec<u64>,
}

/// A match: the place of its pattern in the context. The matcher holds its groups.
pub struct Found {
    pub rule: u32,
    pub start: usize,
    pub end: usize,
}

/// Rules that are added to the patterns of another one: those that go before them, then those behind them.
#[derive(Default, Clone, PartialEq, Eq, Hash)]
pub struct Added {
    pub before: Vec<u32>,
    pub behind: Vec<u32>,
}

impl Context {
    /// The patterns of a rule and the one that ends it.
    pub fn of(rule_number: u32, base: u32, added: &Added) -> Self {
        let (own, number) = split(rule_number);
        let words = grammar(own).rule(number);
        let mut entries = Vec::new();
        for rule in &added.before {
            collect_one(*rule, base, &mut entries, &mut Vec::new());
        }
        let end = (words[rule::KIND] & rule::KINDS == rule::BEGIN_END && words[rule::END] != NO).then(|| Entry {
            rule: END,
            own,
            program: words[rule::END],
        });
        let is_last = words[rule::KIND] & rule::END_LAST != 0;
        entries.extend(end.filter(|_| !is_last));
        collect(own, words[rule::PATTERNS], base, &mut entries, &mut Vec::new());
        entries.extend(end.filter(|_| is_last));
        for rule in &added.behind {
            collect_one(*rule, base, &mut entries, &mut Vec::new());
        }
        Self::with(&entries)
    }

    /// Only the pattern that must match at the start of each line inside a rule.
    pub fn of_while(rule_number: u32) -> Self {
        let (own, number) = split(rule_number);
        Self::with(&[Entry {
            rule: END,
            own,
            program: grammar(own).rule(number)[rule::END],
        }])
    }

    fn with(entries: &[Entry]) -> Self {
        let width = entries.len().div_ceil(64).max(1);
        let mut tables = vec![0; TABLES.len() * CLASSES * width];
        let mut later = vec![0; width];
        let mut trials = Vec::with_capacity(entries.len());
        for (place, entries) in entries.chunks(64).enumerate() {
            let mut rows = [[[0; 8]; GROUPS * 8]; TABLES.len()];
            for (eight, entries) in entries.chunks(8).enumerate() {
                let mut views = [[NO_CLASSES; 8]; TABLES.len()];
                for (i, entry) in entries.iter().enumerate() {
                    let own = grammar(entry.own);
                    let words = own.program_words(entry.program);
                    for (views, part) in views.iter_mut().zip(TABLES) {
                        views[i] = *own.mask(words[part]);
                    }
                    if words[program::SLOTS] & program::AT_START == 0 {
                        later[place] |= 1 << (eight * 8 + i);
                    }
                    trials.push(Trial {
                        rule: entry.rule,
                        slots: words[program::SLOTS] & 0xffff,
                        code: own.code(words),
                        tables: own.tables(),
                        need: pairs(own.mask(words[program::NEED])),
                    });
                }
                for (rows, views) in rows.iter_mut().zip(&views) {
                    turn(views, rows, eight);
                }
            }
            for (table, rows) in tables.chunks_exact_mut(CLASSES * width).zip(&rows) {
                for (words, row) in table.chunks_exact_mut(width).zip(rows) {
                    words[place] = u64::from_le_bytes(*row);
                }
            }
        }
        Context {
            trials,
            tables,
            width,
            later,
        }
    }

    /// Finds the first place where a pattern matches, and there the first pattern that does.
    pub fn search(
        &self,
        matcher: &mut Matcher,
        line: Line,
        from: usize,
        start: Start,
        outer: &[String],
    ) -> Option<Found> {
        let width = self.width;
        let row = |table: usize, class: u8, i: usize| self.tables[(table * CLASSES + usize::from(class)) * width + i];
        for place in from..=line.text.len() {
            let classes = &line.classes.bytes[place..place + 3];
            for i in 0..width {
                let mut left = row(0, classes[0], i) & row(1, classes[1], i) & row(2, classes[2], i);
                if left == 0 {
                    continue;
                }
                left &= row(3, line.solid(place), i) & row(4, line.sign(place), i);
                if place != from {
                    left &= self.later[i];
                    if classes[1] == OTHER && line.text[place] & 0xc0 == 0x80 {
                        break;
                    }
                }
                while left != 0 {
                    let trial = &self.trials[i * 64 + left.trailing_zeros() as usize];
                    left &= left - 1;
                    let present = &line.classes.present;
                    if (0..3).all(|i| trial.need[i] & present[i] == 0) {
                        continue;
                    }
                    let program = Program {
                        code: trial.code,
                        tables: trial.tables,
                        slots: trial.slots as usize,
                    };
                    if matcher.matches(&program, line, place, start, outer) {
                        return Some(Found {
                            rule: trial.rule,
                            start: matcher.slots[0] as usize,
                            end: matcher.slots[1] as usize,
                        });
                    }
                }
            }
        }
        None
    }
}

fn pairs(mask: &[u32; 5]) -> [u64; 3] {
    let pair = |low: u32, high: u32| u64::from(low) | u64::from(high) << 32;
    [pair(mask[0], mask[1]), pair(mask[2], mask[3]), pair(mask[4], 0)]
}

/// Eight patterns come with the classes of each, and the table wants the patterns of each class. So the bits are turned
/// around, eight by eight.
fn turn(views: &[[u32; 5]; 8], rows: &mut [[u8; 8]; GROUPS * 8], eight: usize) {
    for (group, rows) in rows.as_chunks_mut::<8>().0.iter_mut().enumerate() {
        let mut block = 0;
        for (i, view) in views.iter().enumerate() {
            block |= u64::from(view[group / 4] >> (group % 4 * 8) & 0xff) << (i * 8);
        }
        let swap = |block: u64, by: u32, mask: u64| {
            let other = (block ^ (block >> by)) & mask;
            block ^ other ^ (other << by)
        };
        let block = swap(block, 7, 0x00aa_00aa_00aa_00aa);
        let block = swap(block, 14, 0x0000_cccc_0000_cccc);
        let block = swap(block, 28, 0x0000_0000_f0f0_f0f0);
        for (row, patterns) in rows.iter_mut().zip(block.to_le_bytes()) {
            row[eight] = patterns;
        }
    }
}

pub fn split(rule: u32) -> (u32, usize) {
    (rule >> RULE_BITS, (rule & ((1 << RULE_BITS) - 1)) as usize)
}

fn collect(own: u32, patterns: u32, base: u32, entries: &mut Vec<Entry>, seen: &mut Vec<u32>) {
    for pattern in grammar(own).list(patterns, 1) {
        let pattern = if pattern[0] == BASE {
            base << RULE_BITS
        } else {
            pattern[0]
        };
        collect_one(pattern, base, entries, seen);
    }
}

fn collect_one(pattern: u32, base: u32, entries: &mut Vec<Entry>, seen: &mut Vec<u32>) {
    if seen.contains(&pattern) {
        return;
    }
    seen.push(pattern);
    let (own, number) = split(pattern);
    let words = grammar(own).rule(number);
    if words[rule::KIND] & rule::KINDS == rule::LIST {
        collect(own, words[rule::PATTERNS], base, entries, seen);
        return;
    }
    entries.push(Entry {
        rule: pattern,
        own,
        program: words[rule::BEGIN],
    });
}
