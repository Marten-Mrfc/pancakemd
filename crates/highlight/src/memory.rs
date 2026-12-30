//! Remembers lines. The rules that are open at the start of a line, and its text, decide its styles and the rules that
//! are open at its end. Documentation repeats many lines: imports, closing brackets, the same call in every example.

use std::hash::{Hash, Hasher};
use std::ops::Range;

use rustc_hash::{FxHashMap, FxHasher};

use crate::tokens::{Frame, Piece};

/// Enough for all code on most sites. After that it starts over, so that a server that runs all day stays small.
const MOST_LINES: usize = 10_000;

/// The state at the start of code, which is also the only place that is on the first line.
pub const START: u32 = 0;

struct Known {
    state: u32,
    text: Range<u32>,
    pieces: Range<u32>,
    next: u32,
}

/// Everything that was read in one language.
pub struct Memory {
    /// The rules that are open in each state.
    states: Vec<Vec<Frame>>,
    numbers: FxHashMap<u64, u32>,
    lines: FxHashMap<u64, Known>,
    texts: Vec<u8>,
    pieces: Vec<Piece>,
}

fn hash_of(value: impl Hash) -> u64 {
    let mut hasher = FxHasher::default();
    value.hash(&mut hasher);
    hasher.finish()
}

fn range(from: usize, to: usize) -> Range<u32> {
    let word = |place| u32::try_from(place).unwrap_or(u32::MAX);
    word(from)..word(to)
}

fn part<'m, T>(list: &'m [T], range: &Range<u32>) -> &'m [T] {
    list.get(range.start as usize..range.end as usize).unwrap_or_default()
}

impl Memory {
    pub fn new(start: Vec<Frame>) -> Self {
        Memory {
            states: vec![start],
            numbers: FxHashMap::default(),
            lines: FxHashMap::default(),
            texts: Vec::new(),
            pieces: Vec::new(),
        }
    }

    /// Must be called between two texts, because it can change what the numbers of states stand for.
    pub fn tidy(&mut self) {
        if self.lines.len() > MOST_LINES {
            let start = self.states.swap_remove(0);
            *self = Memory::new(start);
        }
    }

    pub fn state(&self, number: u32) -> &[Frame] {
        &self.states[number as usize]
    }

    /// The styles of a line and the state behind it, if it was read before.
    pub fn line(&self, state: u32, text: &str) -> Option<(&[Piece], u32)> {
        let known = self.lines.get(&hash_of((state, text)))?;
        let is_same = known.state == state && part(&self.texts, &known.text) == text.as_bytes();
        is_same.then(|| (part(&self.pieces, &known.pieces), known.next))
    }

    /// Keeps a line. Returns the number of the state behind it.
    pub fn keep(&mut self, state: u32, text: &str, pieces: &[Piece], stack: &[Frame]) -> u32 {
        let next = self.number(state, stack);
        let (text_start, piece_start) = (self.texts.len(), self.pieces.len());
        self.texts.extend_from_slice(text.as_bytes());
        self.pieces.extend_from_slice(pieces);
        let known = Known {
            state,
            text: range(text_start, self.texts.len()),
            pieces: range(piece_start, self.pieces.len()),
            next,
        };
        self.lines.insert(hash_of((state, text)), known);
        next
    }

    fn number(&mut self, before: u32, stack: &[Frame]) -> u32 {
        if before != START && self.state(before) == stack {
            return before;
        }
        let hash = hash_of(stack);
        if let Some(known) = self.numbers.get(&hash)
            && self.state(*known) == stack
        {
            return *known;
        }
        let number = u32::try_from(self.states.len()).unwrap_or(u32::MAX);
        self.states.push(stack.to_vec());
        self.numbers.insert(hash, number);
        number
    }
}
