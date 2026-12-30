//! What a pattern can start with, so that most patterns are ruled out by three bytes.

use super::syntax::{Node, Place, Set, everything, word};

/// Classes of bytes: every ASCII letter by itself, all other bytes together, and no byte at all.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct Mask(pub [u32; 5]);

pub const OTHER: usize = 128;
pub const NOTHING: usize = 129;
const DEEPEST_CALL: usize = 2;

impl Mask {
    pub const ALL: Mask = Mask([u32::MAX, u32::MAX, u32::MAX, u32::MAX, 3]);
    pub const NONE: Mask = Mask([0; 5]);

    pub fn of(classes: &[usize]) -> Self {
        let mut mask = Mask::NONE;
        for class in classes {
            mask.0[class / 32] |= 1 << (class % 32);
        }
        mask
    }

    pub fn has(self, class: usize) -> bool {
        self.0[class / 32] >> (class % 32) & 1 == 1
    }

    pub fn and(self, other: Self) -> Self {
        Mask(std::array::from_fn(|i| self.0[i] & other.0[i]))
    }

    pub fn or(self, other: Self) -> Self {
        Mask(std::array::from_fn(|i| self.0[i] | other.0[i]))
    }

    pub fn without(self, other: Self) -> Self {
        Mask(std::array::from_fn(|i| self.0[i] & !other.0[i]))
    }

    pub fn is_empty(self) -> bool {
        self == Mask::NONE
    }

    pub fn is_within(self, other: Self) -> bool {
        self.without(other).is_empty()
    }

    pub fn count(self) -> usize {
        self.0.iter().map(|word| word.count_ones() as usize).sum()
    }

    /// The classes in which at least one letter is in the set.
    pub fn some(set: &Set) -> Self {
        let mut mask = Mask::NONE;
        for range in set.ranges() {
            for code in u32::from(range.start())..=u32::from(range.end()).min(127) {
                mask = mask.or(Mask::of(&[code as usize]));
            }
            if range.end() > '\x7f' {
                mask = mask.or(Mask::of(&[OTHER]));
            }
        }
        mask
    }

    /// The classes of which every letter is in the set.
    pub fn every(set: &Set) -> Self {
        let mask = Mask::some(set);
        let is_whole = set
            .ranges()
            .iter()
            .any(|r| r.start() <= '\u{80}' && r.end() == char::MAX);
        if is_whole {
            mask
        } else {
            mask.without(Mask::of(&[OTHER]))
        }
    }
}

/// The byte before a place, the one at it and the one after that.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct View {
    pub before: Mask,
    pub at: Mask,
    pub next: Mask,
    /// The first byte from here on that is not a space or a tab.
    pub solid: Mask,
    /// The first byte from here on that does not belong to a word and is not a space or a tab.
    pub sign: Mask,
    /// Nothing behind this place can fail, so the first way to get here is the one that counts.
    pub is_done: bool,
}

impl View {
    pub const ANY: View = View {
        before: Mask::ALL,
        at: Mask::ALL,
        next: Mask::ALL,
        solid: Mask::ALL,
        sign: Mask::ALL,
        is_done: false,
    };
    pub const DONE: View = View {
        is_done: true,
        ..View::ANY
    };
    const NEVER: View = View {
        before: Mask::NONE,
        at: Mask::NONE,
        next: Mask::NONE,
        solid: Mask::NONE,
        sign: Mask::NONE,
        is_done: false,
    };

    fn or(self, other: Self) -> Self {
        View {
            before: self.before.or(other.before),
            at: self.at.or(other.at),
            next: self.next.or(other.next),
            solid: self.solid.or(other.solid),
            sign: self.sign.or(other.sign),
            is_done: false,
        }
    }

    fn and(self, other: Self) -> Self {
        View {
            before: self.before.and(other.before),
            at: self.at.and(other.at),
            next: self.next.and(other.next),
            solid: self.solid.and(other.solid),
            sign: self.sign.and(other.sign),
            is_done: false,
        }
    }
}

/// Bytes that the search for a solid one passes over.
fn blank() -> Mask {
    Mask::of(&[usize::from(b' '), usize::from(b'\t')])
}

/// Bytes that the search for a sign passes over.
fn wordy() -> Mask {
    let is_wordy =
        |class: &usize| char::from_u32(*class as u32).is_some_and(|c| c.is_ascii_alphanumeric() || "_$ \t".contains(c));
    Mask::of(&(0..OTHER).filter(is_wordy).collect::<Vec<_>>())
}

/// The first byte that is not passed over, when the byte at the place is one of these.
fn through(at: Mask, passed: Mask, after: Mask) -> Mask {
    let stops = at.without(passed);
    if at.and(passed).is_empty() {
        stops
    } else {
        stops.or(after)
    }
}

/// About how many of a hundred lines of code have one of these bytes.
fn weight(mask: Mask) -> usize {
    let weight_of = |class: usize| match u8::try_from(class).unwrap_or_default() {
        b' ' | b'\n' => 100,
        b'e' | b't' | b'a' | b'o' | b'i' | b'n' | b's' | b'r' => 70,
        b'q' | b'z' | b'j' | b'x' => 12,
        b'k' | b'v' | b'w' | b'b' | b'y' | b'g' => 30,
        b'a'..=b'z' => 45,
        b'.' | b',' | b'(' | b')' | b'=' | b'"' | b';' | b':' | b'{' | b'}' => 40,
        b'A'..=b'Z' | b'0'..=b'9' => 14,
        b'\'' | b'-' | b'/' | b'_' | b'<' | b'>' | b'[' | b']' => 16,
        _ => 4,
    };
    (0..=NOTHING).filter(|class| mask.has(*class)).map(weight_of).sum()
}

pub struct Viewer<'n> {
    /// The groups that a call can mean, with the whole pattern as the first.
    pub groups: Vec<&'n Node>,
    letters: Mask,
}

impl<'n> Viewer<'n> {
    pub fn new(root: &'n Node, count: u32) -> Self {
        let mut groups = vec![root; count as usize + 1];
        collect(root, &mut groups);
        Viewer {
            groups,
            letters: Mask::some(&word()).without(Mask::of(&[OTHER])),
        }
    }

    pub fn view(&self, node: &Node, after: View) -> View {
        let after = View {
            is_done: false,
            ..after
        };
        self.view_in(node, after, 0)
    }

    /// The view of a node, given the view of what follows it.
    fn view_in(&self, node: &Node, after: View, depth: usize) -> View {
        match node {
            Node::Empty | Node::Keep => after,
            Node::Fail => View::NEVER,
            Node::One(set) => {
                let at = Mask::some(set).and(after.before);
                let ascii = at.without(Mask::of(&[OTHER]));
                let mut next = if ascii.is_empty() { Mask::NONE } else { after.at };
                if at.has(OTHER) {
                    next = next.or(Mask::of(&[OTHER]));
                }
                View {
                    before: Mask::ALL,
                    at,
                    next,
                    solid: through(at, blank(), after.solid),
                    sign: through(at, wordy(), after.sign),
                    is_done: false,
                }
            }
            Node::Seq(nodes) => nodes
                .iter()
                .rev()
                .fold(after, |after, node| self.view_in(node, after, depth)),
            Node::Alt(nodes) => nodes
                .iter()
                .fold(View::NEVER, |all, node| all.or(self.view_in(node, after, depth))),
            Node::Repeat { max: Some(0), .. } => after,
            Node::Repeat { body, min, max, .. } => {
                let mut rest = after;
                if *max != Some(*min) {
                    loop {
                        let wider = rest.or(self.view_in(body, rest, depth));
                        if wider == rest {
                            break;
                        }
                        rest = wider;
                    }
                }
                (0..(*min).min(3)).fold(rest, |after, _| self.view_in(body, after, depth))
            }
            Node::Group { body, .. } | Node::Atomic(body) => self.view_in(body, after, depth),
            Node::Look {
                ahead: true,
                negative: false,
                body,
            } => self.view_in(body, View::ANY, depth).and(after),
            Node::Look {
                ahead: true,
                negative: true,
                body,
            } => {
                let surely = self.surely(body, true);
                View {
                    at: after.at.without(surely),
                    ..after
                }
            }
            Node::Look {
                ahead: false,
                negative: false,
                body,
            } => View {
                before: after.before.and(self.last(body, Mask::ALL)),
                ..after
            },
            Node::Look {
                ahead: false,
                negative: true,
                body,
            } => View {
                before: after.before.without(self.surely(body, false)),
                ..after
            },
            Node::Place(place) => self.view_of_place(*place, after),
            Node::Call(group) if depth < DEEPEST_CALL => {
                let group = self.groups.get(*group as usize);
                group.map_or(View::ANY, |body| self.view_in(body, View::ANY, depth + 1))
            }
            Node::Call(_) | Node::Back { .. } | Node::Outer { .. } | Node::Absent(_) => View::ANY,
        }
    }

    fn view_of_place(&self, place: Place, after: View) -> View {
        let line = Mask::of(&[usize::from(b'\n'), NOTHING]);
        let nothing = Mask::of(&[NOTHING]);
        let letters = self.letters.or(Mask::of(&[OTHER]));
        let rest = Mask::ALL.without(self.letters);
        let before = |mask: Mask| View {
            before: after.before.and(mask),
            ..after
        };
        let at = |mask: Mask| View {
            at: after.at.and(mask),
            solid: after.solid.and(mask),
            sign: after.sign.and(mask),
            ..after
        };
        let is_letter = after.at.is_within(self.letters);
        let is_rest = after.at.is_within(rest.without(Mask::of(&[OTHER])));
        match place {
            Place::LineStart => before(line),
            Place::TextStart => before(nothing),
            Place::LineEnd | Place::LastLineEnd => at(line),
            Place::TextEnd => at(nothing),
            Place::SearchStart => after,
            Place::Edge if is_letter => before(rest),
            Place::Edge if is_rest => before(letters),
            Place::NoEdge if is_letter => before(letters),
            Place::NoEdge if is_rest => before(rest),
            Place::Edge | Place::NoEdge => after,
        }
    }

    /// The classes that make a pattern match for sure, whatever else is in the text. `ahead` tells whether that is
    /// the class at the place or the one before it.
    pub fn surely(&self, node: &Node, ahead: bool) -> Mask {
        match node {
            Node::Empty => Mask::ALL,
            Node::One(set) => Mask::every(set),
            Node::Alt(nodes) => nodes
                .iter()
                .fold(Mask::NONE, |all, node| all.or(self.surely(node, ahead))),
            Node::Repeat { min: 0, .. } => Mask::ALL,
            Node::Repeat { min: 1, body, .. } | Node::Group { body, .. } | Node::Atomic(body) => {
                self.surely(body, ahead)
            }
            Node::Place(Place::LineEnd) if ahead => Mask::of(&[usize::from(b'\n')]),
            Node::Place(Place::TextEnd) if ahead => Mask::of(&[NOTHING]),
            Node::Place(Place::TextStart) if !ahead => Mask::of(&[NOTHING]),
            Node::Place(Place::LineStart) if !ahead => Mask::of(&[NOTHING]),
            _ => Mask::NONE,
        }
    }

    /// The classes of the last byte of a match.
    pub fn last(&self, node: &Node, before: Mask) -> Mask {
        match node {
            Node::One(set) => Mask::some(set),
            Node::Seq(nodes) => nodes.iter().fold(before, |before, node| self.last(node, before)),
            Node::Alt(nodes) => nodes
                .iter()
                .fold(Mask::NONE, |all, node| all.or(self.last(node, before))),
            Node::Repeat { body, min: 0, .. } => before.or(self.last(body, Mask::ALL)),
            Node::Repeat { body, .. } => self.last(body, Mask::ALL),
            Node::Group { body, .. } | Node::Atomic(body) => self.last(body, before),
            Node::Place(Place::LineStart) => before.and(Mask::of(&[usize::from(b'\n'), NOTHING])),
            Node::Place(Place::TextStart) => before.and(Mask::of(&[NOTHING])),
            Node::Empty | Node::Place(_) | Node::Look { .. } | Node::Keep => before,
            Node::Fail => Mask::NONE,
            Node::Call(_) | Node::Back { .. } | Node::Outer { .. } | Node::Absent(_) => Mask::ALL,
        }
    }

    /// The rarest bytes of which one must be on the line for a pattern to match.
    pub fn need(&self, node: &Node, depth: usize) -> Mask {
        let rarest = |a: Mask, b: Mask| if weight(b) < weight(a) { b } else { a };
        match node {
            Node::One(set) => Mask::some(set),
            Node::Seq(nodes) => nodes
                .iter()
                .fold(Mask::ALL, |all, node| rarest(all, self.need(node, depth))),
            Node::Alt(nodes) => nodes
                .iter()
                .fold(Mask::NONE, |all, node| all.or(self.need(node, depth))),
            Node::Group { body, .. }
            | Node::Atomic(body)
            | Node::Look {
                negative: false, body, ..
            } => self.need(body, depth),
            Node::Repeat { body, min, .. } if *min > 0 => self.need(body, depth),
            Node::Call(group) if depth < DEEPEST_CALL => {
                let group = self.groups.get(*group as usize);
                group.map_or(Mask::ALL, |body| self.need(body, depth + 1))
            }
            _ => Mask::ALL,
        }
    }

    /// The least and the most letters in a match.
    pub fn width(&self, node: &Node, depth: usize) -> (u32, Option<u32>) {
        let most = |a: Option<u32>, b: Option<u32>| a?.checked_add(b?);
        match node {
            Node::One(_) => (1, Some(1)),
            Node::Seq(nodes) => nodes.iter().fold((0, Some(0)), |(min, max), node| {
                let (least, longest) = self.width(node, depth);
                (min + least, most(max, longest))
            }),
            Node::Alt(nodes) => {
                let mut widths = nodes.iter().map(|node| self.width(node, depth));
                let first = widths.next().unwrap_or((0, Some(0)));
                widths.fold(first, |(min, max), (least, longest)| {
                    (min.min(least), max.zip(longest).map(|(a, b)| a.max(b)))
                })
            }
            Node::Repeat { body, min, max, .. } => {
                let (least, longest) = self.width(body, depth);
                let longest = match (longest, max) {
                    (Some(0), _) | (_, Some(0)) => Some(0),
                    (Some(longest), Some(max)) => longest.checked_mul(*max),
                    _ => None,
                };
                (least.saturating_mul(*min), longest)
            }
            Node::Group { body, .. } | Node::Atomic(body) => self.width(body, depth),
            Node::Call(group) if depth < DEEPEST_CALL => match self.groups.get(*group as usize) {
                Some(body) => self.width(body, depth + 1),
                None => (0, None),
            },
            Node::Call(_) | Node::Back { .. } | Node::Outer { .. } | Node::Absent(_) => (0, None),
            Node::Empty | Node::Fail | Node::Look { .. } | Node::Place(_) | Node::Keep => (0, Some(0)),
        }
    }
}

fn collect<'n>(node: &'n Node, groups: &mut Vec<&'n Node>) {
    match node {
        Node::Seq(nodes) | Node::Alt(nodes) => nodes.iter().for_each(|node| collect(node, groups)),
        Node::Group { index, body } => {
            groups[*index as usize] = body;
            collect(body, groups);
        }
        Node::Repeat { body, .. } | Node::Look { body, .. } | Node::Atomic(body) | Node::Absent(body) => {
            collect(body, groups);
        }
        _ => {}
    }
}

pub fn is_everything(set: &Set) -> bool {
    *set == everything()
}
