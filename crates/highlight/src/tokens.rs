//! Reads code line by line and gives every piece its style. The steps are those of vscode-textmate (MIT, Microsoft), so
//! that code gets the colours it has in VS Code.

use std::hash::{Hash, Hasher};

use rustc_hash::FxHashMap;

use crate::context::{Added, Context, END, split};
use crate::matcher::{Classes, Line, Matcher, NOTHING, Start, word};
use crate::memory::{Memory, START};
use crate::op::NO;
use crate::store::{Grammar, RULE_BITS, rule, test};
use crate::style::{Style, has_bit};
use crate::{dynamic, grammar, shared_context};

/// A piece of a line in one style, up to a place in the line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Piece {
    pub end: u32,
    pub role: u8,
    pub font: u8,
}

/// Rules inside captures inside rules: more than this is a mistake in a grammar.
const DEEPEST: usize = 60;

#[derive(Clone)]
pub struct Frame {
    rule: u32,
    context: &'static Context,
    /// Where the rule began, when that is on this line.
    entered: Option<usize>,
    /// What `\G` stood for before the rule began.
    anchor: Option<usize>,
    /// The match that began the rule reached the end of its line.
    to_line_end: bool,
    style: Style,
    content: Style,
    /// Texts from the match that began the rule, for the pattern that ends it.
    outer: Vec<String>,
}

/// Everything about a rule at the start of a line. Its context depends on the rule and the style of its content.
impl PartialEq for Frame {
    fn eq(&self, other: &Self) -> bool {
        self.rule == other.rule
            && self.to_line_end == other.to_line_end
            && self.style == other.style
            && self.content == other.content
            && self.outer == other.outer
    }
}

impl Hash for Frame {
    fn hash<H: Hasher>(&self, state: &mut H) {
        (self.rule, self.to_line_end, self.style, self.content).hash(state);
        self.outer.hash(state);
    }
}

struct Injection {
    is_first: bool,
    rule: u32,
    test: &'static [u32],
}

/// Reads code in one language. Can be used again for other code in it.
pub struct Reader {
    base: u32,
    root: Style,
    injections: Vec<Injection>,
    /// Which injections apply, by the scopes that were asked for.
    added: FxHashMap<[u64; 4], u32>,
    sets: Vec<Added>,
    contexts: FxHashMap<(u32, u32), &'static Context>,
    matcher: Matcher,
    classes: Classes,
    pieces: Vec<Piece>,
    done: usize,
    /// Lists for the groups of a match, to use again.
    spare: Vec<Vec<u32>>,
    memory: Option<Memory>,
}

/// A text with everything about it that stays the same while it is read.
#[derive(Clone, Copy)]
struct Place<'t> {
    text: &'t [u8],
    is_first_line: bool,
    depth: usize,
}

fn passes(test: &[u32], style: Style) -> bool {
    let mut answers: Vec<bool> = Vec::with_capacity(8);
    for step in test {
        let operand = (step >> 8) as usize;
        match step & 0xff {
            test::BIT => answers.push(has_bit(style.seen, u8::try_from(operand).unwrap_or_default())),
            test::NOT => {
                let last = answers.pop().unwrap_or_default();
                answers.push(!last);
            }
            kind => {
                let mut joined = answers.drain(answers.len() - operand..);
                let answer = match kind {
                    test::ALL => joined.all(|answer| answer),
                    test::ANY => joined.any(|answer| answer),
                    _ => false,
                };
                drop(joined);
                answers.push(answer);
            }
        }
    }
    answers.pop().unwrap_or_default()
}

fn group(groups: &[u32], slot: u32) -> Option<(usize, usize)> {
    let (start, end) = (*groups.get(slot as usize)?, *groups.get(slot as usize + 1)?);
    (start != NO && end != NO && start <= end).then_some((start as usize, end as usize))
}

impl Reader {
    pub fn new(base: u32) -> Self {
        let own = grammar(base);
        let injections = own.injections().into_iter().map(|(priority, rule, test)| Injection {
            is_first: priority < 0,
            rule,
            test,
        });
        Reader {
            base,
            injections: injections.collect(),
            root: own.enter(own.rule(0)[rule::NAME], Style::default(), |_, style| style),
            added: FxHashMap::default(),
            sets: Vec::new(),
            contexts: FxHashMap::default(),
            matcher: Matcher::default(),
            classes: Classes::default(),
            pieces: Vec::new(),
            done: 0,
            spare: Vec::new(),
            memory: None,
        }
    }

    /// The pieces of every line.
    pub fn read(&mut self, code: &str) -> Vec<Vec<Piece>> {
        let mut memory = self.memory.take().unwrap_or_else(|| Memory::new(self.start()));
        memory.tidy();
        let mut stack = Vec::new();
        let mut text = Vec::new();
        let (mut state, mut stack_state) = (START, None);
        let lines = code.split('\n').map(|line| {
            let line = line.strip_suffix('\r').unwrap_or(line);
            if let Some((pieces, next)) = memory.line(state, line) {
                state = next;
                return pieces.to_vec();
            }
            if stack_state != Some(state) {
                stack.clear();
                stack.extend_from_slice(memory.state(state));
            }
            text.clear();
            text.extend_from_slice(line.as_bytes());
            text.push(b'\n');
            self.line(&text, state == START, &mut stack);
            state = memory.keep(state, line, &self.pieces, &stack);
            stack_state = Some(state);
            self.pieces.clone()
        });
        let lines = lines.collect();
        self.memory = Some(memory);
        lines
    }

    /// The rules that are open where code begins.
    fn start(&mut self) -> Vec<Frame> {
        let rule = self.base << RULE_BITS;
        vec![Frame {
            rule,
            context: self.context(rule, self.root),
            entered: None,
            anchor: None,
            to_line_end: false,
            style: self.root,
            content: self.root,
            outer: Vec::new(),
        }]
    }

    fn line(&mut self, text: &[u8], is_first_line: bool, stack: &mut Vec<Frame>) {
        let mut classes = std::mem::take(&mut self.classes);
        classes.read(text);
        self.matcher.next_line();
        self.done = 0;
        self.pieces.clear();
        let place = Place {
            text,
            is_first_line,
            depth: 0,
        };
        let (from, anchor) = self.continue_rules(place, &mut classes, stack);
        self.part(place, &mut classes, from, anchor, stack);
        self.classes = classes;
        for frame in stack.iter_mut() {
            (frame.entered, frame.anchor) = (None, None);
        }
        let end = word(text.len() - 1);
        if let Some(last) = self.pieces.last_mut() {
            last.end = last.end.min(end);
        }
        let start = match self.pieces.as_slice() {
            [.., before, _] => before.end,
            _ => 0,
        };
        if self.pieces.last().is_some_and(|last| last.end == start) {
            self.pieces.pop();
        }
    }

    /// The patterns inside a rule, together with those that are injected for the scopes around it.
    fn context(&mut self, rule: u32, style: Style) -> &'static Context {
        let set = if self.injections.is_empty() {
            0
        } else if let Some(set) = self.added.get(&style.seen) {
            *set
        } else {
            let rules = |is_first| {
                let fitting = self
                    .injections
                    .iter()
                    .filter(|one| one.is_first == is_first && passes(one.test, style));
                fitting.map(|one| one.rule).collect()
            };
            let added = Added {
                before: rules(true),
                behind: rules(false),
            };
            let known = self.sets.iter().position(|set| *set == added).unwrap_or_else(|| {
                self.sets.push(added);
                self.sets.len() - 1
            });
            let set = u32::try_from(known).unwrap_or_default();
            self.added.insert(style.seen, set);
            set
        };
        let (base, sets) = (self.base, &self.sets);
        self.contexts.entry((rule, set)).or_insert_with(|| {
            let nothing = Added::default();
            shared_context(rule, base, sets.get(set as usize).unwrap_or(&nothing))
        })
    }

    /// Gives everything up to a place this style.
    fn produce(&mut self, style: Style, end: usize) {
        if end <= self.done {
            return;
        }
        self.done = end;
        let end = word(end);
        match self.pieces.last_mut() {
            Some(last) if last.role == style.role && last.font == style.font => last.end = end,
            _ => self.pieces.push(Piece {
                end,
                role: style.role,
                font: style.font,
            }),
        }
    }

    /// The groups of the last match. The matcher gets another list for the next one.
    fn groups(&mut self) -> Vec<u32> {
        std::mem::replace(&mut self.matcher.slots, self.spare.pop().unwrap_or_default())
    }

    /// Reads a text from a place to its end. Leaves no more rules than there were at the start, minus the last one.
    fn part(
        &mut self,
        mut place: Place,
        classes: &mut Classes,
        mut at: usize,
        mut anchor: Option<usize>,
        stack: &mut Vec<Frame>,
    ) {
        let text = place.text;
        while let Some(frame) = stack.last() {
            let line = Line { text, classes };
            let start = Start {
                is_first_line: place.is_first_line,
                anchor: anchor.filter(|anchor| *anchor == at),
            };
            let around = frame.content;
            let found = frame.context.search(&mut self.matcher, line, at, start, &frame.outer);
            let Some(found) = found else {
                self.produce(around, text.len());
                return;
            };
            let groups = self.groups();
            let has_moved = found.end > at;
            self.produce(around, found.start);
            if found.rule == END {
                let (own, number) = split(frame.rule);
                let (own, style) = (grammar(own), frame.style);
                let captures = own.rule(number)[rule::END_CAPTURES];
                self.captures(own, captures, place, classes, style, &groups);
                self.produce(style, found.end);
                self.spare.push(groups);
                let Some(popped) = stack.pop() else { return };
                anchor = popped.anchor;
                if !has_moved && popped.entered == Some(at) {
                    self.produce(popped.style, text.len());
                    stack.push(Frame {
                        content: popped.style,
                        context: self.context(popped.rule, popped.style),
                        ..popped
                    });
                    return;
                }
            } else {
                let (own, number) = split(found.rule);
                let own = grammar(own);
                let words = own.rule(number);
                let name = |template: &str, style: Style| dynamic(template, text, &groups, style);
                let style = own.enter(words[rule::NAME], around, name);
                let captures = words[rule::BEGIN_CAPTURES];
                self.captures(own, captures, place, classes, style, &groups);
                self.produce(style, found.end);
                if words[rule::KIND] & rule::KINDS == rule::MATCH {
                    if !has_moved {
                        if stack.len() > 1 {
                            stack.pop();
                        }
                        let rest = stack.last().map_or(around, |frame| frame.content);
                        self.produce(rest, text.len());
                        return;
                    }
                    self.spare.push(groups);
                } else {
                    if !has_moved && is_inside(stack, found.rule, at) {
                        self.produce(around, text.len());
                        return;
                    }
                    let outer = own.list(words[rule::OUTER], 1).map(|slot| {
                        let range = group(&groups, slot[0]).unwrap_or_default();
                        String::from_utf8_lossy(&text[range.0..range.1]).into_owned()
                    });
                    let content = own.enter(words[rule::CONTENT], style, name);
                    stack.push(Frame {
                        rule: found.rule,
                        context: self.context(found.rule, content),
                        entered: Some(at),
                        anchor,
                        to_line_end: found.end == text.len(),
                        style,
                        content,
                        outer: outer.collect(),
                    });
                    self.spare.push(groups);
                    anchor = Some(found.end);
                }
            }
            if has_moved {
                at = found.end;
                place.is_first_line = false;
            }
        }
    }

    /// Leaves the rules whose line pattern does not match this line. Gives the place to go on and the anchor.
    fn continue_rules(
        &mut self,
        mut place: Place,
        classes: &mut Classes,
        stack: &mut Vec<Frame>,
    ) -> (usize, Option<usize>) {
        let mut at = 0;
        let mut anchor = stack.last().filter(|frame| frame.to_line_end).map(|_| 0);
        for i in 0..stack.len() {
            let (own, number) = split(stack[i].rule);
            let own = grammar(own);
            let words = own.rule(number);
            if words[rule::KIND] & rule::KINDS != rule::BEGIN_WHILE {
                continue;
            }
            let line = Line {
                text: place.text,
                classes,
            };
            let start = Start {
                is_first_line: place.is_first_line,
                anchor: anchor.filter(|anchor| *anchor == at),
            };
            let context = own.line_context(number, || Context::of_while(stack[i].rule));
            let Some(found) = context.search(&mut self.matcher, line, at, start, &stack[i].outer) else {
                stack.truncate(i);
                break;
            };
            let groups = self.groups();
            let content = stack[i].content;
            self.produce(content, found.start);
            self.captures(own, words[rule::END_CAPTURES], place, classes, content, &groups);
            self.produce(content, found.end);
            self.spare.push(groups);
            anchor = Some(found.end);
            if found.end > at {
                at = found.end;
                place.is_first_line = false;
            }
        }
        (at, anchor)
    }

    /// Gives the groups of a match their styles. A group can have patterns of its own.
    fn captures(
        &mut self,
        own: &'static Grammar,
        list: u32,
        place: Place,
        classes: &mut Classes,
        around: Style,
        groups: &[u32],
    ) {
        if list == NO || place.depth > DEEPEST {
            return;
        }
        let end = groups[1] as usize;
        let mut open: Vec<(Style, usize)> = Vec::new();
        for capture in own.list(list, 4) {
            let &[slot, name, content, patterns] = capture else {
                continue;
            };
            let Some((from, to)) = group(groups, slot).filter(|(from, to)| from < to) else {
                continue;
            };
            if from > end {
                break;
            }
            while let Some((style, until)) = open.pop_if(|(_, until)| *until <= from) {
                self.produce(style, until);
            }
            let outside = open.last().map_or(around, |(style, _)| *style);
            self.produce(outside, from);
            let dynamic_name = |template: &str, style: Style| dynamic(template, place.text, groups, style);
            if patterns == NO {
                open.push((own.enter(name, outside, dynamic_name), to));
                continue;
            }
            let style = own.enter(name, around, dynamic_name);
            let inner = own.enter(content, style, dynamic_name);
            let context = self.context(patterns, inner);
            let frame = |entered, style, content| Frame {
                rule: patterns,
                context,
                entered,
                anchor: None,
                to_line_end: false,
                style,
                content,
                outer: Vec::new(),
            };
            let mut inside = vec![frame(None, around, around), frame(Some(from), style, inner)];
            let behind = [classes.bytes[to + 1], classes.bytes[to + 2]];
            classes.bytes[to + 1..to + 3].fill(NOTHING);
            let part = Place {
                text: &place.text[..to],
                is_first_line: place.is_first_line && from == 0,
                depth: place.depth + 1,
            };
            self.part(part, classes, from, None, &mut inside);
            classes.bytes[to + 1..to + 3].copy_from_slice(&behind);
        }
        while let Some((style, until)) = open.pop() {
            self.produce(style, until);
        }
    }
}

/// Whether a rule would begin again at the place where it just began.
fn is_inside(stack: &[Frame], rule: u32, at: usize) -> bool {
    let here = stack.iter().rev().take_while(|frame| frame.entered == Some(at));
    here.take(DEEPEST).any(|frame| frame.rule == rule)
}
