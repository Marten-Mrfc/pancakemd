//! Runs compiled patterns. A way that was not taken waits on a stack, together with what must be put back for it.

use crate::op::{self, place};

/// Classes of bytes, next to one for every ASCII letter.
pub const OTHER: u8 = 128;
pub const NOTHING: u8 = 129;

/// How often the patterns may turn back on one line. After that they only try the first way.
const MOST_TURNS: u32 = 500_000;
const DEEPEST: usize = 20_000;
/// How many bodies of looks and atomic groups can be open inside each other. Each takes room on the real stack.
const MOST_BODIES: u32 = 500;
const LIST: usize = 2;

/// What is worked out about a line before it is searched.
#[derive(Default)]
pub struct Classes {
    /// One for each byte. The first stands for what is in front of the line, and two more for what is behind it.
    pub bytes: Vec<u8>,
    /// For each place, the next one with something else than a space or a tab.
    solid: Vec<u32>,
    /// For each place, the next one with something else than a word, a space or a tab.
    signs: Vec<u32>,
    /// A bit for every class that occurs.
    pub present: [u64; 3],
}

impl Classes {
    pub fn read(&mut self, text: &[u8]) {
        self.bytes.clear();
        self.bytes.push(NOTHING);
        self.bytes.extend(text.iter().map(|byte| (*byte).min(OTHER)));
        self.bytes.extend([NOTHING, NOTHING]);
        self.present = [0, 0, 1 << (NOTHING - OTHER)];
        for class in &self.bytes {
            self.present[usize::from(class / 64)] |= 1 << (class % 64);
        }
        let end = word(text.len());
        self.solid.clear();
        self.solid.resize(text.len() + 1, end);
        self.signs.clear();
        self.signs.resize(text.len() + 1, end);
        let (mut solid, mut sign) = (end, end);
        for (i, byte) in text.iter().enumerate().rev() {
            if !matches!(byte, b' ' | b'\t') {
                solid = word(i);
                if !byte.is_ascii_alphanumeric() && !matches!(byte, b'_' | b'$') {
                    sign = word(i);
                }
            }
            self.solid[i] = solid;
            self.signs[i] = sign;
        }
    }
}

/// A line, or the start of one.
#[derive(Clone, Copy)]
pub struct Line<'t> {
    pub text: &'t [u8],
    pub classes: &'t Classes,
}

impl Line<'_> {
    #[inline]
    fn class_at(&self, at: usize) -> u8 {
        self.classes.bytes[at + 1]
    }

    #[inline]
    fn class_before(&self, at: usize) -> u8 {
        self.classes.bytes[at]
    }

    /// The class of the next byte that is not a space or a tab.
    #[inline]
    pub fn solid(&self, at: usize) -> u8 {
        self.class_at((self.classes.solid[at] as usize).min(self.text.len()))
    }

    /// The class of the next byte that is not part of a word either.
    #[inline]
    pub fn sign(&self, at: usize) -> u8 {
        self.class_at((self.classes.signs[at] as usize).min(self.text.len()))
    }
}

/// The tables that belong to the patterns of a grammar.
#[derive(Clone, Copy)]
pub struct Tables<'g> {
    /// Five words for each set: a bit for every ASCII letter, and the number of a list of other letters.
    pub sets: &'g [u32],
    /// Five words for each mask: a bit for every class.
    pub masks: &'g [u32],
    /// Lists of letters outside ASCII.
    pub letters: &'g [u32],
}

#[derive(Clone, Copy)]
pub struct Program<'g> {
    pub code: &'g [u32],
    pub tables: &'g Tables<'g>,
    pub slots: usize,
}

/// Where a search begins and what that place counts as.
#[derive(Clone, Copy)]
pub struct Start {
    pub is_first_line: bool,
    /// The place that `\G` stands for.
    pub anchor: Option<usize>,
}

#[derive(Clone, Copy)]
enum Turn {
    Go,
    /// A run that can give back letters down to `low`.
    Run,
    /// A run that can take another letter. `low` is how many it has.
    Short,
    /// A counter that can start another round.
    Round,
    /// Puts `at` back in the slot `pc`.
    Slot,
    /// Puts `at` back as the current call.
    Frame,
}

#[derive(Clone, Copy)]
struct Way {
    turn: Turn,
    pc: u32,
    at: u32,
    low: u32,
}

/// A call of a group.
#[derive(Clone, Copy)]
struct Frame {
    next: u32,
    /// The call around it.
    outer: u32,
    /// A slot that gets this value when the call is over.
    slot: u32,
    value: u32,
}

#[derive(Default)]
pub struct Matcher {
    ways: Vec<Way>,
    /// Start and end of each group, then counters.
    pub slots: Vec<u32>,
    frames: Vec<Frame>,
    frame: u32,
    turns: u32,
    bodies: u32,
}

#[inline]
fn has(masks: &[u32], mask: usize, class: u8) -> bool {
    let class = usize::from(class);
    masks[mask * 5 + class / 32] >> (class % 32) & 1 == 1
}

#[inline]
pub fn word(value: usize) -> u32 {
    value as u32
}

/// A distance of 24 bits with a sign, in the high bits of a word.
#[inline]
fn moved(pc: usize, word: u32) -> usize {
    pc.wrapping_add_signed((word.cast_signed() >> 8) as isize)
}

fn decode(text: &[u8], at: usize) -> (u32, usize) {
    let first = u32::from(text[at]);
    let next = |i: usize| u32::from(text.get(at + i).copied().unwrap_or_default()) & 0x3f;
    match first {
        0..0x80 => (first, 1),
        0x80..0xe0 => ((first & 0x1f) << 6 | next(1), 2),
        0xe0..0xf0 => ((first & 0xf) << 12 | next(1) << 6 | next(2), 3),
        _ => ((first & 7) << 18 | next(1) << 12 | next(2) << 6 | next(3), 4),
    }
}

#[inline]
fn back(text: &[u8], mut at: usize) -> usize {
    at -= 1;
    while at > 0 && text[at] & 0xc0 == 0x80 {
        at -= 1;
    }
    at
}

fn is_listed(letters: &[u32], list: u32, code: u32) -> bool {
    let list = list as usize - LIST;
    let (start, count) = (letters[1 + list * 2] as usize, letters[2 + list * 2] as usize);
    let ranges = &letters[start..start + count * 2];
    let (mut low, mut high) = (0, count);
    while low < high {
        let middle = usize::midpoint(low, high);
        if code > ranges[middle * 2 + 1] {
            low = middle + 1;
        } else {
            high = middle;
        }
    }
    low < count && ranges[low * 2] <= code
}

/// The set of letters that make a word is always the first one.
const WORD_SET: usize = 0;

impl<'g> Program<'g> {
    /// The place behind a letter, when it is in the set.
    #[inline]
    fn one(&self, set: usize, line: Line, at: usize) -> Option<usize> {
        let class = line.class_at(at);
        if class < OTHER {
            return has(self.tables.sets, set, class).then_some(at + 1);
        }
        if class == NOTHING {
            return None;
        }
        let list = self.tables.sets[set * 5 + 4];
        let (code, size) = decode(line.text, at);
        let found = match list {
            0 => false,
            1 => true,
            _ => is_listed(self.tables.letters, list, code),
        };
        found.then_some(at + size)
    }

    fn is_edge(&self, line: Line, at: usize) -> bool {
        let before = match line.class_before(at) {
            NOTHING => false,
            OTHER => self.one(WORD_SET, line, back(line.text, at)).is_some(),
            class => has(self.tables.sets, WORD_SET, class),
        };
        before != self.one(WORD_SET, line, at).is_some()
    }
}

impl Matcher {
    /// Must be called before a line is searched.
    pub fn next_line(&mut self) {
        self.turns = 0;
    }

    /// Whether a pattern matches at a place. The slots then hold its groups.
    #[inline]
    pub fn matches(&mut self, program: &Program, line: Line, at: usize, start: Start, outer: &[String]) -> bool {
        self.slots.clear();
        self.slots.resize(program.slots, op::NO);
        self.slots[0] = word(at);
        self.ways.clear();
        self.frames.clear();
        self.frame = op::NO;
        self.bodies = 0;
        let end = self.run(program, line, 0, at, at, start, outer);
        self.slots[1] = end.map_or(op::NO, word);
        end.is_some()
    }

    fn save(&mut self, slot: usize, value: u32) {
        self.ways.push(Way {
            turn: Turn::Slot,
            pc: word(slot),
            at: self.slots[slot],
            low: 0,
        });
        self.slots[slot] = value;
    }

    fn enter(&mut self, frame: u32) {
        self.ways.push(Way {
            turn: Turn::Frame,
            pc: 0,
            at: self.frame,
            low: 0,
        });
        self.frame = frame;
    }

    fn wait(&mut self, turn: Turn, pc: usize, at: usize, low: usize) {
        self.ways.push(Way {
            turn,
            pc: word(pc),
            at: word(at),
            low: word(low),
        });
    }

    /// Forgets the other ways since a place on the stack. What they would put back stays.
    fn settle(&mut self, base: usize) {
        let mut kept = base;
        for i in base..self.ways.len() {
            if matches!(self.ways[i].turn, Turn::Slot | Turn::Frame) {
                self.ways[kept] = self.ways[i];
                kept += 1;
            }
        }
        self.ways.truncate(kept);
    }

    fn undo(&mut self, base: usize) {
        while self.ways.len() > base {
            let Some(way) = self.ways.pop() else { return };
            match way.turn {
                Turn::Slot => self.slots[way.pc as usize] = way.at,
                Turn::Frame => self.frame = way.at,
                _ => {}
            }
        }
    }

    /// Runs the body of a look or an atomic group.
    #[expect(clippy::too_many_arguments, reason = "all of it is needed at every step")]
    fn body(
        &mut self,
        program: &Program,
        line: Line,
        from: usize,
        begin: usize,
        origin: usize,
        start: Start,
        outer: &[String],
    ) -> Option<usize> {
        if self.bodies == MOST_BODIES {
            return None;
        }
        self.bodies += 1;
        let end = self.run(program, line, from, begin, origin, start, outer);
        self.bodies -= 1;
        end
    }

    /// Runs from an instruction until the pattern, or the body it is in, has matched. Gives the place where it ends.
    #[expect(clippy::too_many_arguments, reason = "all of it is needed at every step")]
    #[expect(clippy::too_many_lines, reason = "one arm for each instruction")]
    fn run(
        &mut self,
        program: &Program,
        line: Line,
        from: usize,
        begin: usize,
        origin: usize,
        start: Start,
        outer: &[String],
    ) -> Option<usize> {
        let base = self.ways.len();
        let (code, masks, text) = (program.code, program.tables.masks, line.text);
        let (mut pc, mut at) = (from, begin);
        loop {
            let instruction = code[pc];
            let operand = (instruction >> 8) as usize;
            match instruction & 0xff {
                op::MATCH => {
                    self.settle(base);
                    return Some(at);
                }
                op::TEXT => {
                    let end = at + operand;
                    let words = &code[pc + 1..pc + 1 + operand.div_ceil(4)];
                    if text.get(at..end).is_some_and(|bytes| is_text(bytes, words)) {
                        at = end;
                        pc += 1 + words.len();
                        continue;
                    }
                }
                op::TEXT_ANY_CASE => {
                    let end = at + operand;
                    let words = &code[pc + 1..pc + 1 + operand.div_ceil(4)];
                    if text.get(at..end).is_some_and(|bytes| is_text_any_case(bytes, words)) {
                        at = end;
                        pc += 1 + words.len();
                        continue;
                    }
                }
                op::ONE => {
                    if let Some(next) = program.one(operand, line, at) {
                        at = next;
                        pc += 1;
                        continue;
                    }
                }
                op::JUMP => {
                    pc = moved(pc, instruction);
                    continue;
                }
                op::SPLIT => {
                    self.wait(Turn::Go, moved(pc, instruction), at, 0);
                    pc += 1;
                    continue;
                }
                op::WHEN => {
                    pc = if has(masks, operand, line.class_at(at)) {
                        pc + 2
                    } else {
                        moved(pc, code[pc + 1] << 8)
                    };
                    continue;
                }
                op::SPLIT_WHEN => {
                    let other = moved(pc, code[pc + 1] << 8);
                    if has(masks, operand, line.class_at(at)) {
                        self.wait(Turn::Go, other, at, 0);
                        pc += 2;
                    } else {
                        pc = other;
                    }
                    continue;
                }
                op::RUN | op::RUN_ALL => {
                    let (min, max) = (code[pc + 2], code[pc + 3]);
                    if let Some((low, end)) = take(program, line, operand, at, min, max) {
                        if instruction & 0xff == op::RUN_ALL {
                            at = end;
                            pc += 4;
                            continue;
                        }
                        if let Some(next) = self.give_back(program, line, pc, end, low) {
                            at = next;
                            pc += 4;
                            continue;
                        }
                    }
                }
                op::RUN_SHORT => {
                    if let Some((_, end)) = take(program, line, operand, at, code[pc + 2], code[pc + 2])
                        && let Some(next) = self.stretch(program, line, pc, end, code[pc + 2])
                    {
                        at = next;
                        pc += 4;
                        continue;
                    }
                }
                op::SAVE => {
                    self.save(operand, word(at));
                    pc += 1;
                    continue;
                }
                op::KEEP => {
                    self.save(0, word(at));
                    pc += 1;
                    continue;
                }
                op::PLACE => {
                    let is_there = match instruction >> 8 {
                        place::LINE_START => at == 0 || text[at - 1] == b'\n' && at < text.len(),
                        place::LINE_END => at == text.len() || text[at] == b'\n',
                        place::TEXT_START => at == 0 && start.is_first_line,
                        place::TEXT_END => at == text.len() && text.last() != Some(&b'\n'),
                        place::LAST_LINE_END => at == text.len() || at + 1 == text.len() && text[at] == b'\n',
                        place::SEARCH_START => start.anchor == Some(at),
                        place::EDGE => program.is_edge(line, at),
                        place::NO_EDGE => !program.is_edge(line, at),
                        _ => false,
                    };
                    if is_there {
                        pc += 1;
                        continue;
                    }
                }
                op::AHEAD => {
                    let class = line.class_at(at);
                    if has(masks, code[pc + 1] as usize, class)
                        || has(masks, code[pc + 2] as usize, class)
                            && self.body(program, line, pc + 3, at, at, start, outer).is_some()
                    {
                        pc = moved(pc, instruction);
                        continue;
                    }
                }
                op::NOT_AHEAD => {
                    let class = line.class_at(at);
                    if !has(masks, code[pc + 1] as usize, class) {
                        let height = self.ways.len();
                        let found = has(masks, code[pc + 2] as usize, class)
                            && self.body(program, line, pc + 3, at, at, start, outer).is_some();
                        self.undo(height);
                        if !found {
                            pc = moved(pc, instruction);
                            continue;
                        }
                    }
                }
                op::BEHIND => {
                    let class = line.class_before(at);
                    if has(masks, code[pc + 1] as usize, class)
                        || has(masks, code[pc + 2] as usize, class)
                            && self.looks_back(program, line, pc, at, start, outer)
                    {
                        pc = moved(pc, instruction);
                        continue;
                    }
                }
                op::NOT_BEHIND => {
                    let class = line.class_before(at);
                    if !has(masks, code[pc + 1] as usize, class) {
                        let height = self.ways.len();
                        let found = has(masks, code[pc + 2] as usize, class)
                            && self.looks_back(program, line, pc, at, start, outer);
                        self.undo(height);
                        if !found {
                            pc = moved(pc, instruction);
                            continue;
                        }
                    }
                }
                op::BACK_AT_START => {
                    if at == origin {
                        self.settle(base);
                        return Some(at);
                    }
                }
                op::ATOMIC => {
                    if let Some(end) = self.body(program, line, pc + 1, at, at, start, outer) {
                        at = end;
                        pc = moved(pc, instruction);
                        continue;
                    }
                }
                op::REPEAT_GROUP | op::REPEAT_GROUP_ANY_CASE => {
                    let (from, to) = (self.slots[operand], self.slots[operand + 1]);
                    if from != op::NO && to != op::NO && from <= to {
                        let group = &text[from as usize..to as usize];
                        let there = text.get(at..at + group.len());
                        let is_same = match instruction & 0xff {
                            op::REPEAT_GROUP => there == Some(group),
                            _ => there.is_some_and(|there| there.eq_ignore_ascii_case(group)),
                        };
                        if is_same {
                            at += group.len();
                            pc += 1;
                            continue;
                        }
                    }
                }
                op::OUTER | op::OUTER_ANY_CASE => {
                    let group = outer.get(operand).map_or(&b""[..], String::as_bytes);
                    let there = text.get(at..at + group.len());
                    let is_same = match instruction & 0xff {
                        op::OUTER => there == Some(group),
                        _ => there.is_some_and(|there| there.eq_ignore_ascii_case(group)),
                    };
                    if is_same {
                        at += group.len();
                        pc += 1;
                        continue;
                    }
                }
                op::CALL => {
                    if self.frames.len() < DEEPEST {
                        let slot = code[pc + 1];
                        self.frames.push(Frame {
                            next: word(pc + 2),
                            outer: self.frame,
                            slot,
                            value: self.slots.get(slot as usize).copied().unwrap_or(op::NO),
                        });
                        self.enter(word(self.frames.len() - 1));
                        pc = moved(pc, instruction);
                        continue;
                    }
                }
                op::RETURN => {
                    let frame = self.frames[self.frame as usize];
                    self.enter(frame.outer);
                    if frame.slot != op::NO {
                        self.save(frame.slot as usize, frame.value);
                    }
                    pc = frame.next as usize;
                    continue;
                }
                op::ZERO => {
                    self.save(operand, 0);
                    pc += 1;
                    continue;
                }
                op::ROUND => {
                    let (min, max, is_lazy) = (code[pc + 1], code[pc + 2], code[pc + 4] == 1);
                    let rounds = self.slots[operand];
                    let exit = moved(pc, code[pc + 3] << 8);
                    if rounds >= max {
                        pc = exit;
                        continue;
                    }
                    if rounds >= min && is_lazy {
                        self.wait(Turn::Round, pc, at, 0);
                        pc = exit;
                        continue;
                    }
                    if rounds >= min {
                        self.wait(Turn::Go, exit, at, 0);
                    }
                    self.save(operand, rounds + 1);
                    pc += 5;
                    continue;
                }
                op::NO_PROGRESS => {
                    pc = if self.slots[operand] == word(at) {
                        moved(pc, code[pc + 1] << 8)
                    } else {
                        pc + 2
                    };
                    continue;
                }
                op::SWITCH => {
                    let class = usize::from(line.class_at(at));
                    let mask = &masks[operand * 5..operand * 5 + 5];
                    if mask[class / 32] >> (class % 32) & 1 == 1 {
                        let lower = mask[class / 32] & ((1 << (class % 32)) - 1);
                        let before: u32 = mask[..class / 32].iter().map(|word| word.count_ones()).sum();
                        let case = (before + lower.count_ones()) as usize;
                        pc = moved(pc, code[pc + 1 + case] << 8);
                        continue;
                    }
                }
                _ => {}
            }
            loop {
                if self.ways.len() == base {
                    return None;
                }
                let way = self.ways.pop()?;
                self.turns = self.turns.saturating_add(1);
                match way.turn {
                    Turn::Slot => self.slots[way.pc as usize] = way.at,
                    Turn::Frame => self.frame = way.at,
                    _ if self.turns > MOST_TURNS => {}
                    Turn::Go => {
                        (pc, at) = (way.pc as usize, way.at as usize);
                        break;
                    }
                    Turn::Run => {
                        pc = way.pc as usize;
                        let less = back(text, way.at as usize);
                        if let Some(next) = self.give_back(program, line, pc, less, way.low as usize) {
                            at = next;
                            pc += 4;
                            break;
                        }
                    }
                    Turn::Short => {
                        pc = way.pc as usize;
                        let set = (code[pc] >> 8) as usize;
                        if way.low < code[pc + 3]
                            && let Some(more) = program.one(set, line, way.at as usize)
                            && let Some(next) = self.stretch(program, line, pc, more, way.low + 1)
                        {
                            at = next;
                            pc += 4;
                            break;
                        }
                    }
                    Turn::Round => {
                        pc = way.pc as usize;
                        at = way.at as usize;
                        let slot = (code[pc] >> 8) as usize;
                        self.save(slot, self.slots[slot] + 1);
                        pc += 5;
                        break;
                    }
                }
            }
        }
    }

    /// Finds the last place in a run where the pattern can go on.
    #[inline]
    fn give_back(&mut self, program: &Program, line: Line, pc: usize, mut at: usize, low: usize) -> Option<usize> {
        let mask = program.code[pc + 1] as usize;
        while !has(program.tables.masks, mask, line.class_at(at)) {
            if at <= low {
                return None;
            }
            at = back(line.text, at);
        }
        if at > low {
            self.wait(Turn::Run, pc, at, low);
        }
        Some(at)
    }

    /// Finds the first place behind a short run where the pattern can go on.
    #[inline]
    fn stretch(&mut self, program: &Program, line: Line, pc: usize, mut at: usize, mut count: u32) -> Option<usize> {
        let (set, mask) = ((program.code[pc] >> 8) as usize, program.code[pc + 1] as usize);
        while !has(program.tables.masks, mask, line.class_at(at)) {
            if count >= program.code[pc + 3] {
                return None;
            }
            at = program.one(set, line, at)?;
            count += 1;
        }
        self.wait(Turn::Short, pc, at, count as usize);
        Some(at)
    }

    /// Tries the body of a look back from every place it can begin at.
    fn looks_back(
        &mut self,
        program: &Program,
        line: Line,
        pc: usize,
        at: usize,
        start: Start,
        outer: &[String],
    ) -> bool {
        let (min, max) = (program.code[pc + 3], program.code[pc + 4]);
        let mut from = at;
        let mut count = 0;
        loop {
            if count >= min && self.body(program, line, pc + 5, from, at, start, outer).is_some() {
                return true;
            }
            if from == 0 || count == max {
                return false;
            }
            from = back(line.text, from);
            count += 1;
        }
    }
}

/// Reads letters of a set. Gives the place behind the fewest that are needed, and the one behind all of them.
#[inline]
fn take(program: &Program, line: Line, set: usize, at: usize, min: u32, max: u32) -> Option<(usize, usize)> {
    let mut end = at;
    let mut low = at;
    let mut count = 0;
    while count < max {
        let class = line.class_at(end);
        if class < OTHER {
            if !has(program.tables.sets, set, class) {
                break;
            }
            end += 1;
        } else {
            let Some(next) = program.one(set, line, end) else {
                break;
            };
            end = next;
        }
        count += 1;
        if count == min {
            low = end;
        }
    }
    (count >= min).then_some((low, end))
}

#[inline]
fn is_text(bytes: &[u8], words: &[u32]) -> bool {
    bytes
        .chunks(4)
        .zip(words)
        .all(|(bytes, word)| *bytes == word.to_le_bytes()[..bytes.len()])
}

#[inline]
fn is_text_any_case(bytes: &[u8], words: &[u32]) -> bool {
    let is_same = |(byte, wanted): (&u8, &u8)| byte.to_ascii_lowercase() == *wanted;
    bytes
        .chunks(4)
        .zip(words)
        .all(|(bytes, word)| bytes.iter().zip(&word.to_le_bytes()).all(is_same))
}
