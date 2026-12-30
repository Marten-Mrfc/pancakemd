//! Turns a pattern into instructions for the matcher.

use std::collections::{BTreeMap, BTreeSet};
use std::ops::RangeInclusive;

use super::syntax::{Greed, Node, Pattern, Place, Set};
use super::tables::Tables;
use super::view::{Mask, NOTHING, View, Viewer};
use crate::op;

/// Repeating a body this many instructions long is done by writing it again and again.
const LONGEST_COPY: usize = 160;
const FEWEST_WAYS: usize = 4;
const MOST_CASES: usize = 64;

pub struct Program {
    pub code: Vec<u32>,
    /// Slots for the groups that are used and for counters. The first two hold the whole match.
    pub slots: u32,
    pub view: View,
    /// Only matches where the search starts.
    pub only_at_start: bool,
    /// At least one of these is in every text that matches.
    pub need: Mask,
}

struct Writer<'t, 'n> {
    code: Vec<u32>,
    tables: &'t mut Tables,
    viewer: Viewer<'n>,
    /// Slot of the start of each group that is used.
    slots: BTreeMap<u32, u32>,
    next_slot: u32,
    called: BTreeSet<u32>,
    /// The called group whose body is written now.
    inside: Option<u32>,
    /// Instructions that call a group, to fill in once its place is known.
    calls: Vec<(usize, u32)>,
    /// Groups of the pattern that began the rule, in the order in which their texts are given.
    outer: &'t [u32],
}

/// The groups of the pattern that begins a rule whose texts the pattern that ends it asks for.
pub fn outer_groups(pattern: &Pattern) -> Vec<u32> {
    let mut found = BTreeSet::new();
    outer_in(&pattern.root, &mut found);
    found.into_iter().collect()
}

fn outer_in(node: &Node, found: &mut BTreeSet<u32>) {
    match node {
        Node::Outer { group, .. } => {
            found.insert(*group);
        }
        Node::Seq(nodes) | Node::Alt(nodes) => nodes.iter().for_each(|node| outer_in(node, found)),
        Node::Group { body, .. }
        | Node::Repeat { body, .. }
        | Node::Look { body, .. }
        | Node::Atomic(body)
        | Node::Absent(body) => outer_in(body, found),
        _ => {}
    }
}

/// The slot of the start of each group, for the groups whose text is needed.
pub fn slots_of(used: &BTreeSet<u32>) -> BTreeMap<u32, u32> {
    let mut slots = BTreeMap::from([(0, 0)]);
    for group in used {
        let next = u32::try_from(slots.len()).unwrap_or_default() * 2;
        slots.entry(*group).or_insert(next);
    }
    slots
}

pub fn compile(pattern: &Pattern, used: &BTreeSet<u32>, outer: &[u32], tables: &mut Tables) -> Program {
    let mut inner = BTreeSet::new();
    let mut called = BTreeSet::new();
    references(&pattern.root, &mut inner, &mut called);
    let mut slots = slots_of(used);
    for group in inner {
        let next = u32::try_from(slots.len()).unwrap_or_default() * 2;
        slots.entry(group).or_insert(next);
    }
    let kept: BTreeSet<u32> = slots.keys().chain(&called).copied().collect();
    let root = simple(pattern.root.clone(), &kept);
    let viewer = Viewer::new(&root, pattern.groups);
    let view = viewer.view(&root, View::ANY);
    let need = viewer.need(&root, 0);
    let mut writer = Writer {
        code: Vec::new(),
        tables,
        viewer,
        next_slot: u32::try_from(slots.len()).unwrap_or_default() * 2,
        slots,
        called: called.clone(),
        inside: None,
        calls: Vec::new(),
        outer,
    };
    if called.contains(&0) {
        writer.call(0);
    } else {
        writer.node(&root, View::DONE);
    }
    writer.push(op::MATCH, 0);
    writer.groups_that_are_called(&root);
    Program {
        only_at_start: starts_at_search(&root),
        slots: writer.next_slot,
        code: writer.code,
        need,
        view,
    }
}

fn references(node: &Node, used: &mut BTreeSet<u32>, called: &mut BTreeSet<u32>) {
    match node {
        Node::Back { groups, .. } => used.extend(groups),
        Node::Call(group) => {
            called.insert(*group);
        }
        Node::Seq(nodes) | Node::Alt(nodes) => nodes.iter().for_each(|node| references(node, used, called)),
        Node::Group { body, .. }
        | Node::Repeat { body, .. }
        | Node::Look { body, .. }
        | Node::Atomic(body)
        | Node::Absent(body) => references(body, used, called),
        _ => {}
    }
}

fn starts_at_search(node: &Node) -> bool {
    match node {
        Node::Place(Place::SearchStart) => true,
        Node::Seq(nodes) => nodes.first().is_some_and(starts_at_search),
        Node::Alt(nodes) => !nodes.is_empty() && nodes.iter().all(starts_at_search),
        Node::Group { body, .. } | Node::Atomic(body) => starts_at_search(body),
        Node::Repeat { body, min, .. } => *min > 0 && starts_at_search(body),
        Node::Look {
            ahead: true,
            negative: false,
            body,
        } => starts_at_search(body),
        _ => false,
    }
}

/// The same pattern with fewer parts: no groups that nobody asks for, and one set for ways that are one letter each.
fn simple(node: Node, kept: &BTreeSet<u32>) -> Node {
    match node {
        Node::Seq(nodes) => {
            let mut flat = Vec::with_capacity(nodes.len());
            for node in nodes {
                match simple(node, kept) {
                    Node::Seq(inner) => flat.extend(inner),
                    Node::Empty => {}
                    node => flat.push(node),
                }
            }
            sequence(flat)
        }
        Node::Alt(nodes) => {
            let mut flat = Vec::with_capacity(nodes.len());
            for node in nodes {
                match simple(node, kept) {
                    Node::Alt(inner) => flat.extend(inner),
                    node => flat.push(node),
                }
            }
            ways(flat)
        }
        Node::Group { index, body } => {
            let body = simple(*body, kept);
            if kept.contains(&index) {
                Node::Group {
                    index,
                    body: Box::new(body),
                }
            } else {
                body
            }
        }
        Node::Repeat { body, min, max, greed } => Node::Repeat {
            body: Box::new(simple(*body, kept)),
            min,
            max,
            greed,
        },
        Node::Look { ahead, negative, body } => look(ahead, negative, simple(*body, kept)),
        Node::Atomic(body) => match simple(*body, kept) {
            body @ (Node::One(_) | Node::Empty | Node::Place(_)) => body,
            body => Node::Atomic(Box::new(body)),
        },
        Node::Absent(body) => Node::Absent(Box::new(simple(*body, kept))),
        node => node,
    }
}

fn sequence(mut nodes: Vec<Node>) -> Node {
    match nodes.len() {
        0 => Node::Empty,
        1 => nodes.remove(0),
        _ => Node::Seq(nodes),
    }
}

/// Looking back at one of several texts is looking back at each of them.
fn look(ahead: bool, negative: bool, body: Node) -> Node {
    match body {
        Node::Alt(nodes) if !ahead && nodes.iter().any(|node| !matches!(node, Node::One(_))) => {
            let looks = nodes.into_iter().map(|node| look(false, negative, node)).collect();
            if negative { Node::Seq(looks) } else { Node::Alt(looks) }
        }
        body => Node::Look {
            ahead,
            negative,
            body: Box::new(body),
        },
    }
}

fn split_first(node: Node) -> (Node, Node) {
    match node {
        Node::Seq(mut nodes) => {
            let first = nodes.remove(0);
            (first, sequence(nodes))
        }
        node => (node, Node::Empty),
    }
}

fn first_set(node: &Node) -> Option<&Set> {
    match node {
        Node::One(set) => Some(set),
        Node::Seq(nodes) => nodes.first().and_then(first_set),
        _ => None,
    }
}

/// Ways that begin with the same letters become one way that splits behind those letters.
fn ways(nodes: Vec<Node>) -> Node {
    let mut merged: Vec<Node> = Vec::with_capacity(nodes.len());
    for node in nodes {
        match (merged.last_mut(), node) {
            (Some(Node::One(last)), Node::One(set)) => last.union(&set),
            (_, node) => merged.push(node),
        }
    }
    let mut grouped: Vec<Vec<Node>> = Vec::new();
    for node in merged {
        let Some(set) = first_set(&node) else {
            grouped.push(vec![node]);
            continue;
        };
        let mut place = None;
        for (i, group) in grouped.iter().enumerate().rev() {
            let Some(other) = first_set(&group[0]) else { break };
            if other == set {
                place = Some(i);
                break;
            }
            let mut both = other.clone();
            both.intersect(set);
            if !both.ranges().is_empty() {
                break;
            }
        }
        match place {
            Some(i) => grouped[i].push(node),
            None => grouped.push(vec![node]),
        }
    }
    let mut nodes: Vec<Node> = grouped
        .into_iter()
        .map(|mut group| {
            if group.len() == 1 {
                return group.remove(0);
            }
            let mut rests = Vec::with_capacity(group.len());
            let mut first = Node::Empty;
            for node in group {
                let (start, rest) = split_first(node);
                first = start;
                rests.push(rest);
            }
            match ways(rests) {
                Node::Seq(mut rest) => {
                    rest.insert(0, first);
                    Node::Seq(rest)
                }
                Node::Empty => first,
                rest => Node::Seq(vec![first, rest]),
            }
        })
        .collect();
    match nodes.len() {
        1 => nodes.remove(0),
        _ => Node::Alt(nodes),
    }
}

fn single(set: &Set) -> Option<char> {
    match set.ranges() {
        [range] if range.start() == range.end() => Some(range.start()),
        _ => None,
    }
}

/// The small letter of a set that is one letter in both cases.
fn single_any_case(set: &Set) -> Option<char> {
    match set.ranges() {
        [big, small] if big.start() == big.end() && small.start() == small.end() => {
            let is_pair = big.start().is_ascii_uppercase() && small.start() == big.start().to_ascii_lowercase();
            is_pair.then_some(small.start())
        }
        _ => single(set).filter(|c| !c.is_ascii_alphabetic()),
    }
}

fn distance(from: usize, to: usize) -> u32 {
    let far = i32::try_from(to).unwrap_or(i32::MAX) - i32::try_from(from).unwrap_or(0);
    far.cast_unsigned() & 0x00ff_ffff
}

impl Writer<'_, '_> {
    fn push(&mut self, op: u32, operand: u32) -> usize {
        assert!(operand < 1 << 24, "an operand is too large");
        self.code.push(op | operand << 8);
        self.code.len() - 1
    }

    /// Fills in where an instruction goes to: the place behind the last one.
    fn land(&mut self, at: usize) {
        let distance = distance(at, self.code.len());
        self.code[at] = self.code[at] & 0xff | distance << 8;
    }

    /// The same for a distance that has a word of its own behind the instruction.
    fn land_word(&mut self, at: usize, word: usize) {
        self.code[at + word] = distance(at, self.code.len());
    }

    fn call(&mut self, group: u32) {
        let at = self.push(op::CALL, 0);
        let start = self.slots.get(&group).copied().filter(|_| self.inside == Some(group));
        self.code.push(start.unwrap_or(op::NO));
        self.calls.push((at, group));
    }

    fn groups_that_are_called(&mut self, root: &Node) {
        let mut places = BTreeMap::new();
        for group in self.called.clone() {
            self.inside = Some(group);
            places.insert(group, self.code.len());
            let body = if group == 0 {
                root.clone()
            } else {
                self.viewer.groups[group as usize].clone()
            };
            let slot = self.slots.get(&group).copied().filter(|_| group > 0);
            if let Some(slot) = slot {
                self.push(op::SAVE, slot);
            }
            self.node(&body, View::ANY);
            if let Some(slot) = slot {
                self.push(op::SAVE, slot + 1);
            }
            self.push(op::RETURN, 0);
        }
        for (at, group) in std::mem::take(&mut self.calls) {
            let distance = distance(at, places[&group]);
            self.code[at] = op::CALL | distance << 8;
        }
    }

    fn node(&mut self, node: &Node, after: View) {
        match node {
            Node::Empty => {}
            Node::Fail => {
                self.push(op::FAIL, 0);
            }
            Node::One(set) => match single(set) {
                Some(c) => self.text(&c.to_string(), op::TEXT),
                None => {
                    let set = self.tables.set(set);
                    self.push(op::ONE, set);
                }
            },
            Node::Seq(nodes) => self.sequence(nodes, after),
            Node::Alt(nodes) => self.alternatives(nodes, after),
            Node::Repeat { body, min, max, greed } => self.repeat(body, *min, *max, *greed, after),
            Node::Group { index, .. } if self.called.contains(index) => self.call(*index),
            Node::Group { index, body } => {
                let slot = self.slots.get(index).copied();
                if let Some(slot) = slot {
                    self.push(op::SAVE, slot);
                }
                self.node(body, after);
                if let Some(slot) = slot {
                    self.push(op::SAVE, slot + 1);
                }
            }
            Node::Look { ahead, negative, body } => self.look(*ahead, *negative, body),
            Node::Atomic(body) => {
                let at = self.push(op::ATOMIC, 0);
                self.node(body, View::DONE);
                self.push(op::MATCH, 0);
                self.land(at);
            }
            Node::Place(place) => {
                self.push(op::PLACE, place_number(*place));
            }
            Node::Back { groups, ignores_case } => {
                let op = if *ignores_case {
                    op::REPEAT_GROUP_ANY_CASE
                } else {
                    op::REPEAT_GROUP
                };
                let slots: Vec<u32> = groups.iter().rev().filter_map(|g| self.slots.get(g).copied()).collect();
                let mut ends = Vec::new();
                for (i, slot) in slots.iter().enumerate() {
                    let split = (i + 1 < slots.len()).then(|| self.push(op::SPLIT, 0));
                    self.push(op, *slot);
                    if let Some(split) = split {
                        ends.push(self.push(op::JUMP, 0));
                        self.land(split);
                    }
                }
                ends.into_iter().for_each(|at| self.land(at));
            }
            Node::Outer { group, ignores_case } => {
                let place = self.outer.iter().position(|known| known == group).unwrap_or_default();
                let op = if *ignores_case { op::OUTER_ANY_CASE } else { op::OUTER };
                self.push(op, u32::try_from(place).unwrap_or_default());
            }
            Node::Call(group) => self.call(*group),
            Node::Keep => {
                self.push(op::KEEP, 0);
            }
            Node::Absent(body) => {
                let any = Node::One(super::syntax::everything());
                let step = Node::Seq(vec![look(true, true, (**body).clone()), any]);
                self.repeat(&step, 0, None, Greed::Greedy, View::ANY);
            }
        }
    }

    fn text(&mut self, text: &str, op: u32) {
        self.push(op, u32::try_from(text.len()).unwrap_or_default());
        for bytes in text.as_bytes().chunks(4) {
            let mut word = [0; 4];
            word[..bytes.len()].copy_from_slice(bytes);
            self.code.push(u32::from_le_bytes(word));
        }
    }

    fn sequence(&mut self, nodes: &[Node], after: View) {
        let mut views = vec![after; nodes.len()];
        for i in (1..nodes.len()).rev() {
            views[i - 1] = self.viewer.view(&nodes[i], views[i]);
        }
        let mut i = 0;
        while i < nodes.len() {
            let run = |find: fn(&Set) -> Option<char>| -> String {
                let letters = nodes[i..].iter().map_while(|node| match node {
                    Node::One(set) => find(set),
                    _ => None,
                });
                letters.collect()
            };
            let exact = run(single);
            let any_case = run(single_any_case);
            if any_case.chars().count() > exact.chars().count() {
                self.text(&any_case, op::TEXT_ANY_CASE);
                i += any_case.chars().count();
                continue;
            }
            if !exact.is_empty() {
                self.text(&exact, op::TEXT);
                i += exact.chars().count();
                continue;
            }
            self.node(&nodes[i], views[i]);
            i += 1;
        }
    }

    fn alternatives(&mut self, nodes: &[Node], after: View) {
        let starts: Vec<Mask> = nodes.iter().map(|node| self.viewer.view(node, after).at).collect();
        let all = starts.iter().fold(Mask::NONE, |all, start| all.or(*start));
        let is_apart = starts.iter().map(|start| start.count()).sum::<usize>() == all.count();
        let mut ends = Vec::new();
        if nodes.len() >= FEWEST_WAYS && is_apart && all.count() <= MOST_CASES {
            let mask = self.tables.mask(all);
            let at = self.push(op::SWITCH, mask);
            let cases: Vec<usize> = (0..=NOTHING).filter(|class| all.has(*class)).collect();
            self.code.resize(at + 1 + cases.len(), 0);
            for (node, start) in nodes.iter().zip(&starts) {
                if start.is_empty() {
                    continue;
                }
                for (i, _) in cases.iter().enumerate().filter(|(_, class)| start.has(**class)) {
                    self.land_word(at, 1 + i);
                }
                self.node(node, after);
                ends.push(self.push(op::JUMP, 0));
            }
            ends.into_iter().for_each(|at| self.land(at));
            return;
        }
        for (i, node) in nodes.iter().enumerate() {
            if i + 1 == nodes.len() {
                self.node(node, after);
                break;
            }
            let later = starts[i + 1..].iter().fold(Mask::NONE, |all, start| all.or(*start));
            let guard = self.guard(starts[i], starts[i].and(later).is_empty());
            self.node(node, after);
            ends.push(self.push(op::JUMP, 0));
            self.land_guard(guard);
        }
        ends.into_iter().for_each(|at| self.land(at));
    }

    /// Goes on when the next byte is in the mask, and remembers the other way unless this one is the only one.
    fn guard(&mut self, start: Mask, is_only: bool) -> (usize, bool) {
        if start == Mask::ALL && !is_only {
            return (self.push(op::SPLIT, 0), false);
        }
        let mask = self.tables.mask(start);
        let at = self.push(if is_only { op::WHEN } else { op::SPLIT_WHEN }, mask);
        self.code.push(0);
        (at, true)
    }

    fn land_guard(&mut self, (at, has_word): (usize, bool)) {
        if has_word {
            self.land_word(at, 1);
        } else {
            self.land(at);
        }
    }

    fn look(&mut self, ahead: bool, negative: bool, body: &Node) {
        let has_groups = has_slots(body, &self.slots);
        let surely = match has_groups {
            true => Mask::NONE,
            false => self.viewer.surely(body, ahead),
        };
        let can = if ahead {
            self.viewer.view(body, View::ANY).at
        } else {
            self.viewer.last(body, Mask::ALL)
        };
        let (surely, can) = (self.tables.mask(surely), self.tables.mask(can));
        let at = self.push(
            match (ahead, negative) {
                (true, false) => op::AHEAD,
                (true, true) => op::NOT_AHEAD,
                (false, false) => op::BEHIND,
                (false, true) => op::NOT_BEHIND,
            },
            0,
        );
        self.code.extend([surely, can]);
        if !ahead {
            let (min, max) = self.viewer.width(body, 0);
            self.code.extend([min, max.unwrap_or(op::NO)]);
        }
        self.node(body, if ahead { View::DONE } else { View::ANY });
        self.push(if ahead { op::MATCH } else { op::BACK_AT_START }, 0);
        self.land(at);
    }

    fn repeat(&mut self, body: &Node, min: u32, max: Option<u32>, greed: Greed, after: View) {
        if max == Some(0) {
            return;
        }
        if let Node::One(set) = body {
            self.run(set, min..=max.unwrap_or(op::NO), greed, after);
            return;
        }
        if greed == Greed::Possessive {
            let at = self.push(op::ATOMIC, 0);
            self.repeat(body, min, max, Greed::Greedy, View::DONE);
            self.push(op::MATCH, 0);
            self.land(at);
            return;
        }
        let around = Node::Repeat {
            body: Box::new(body.clone()),
            min: 0,
            max: None,
            greed,
        };
        let again = self.viewer.view(&around, after);
        if max.is_none() {
            return self.repeat_forever(body, min, greed, after, again);
        }
        let max = max.unwrap_or(min);
        let start = self.code.len();
        let calls = self.calls.len();
        let first = self.viewer.view(body, if max == 1 { after } else { again }).at;
        let mut exits = Vec::new();
        for i in 0..max {
            if i >= min {
                exits.extend(self.choose(first, after.at, greed));
            }
            self.node(body, if i + 1 == max { after } else { again });
            if i == 0 && max > 1 && (self.code.len() - start) * max as usize > LONGEST_COPY {
                self.code.truncate(start);
                self.calls.truncate(calls);
                self.rounds(body, min..=max, greed, again);
                return;
            }
        }
        exits.into_iter().for_each(|exit| self.land_guard(exit));
    }

    fn repeat_forever(&mut self, body: &Node, min: u32, greed: Greed, after: View, again: View) {
        for _ in 1..min {
            self.node(body, again);
        }
        let first = self.viewer.view(body, again).at;
        let head = self.code.len();
        let entry = (min == 0).then(|| self.choose(first, after.at, greed)).flatten();
        let can_be_empty = self.viewer.width(body, 0).0 == 0;
        let mark = can_be_empty.then(|| {
            let slot = self.new_slot();
            self.push(op::SAVE, slot);
            slot
        });
        self.node(body, again);
        let stuck = mark.map(|slot| {
            let at = self.push(op::NO_PROGRESS, slot);
            self.code.push(0);
            at
        });
        let exit = (min > 0).then(|| self.choose(first, after.at, greed)).flatten();
        let back = self.push(op::JUMP, 0);
        self.code[back] |= distance(back, head) << 8;
        for guard in entry.into_iter().chain(exit) {
            self.land_guard(guard);
        }
        if let Some(at) = stuck {
            self.land_word(at, 1);
        }
    }

    fn new_slot(&mut self) -> u32 {
        self.next_slot += 1;
        self.next_slot - 1
    }

    /// Goes into the body or past it. Gives the guard to land behind the body.
    fn choose(&mut self, first: Mask, after: Mask, greed: Greed) -> Option<(usize, bool)> {
        let is_only = first.and(after).is_empty();
        if greed == Greed::Greedy || is_only {
            return Some(self.guard(first, is_only));
        }
        let guard = self.guard(after, false);
        let exit = self.push(op::JUMP, 0);
        self.land_guard(guard);
        Some((exit, false))
    }

    /// Repeats with a counter.
    fn rounds(&mut self, body: &Node, times: RangeInclusive<u32>, greed: Greed, again: View) {
        let slot = self.new_slot();
        self.push(op::ZERO, slot);
        let head = self.push(op::ROUND, slot);
        let is_lazy = u32::from(greed == Greed::Lazy);
        self.code.extend([*times.start(), *times.end(), 0, is_lazy]);
        self.node(body, again);
        let back = self.push(op::JUMP, 0);
        self.code[back] |= distance(back, head) << 8;
        self.land_word(head, 3);
    }

    /// Repeats one letter.
    fn run(&mut self, set: &Set, times: RangeInclusive<u32>, greed: Greed, after: View) {
        let (min, max) = times.into_inner();
        if min == 1 && max == 1 {
            self.node(&Node::One(set.clone()), after);
            return;
        }
        let is_apart = Mask::some(set).and(after.at).is_empty();
        let op = match greed {
            Greed::Possessive => op::RUN_ALL,
            _ if is_apart => op::RUN_ALL,
            Greed::Greedy if after.is_done => op::RUN_ALL,
            Greed::Greedy => op::RUN,
            Greed::Lazy => op::RUN_SHORT,
        };
        let mask = self.tables.mask(if op == op::RUN_ALL { Mask::ALL } else { after.at });
        let set = self.tables.set(set);
        self.push(op, set);
        self.code.extend([mask, min, max]);
    }
}

fn has_slots(node: &Node, slots: &BTreeMap<u32, u32>) -> bool {
    match node {
        Node::Group { index, body } => slots.contains_key(index) || has_slots(body, slots),
        Node::Seq(nodes) | Node::Alt(nodes) => nodes.iter().any(|node| has_slots(node, slots)),
        Node::Repeat { body, .. } | Node::Look { body, .. } | Node::Atomic(body) | Node::Absent(body) => {
            has_slots(body, slots)
        }
        Node::Call(_) => true,
        _ => false,
    }
}

fn place_number(place: Place) -> u32 {
    match place {
        Place::LineStart => op::place::LINE_START,
        Place::LineEnd => op::place::LINE_END,
        Place::TextStart => op::place::TEXT_START,
        Place::TextEnd => op::place::TEXT_END,
        Place::LastLineEnd => op::place::LAST_LINE_END,
        Place::SearchStart => op::place::SEARCH_START,
        Place::Edge => op::place::EDGE,
        Place::NoEdge => op::place::NO_EDGE,
    }
}
