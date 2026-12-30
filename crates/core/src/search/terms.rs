//! The words of a page and the places they are in. A site has millions, so they share their memory.

use std::hash::Hasher;
use std::ops::Range;

use rustc_hash::FxHasher;

pub const BUCKETS: usize = 32;
const NONE: u32 = u32::MAX;

/// What is known about a word in one section.
#[derive(Default)]
pub struct Posting {
    pub section: u32,
    pub strong: u32,
    pub body: u32,
    /// The word is in the title of the page.
    pub titled: bool,
    next: u32,
}

/// Gives every different word a number, in the order in which they are found.
#[derive(Default)]
pub struct Numbers {
    /// For each place the number that is there plus one, or zero.
    places: Vec<u32>,
    hashes: Vec<u32>,
}

impl Numbers {
    /// The number of a word, and whether it is a new one. `is_same` compares the word with an earlier one.
    pub fn of(&mut self, hash: u32, is_same: impl Fn(usize) -> bool) -> (usize, bool) {
        if self.hashes.len() * 2 >= self.places.len() {
            self.grow();
        }
        let mut at = self.place(hash);
        loop {
            let Some(number) = (self.places[at] as usize).checked_sub(1) else {
                self.hashes.push(hash);
                self.places[at] = to_u32(self.hashes.len());
                return (self.hashes.len() - 1, true);
            };
            if self.hashes[number] == hash && is_same(number) {
                return (number, false);
            }
            at = (at + 1) % self.places.len();
        }
    }

    fn place(&self, hash: u32) -> usize {
        hash as usize & (self.places.len() - 1)
    }

    fn grow(&mut self) {
        let size = (self.places.len() * 2).max(512);
        self.places.clear();
        self.places.resize(size, 0);
        for number in 0..self.hashes.len() {
            let mut at = self.place(self.hashes[number]);
            while self.places[at] != 0 {
                at = (at + 1) % size;
            }
            self.places[at] = to_u32(number + 1);
        }
    }
}

struct Term {
    text: Range<u32>,
    first: u32,
    last: u32,
}

#[derive(Default)]
pub struct Terms {
    numbers: Numbers,
    text: String,
    terms: Vec<Term>,
    postings: Vec<Posting>,
}

impl Terms {
    /// Changes what is known about a word in a section. Sections come in order, so only the last one can be the same.
    pub fn note(&mut self, word: &str, section: u32, change: impl Fn(&mut Posting)) {
        let (text, terms) = (&self.text, &self.terms);
        let (number, is_new) = self.numbers.of(hash(word), |number| part(text, &terms[number]) == word);
        if is_new {
            let start = to_u32(self.text.len());
            self.text.push_str(word);
            let (text, next) = (start..to_u32(self.text.len()), to_u32(self.postings.len()));
            self.terms.push(Term {
                text,
                first: next,
                last: next,
            });
        } else {
            let next = to_u32(self.postings.len());
            let last = &mut self.postings[self.terms[number].last as usize];
            if last.section == section {
                change(last);
                return;
            }
            last.next = next;
            self.terms[number].last = next;
        }
        let mut posting = Posting {
            section,
            next: NONE,
            ..Posting::default()
        };
        change(&mut posting);
        self.postings.push(posting);
    }

    /// Words with the same first character share a bucket, so each bucket can make its own shards.
    pub fn by_bucket(self) -> Buckets {
        let bucket = |term: &Term| {
            part(&self.text, term)
                .chars()
                .next()
                .map_or(0, |c| c as usize % BUCKETS)
        };
        let mut order: Vec<(u32, u8)> = (0..)
            .zip(&self.terms)
            .map(|(i, term)| (i, bucket(term) as u8))
            .collect();
        order.sort_unstable_by_key(|(_, bucket)| *bucket);
        let starts = (0..=BUCKETS).map(|bucket| order.partition_point(|(_, other)| usize::from(*other) < bucket));
        Buckets {
            starts: starts.collect(),
            order: order.into_iter().map(|(number, _)| number).collect(),
            hashes: self.numbers.hashes,
            text: self.text,
            terms: self.terms,
            postings: self.postings,
        }
    }
}

pub struct Buckets {
    starts: Vec<usize>,
    order: Vec<u32>,
    hashes: Vec<u32>,
    text: String,
    terms: Vec<Term>,
    postings: Vec<Posting>,
}

impl Buckets {
    /// The words in a bucket with their hash.
    pub fn words(&self, bucket: usize) -> impl Iterator<Item = (u32, &str, impl Iterator<Item = &Posting>)> {
        let order = &self.order[self.starts[bucket]..self.starts[bucket + 1]];
        order.iter().map(|number| {
            let term = &self.terms[*number as usize];
            let first = self.postings.get(term.first as usize);
            let postings = std::iter::successors(first, |posting| self.postings.get(posting.next as usize));
            (self.hashes[*number as usize], part(&self.text, term), postings)
        })
    }
}

fn part<'t>(text: &'t str, term: &Term) -> &'t str {
    &text[term.text.start as usize..term.text.end as usize]
}

fn hash(word: &str) -> u32 {
    let mut hasher = FxHasher::default();
    hasher.write(word.as_bytes());
    hasher.finish() as u32
}

fn to_u32(number: usize) -> u32 {
    u32::try_from(number).unwrap_or(NONE)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_every_word_with_its_sections() {
        let mut terms = Terms::default();
        for section in 0..3 {
            for number in 0..2000 {
                terms.note(&format!("w{}", number % (900 + section)), section, |posting| {
                    posting.body += 1
                });
            }
        }
        terms.note("été", 2, |posting| posting.titled = true);
        let buckets = terms.by_bucket();
        let of = |bucket: char| {
            let words = buckets.words(bucket as usize % BUCKETS);
            words.map(|(_, word, postings)| {
                let counts: Vec<(u32, u32)> = postings.map(|posting| (posting.section, posting.body)).collect();
                (word.to_string(), counts)
            })
        };
        let words: Vec<_> = of('w').collect();
        assert_eq!(words.len(), 902);
        assert!(words.contains(&("w7".into(), vec![(0, 3), (1, 3), (2, 3)])));
        assert!(words.contains(&("w901".into(), vec![(2, 2)])));
        assert_eq!(of('é').collect::<Vec<_>>(), [("été".to_string(), vec![(2, 0)])]);
        assert_eq!(
            (0..BUCKETS).map(|bucket| buckets.words(bucket).count()).sum::<usize>(),
            903
        );
    }
}
