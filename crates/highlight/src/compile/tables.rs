//! Sets, masks and programs that several patterns share.

use std::collections::HashMap;

use super::syntax::Set;
use super::view::{Mask, is_everything};

/// Letters outside ASCII of every set in all grammars. Most sets have one of a few large lists of them.
#[derive(Default)]
pub struct Letters {
    lists: Vec<Vec<(u32, u32)>>,
    known: HashMap<Vec<(u32, u32)>, u32>,
}

pub const NO_LETTERS: u32 = 0;
pub const ALL_LETTERS: u32 = 1;
const FIRST_LIST: u32 = 2;

impl Letters {
    fn number(&mut self, set: &Set) -> u32 {
        let ranges: Vec<(u32, u32)> = set
            .ranges()
            .iter()
            .filter(|range| range.end() > '\x7f')
            .map(|range| (u32::from(range.start()).max(0x80), u32::from(range.end())))
            .collect();
        match ranges.as_slice() {
            [] => return NO_LETTERS,
            [(0x80, last)] if *last == u32::from(char::MAX) => return ALL_LETTERS,
            [(0x80, 0xd7ff), (0xe000, last)] if *last == u32::from(char::MAX) => return ALL_LETTERS,
            _ => {}
        }
        self.add(ranges)
    }

    fn add(&mut self, ranges: Vec<(u32, u32)>) -> u32 {
        let next = FIRST_LIST + u32::try_from(self.lists.len()).unwrap_or_default();
        let lists = &mut self.lists;
        *self.known.entry(ranges).or_insert_with_key(|ranges| {
            lists.push(ranges.clone());
            next
        })
    }

    /// Takes over the lists of one grammar and gives its sets the new numbers.
    pub fn join(&mut self, tables: &mut Tables) {
        let numbers: Vec<u32> = tables.letters.lists.drain(..).map(|list| self.add(list)).collect();
        for [.., letters] in &mut tables.sets {
            if *letters >= FIRST_LIST {
                *letters = numbers[(*letters - FIRST_LIST) as usize];
            }
        }
    }

    /// Where each list begins and how long it is, then the lists: the start and the end of every range.
    pub fn words(&self) -> Vec<u32> {
        let mut words = vec![u32::try_from(self.lists.len()).unwrap_or_default()];
        let mut at = 1 + self.lists.len() * 2;
        for list in &self.lists {
            words.extend([at, list.len()].map(|n| u32::try_from(n).unwrap_or_default()));
            at += list.len() * 2;
        }
        words.extend(self.lists.iter().flatten().flat_map(|(from, to)| [*from, *to]));
        words
    }
}

/// What the patterns of one grammar share.
#[derive(Default)]
pub struct Tables {
    letters: Letters,
    pub sets: Vec<[u32; 5]>,
    pub masks: Vec<Mask>,
    known_sets: HashMap<[u32; 5], u32>,
    known_masks: HashMap<Mask, u32>,
}

impl Tables {
    pub fn set(&mut self, set: &Set) -> u32 {
        let letters = if is_everything(set) {
            ALL_LETTERS
        } else {
            self.letters.number(set)
        };
        let ascii = Mask::some(set).0;
        let record = [ascii[0], ascii[1], ascii[2], ascii[3], letters];
        let next = u32::try_from(self.sets.len()).unwrap_or_default();
        let number = *self.known_sets.entry(record).or_insert(next);
        if number == next {
            self.sets.push(record);
        }
        number
    }

    pub fn mask(&mut self, mask: Mask) -> u32 {
        let next = u32::try_from(self.masks.len()).unwrap_or_default();
        let number = *self.known_masks.entry(mask).or_insert(next);
        if number == next {
            self.masks.push(mask);
        }
        number
    }
}
