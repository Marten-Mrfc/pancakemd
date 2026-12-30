//! The compiled grammars as they are stored: lists of numbers that are used as they are.

use std::io::Read;
use std::sync::OnceLock;

use flate2::read::ZlibDecoder;

use crate::context::Context;
use crate::matcher::Tables;
use crate::op::NO;
#[cfg(feature = "compile")]
use crate::style::bits_of;
use crate::style::{Effect, NO_ROLE, Style, set_bit};

/// Changes with every change to the layout below or to the instructions.
pub const VERSION: u32 = 1;

/// A rule is its number in the grammar, with the number of the grammar in the high half.
pub const RULE_BITS: u32 = 16;
/// Stands for all rules of the grammar that the code is in, whichever that is.
pub const BASE: u32 = u32::MAX;

/// Places of the parts of a grammar in its list, in this order at the start of the list.
pub mod part {
    pub const RULES: usize = 0;
    pub const PROGRAMS: usize = 1;
    pub const SETS: usize = 2;
    pub const MASKS: usize = 3;
    pub const CODE: usize = 4;
    /// Lists that rules point into: names, captures, patterns and groups.
    pub const LISTS: usize = 5;
    /// Texts of names that depend on the code.
    pub const TEXTS: usize = 6;
    pub const INJECTIONS: usize = 7;
    pub const COUNT: usize = 8;
}

/// Words of a rule.
pub mod rule {
    pub const KIND: usize = 0;
    pub const NAME: usize = 1;
    pub const CONTENT: usize = 2;
    pub const BEGIN: usize = 3;
    pub const END: usize = 4;
    pub const BEGIN_CAPTURES: usize = 5;
    pub const END_CAPTURES: usize = 6;
    pub const PATTERNS: usize = 7;
    /// Slots of the groups in the first pattern whose texts the last one needs.
    pub const OUTER: usize = 8;
    pub const SIZE: usize = 9;

    pub const KINDS: u32 = 0xff;
    pub const LIST: u32 = 0;
    pub const MATCH: u32 = 1;
    pub const BEGIN_END: u32 = 2;
    pub const BEGIN_WHILE: u32 = 3;
    /// The pattern that ends the rule is tried after the others.
    pub const END_LAST: u32 = 1 << 8;
    /// What can come next depends on the grammar that the code is in.
    pub const USES_BASE: u32 = 1 << 9;
}

/// Words of a program: where its code is and how long, its slots, and masks for bytes around a place: before it, at it,
/// after that, and the first one that is solid or a sign, see `Line`.
pub mod program {
    pub const START: usize = 0;
    pub const LENGTH: usize = 1;
    pub const SLOTS: usize = 2;
    pub const BEFORE: usize = 3;
    pub const AT: usize = 4;
    pub const NEXT: usize = 5;
    pub const SOLID: usize = 6;
    pub const SIGN: usize = 7;
    /// A mask of which at least one byte is in every text that the pattern matches.
    pub const NEED: usize = 8;
    pub const SIZE: usize = 9;
    /// Beside the number of slots: the pattern only matches where the search starts.
    pub const AT_START: u32 = 1 << 16;
}

/// Words of an effect. The first has the role, the font and how many words follow; each of those starts with its kind.
pub mod effect {
    pub const SETS: u8 = 0;
    pub const CHAIN: u8 = 1;
    pub const CHOICE: u8 = 2;
    /// Instead of the first word: the name depends on the code. Then the place and the length of its text.
    pub const DYNAMIC: u32 = u32::MAX;
}

/// Steps of the test whether an injection applies, from a stack of answers.
pub mod test {
    pub const BIT: u32 = 0;
    pub const NOT: u32 = 1;
    /// Operand: how many answers to join.
    pub const ALL: u32 = 2;
    pub const ANY: u32 = 3;
}

pub struct Grammar {
    words: &'static [u32],
    tables: Tables<'static>,
    parts: [usize; part::COUNT + 1],
    contexts: Vec<OnceLock<Box<Context>>>,
    /// For the pattern that each line of a rule must have, by the rule.
    line_contexts: Vec<OnceLock<Box<Context>>>,
}

pub fn unpack(packed: &[u8], size: usize) -> Vec<u32> {
    let mut bytes = Vec::with_capacity(size);
    let read = ZlibDecoder::new(packed).read_to_end(&mut bytes);
    debug_assert!(read.is_ok_and(|read| read == size));
    bytes
        .as_chunks()
        .0
        .iter()
        .map(|word| u32::from_le_bytes(*word))
        .collect()
}

impl Grammar {
    /// A grammar stays until the program ends.
    pub fn new(words: Vec<u32>, letters: &'static [u32]) -> Self {
        let words: &'static [u32] = words.leak();
        let mut parts = [words.len(); part::COUNT + 1];
        for (place, start) in parts.iter_mut().zip(&words[..part::COUNT]) {
            *place = *start as usize;
        }
        let rules = (parts[part::RULES + 1] - parts[part::RULES]) / rule::SIZE;
        let part = |part: usize| &words[parts[part]..parts[part + 1]];
        Grammar {
            words,
            tables: Tables {
                sets: part(part::SETS),
                masks: part(part::MASKS),
                letters,
            },
            parts,
            contexts: (0..rules).map(|_| OnceLock::new()).collect(),
            line_contexts: (0..rules).map(|_| OnceLock::new()).collect(),
        }
    }

    fn part(&self, part: usize) -> &[u32] {
        &self.words[self.parts[part]..self.parts[part + 1]]
    }

    pub fn rule(&self, number: usize) -> &[u32] {
        let start = self.parts[part::RULES] + number * rule::SIZE;
        &self.words[start..start + rule::SIZE]
    }

    pub fn context(&self, number: usize) -> &OnceLock<Box<Context>> {
        &self.contexts[number]
    }

    pub fn line_context(&self, number: usize, make: impl FnOnce() -> Context) -> &Context {
        self.line_contexts[number].get_or_init(|| Box::new(make()))
    }

    /// A list that starts with its length. The entries have a fixed number of words.
    pub fn list(&self, place: u32, size: usize) -> std::slice::ChunksExact<'_, u32> {
        if place == NO {
            return [].chunks_exact(size);
        }
        let start = self.parts[part::LISTS] + place as usize;
        let count = self.words[start] as usize;
        self.words[start + 1..start + 1 + count * size].chunks_exact(size)
    }

    pub fn program_words(&self, number: u32) -> &[u32] {
        let start = self.parts[part::PROGRAMS] + number as usize * program::SIZE;
        &self.words[start..start + program::SIZE]
    }

    pub fn mask(&self, number: u32) -> &[u32; 5] {
        &self.tables.masks.as_chunks().0[number as usize]
    }

    pub fn code(&self, program: &[u32]) -> &'static [u32] {
        let start = self.parts[part::CODE] + program[program::START] as usize;
        &self.words[start..start + program[program::LENGTH] as usize]
    }

    pub fn tables(&self) -> &Tables<'static> {
        &self.tables
    }

    /// Priority, rule and test of every injection.
    pub fn injections(&self) -> Vec<(i32, u32, &[u32])> {
        let mut words = self.part(part::INJECTIONS);
        let mut found = Vec::new();
        while let [priority, rule, size, rest @ ..] = words {
            let (test, rest) = rest.split_at(*size as usize);
            found.push((priority.cast_signed(), *rule, test));
            words = rest;
        }
        found
    }

    /// The style inside a name, which can stand for several scopes. `dynamic` answers for names that depend on the code.
    pub fn enter(&self, place: u32, style: Style, mut dynamic: impl FnMut(&str, Style) -> Style) -> Style {
        if place == NO {
            return style;
        }
        let start = self.parts[part::LISTS] + place as usize;
        let count = self.words[start];
        let mut words = &self.words[start + 1..];
        let mut style = style;
        for _ in 0..count {
            if words[0] == effect::DYNAMIC {
                style = dynamic(&self.text(words[1], words[2]), style);
                words = &words[3..];
                continue;
            }
            let [role, font, more, _] = words[0].to_le_bytes();
            let more = usize::from(more);
            if more == 0 {
                style.role = if role == NO_ROLE { style.role } else { role };
                style.font = if font == NO_ROLE { style.font } else { font };
            } else {
                style = read_effect(&words[..=more]).on(style);
            }
            words = &words[1 + more..];
        }
        style
    }

    fn text(&self, place: u32, size: u32) -> String {
        let bytes = self.part(part::TEXTS)[place as usize..]
            .iter()
            .flat_map(|word| word.to_le_bytes());
        String::from_utf8_lossy(&bytes.take(size as usize).collect::<Vec<_>>()).into_owned()
    }
}

#[cfg(feature = "compile")]
pub fn effect_words(effect: &Effect) -> Vec<u32> {
    let more = [
        bits_of(effect.seen)
            .map(|bit| [effect::SETS, bit, 0, 0])
            .collect::<Vec<_>>(),
        effect
            .chain
            .iter()
            .map(|(need, gain)| [effect::CHAIN, *need, *gain, 0])
            .collect(),
        effect
            .choices
            .iter()
            .map(|(need, role, font)| [effect::CHOICE, *need, *role, *font])
            .collect(),
    ]
    .concat();
    let count = u8::try_from(more.len()).unwrap_or(u8::MAX);
    let first = [effect.role, effect.font, count, 0];
    std::iter::once(first).chain(more).map(u32::from_le_bytes).collect()
}

fn read_effect(words: &[u32]) -> Effect {
    let [role, font, ..] = words[0].to_le_bytes();
    let mut effect = Effect {
        role,
        font,
        ..Effect::default()
    };
    for word in &words[1..] {
        match word.to_le_bytes() {
            [effect::SETS, bit, ..] => set_bit(&mut effect.seen, bit),
            [effect::CHAIN, need, gain, _] => effect.chain.push((need, gain)),
            [effect::CHOICE, need, role, font] => effect.choices.push((need, role, font)),
            _ => {}
        }
    }
    effect
}
