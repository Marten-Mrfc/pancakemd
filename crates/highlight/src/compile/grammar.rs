//! Turns TextMate grammars into rules that point at compiled patterns.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::atomic::{AtomicUsize, Ordering};

use serde_json::{Map, Value};

use super::injection;
use super::program::{Program, compile, outer_groups, slots_of};
use super::syntax::{self, Node, Pattern};
use super::tables::{Letters, Tables};
use super::view::View;
use crate::op::NO;
use crate::store::{self, BASE, RULE_BITS, effect, part, program, rule};
use crate::style::{Effect, Questions, Rule};

/// A grammar as it comes from the package with all grammars.
pub struct Source {
    /// The name people know it by, then its other names.
    pub names: Vec<String>,
    pub scope: String,
    /// Scopes of grammars that this one adds patterns to.
    pub inject_to: Vec<String>,
    pub json: Value,
}

/// A rule before its patterns are compiled.
#[derive(Default)]
struct Draft<'s> {
    kind: u32,
    name: Option<&'s str>,
    content: Option<&'s str>,
    begin: Option<&'s str>,
    end: Option<&'s str>,
    begin_captures: Vec<Capture<'s>>,
    end_captures: Vec<Capture<'s>>,
    patterns: Vec<u32>,
    /// A pattern in the list means a grammar or a rule that does not exist.
    has_gaps: bool,
}

struct Capture<'s> {
    group: u32,
    name: Option<&'s str>,
    content: Option<&'s str>,
    rule: u32,
}

struct Drafts<'s> {
    /// The whole grammar is the first rule.
    rules: Vec<Draft<'s>>,
    /// Numbers of rules by the place of their JSON in memory.
    known: HashMap<usize, u32>,
}

/// Names of rules that a pattern can include, nearest first.
type Names<'s> = Vec<&'s Map<String, Value>>;

struct Builder<'s> {
    sources: &'s [Source],
    scopes: HashMap<&'s str, u32>,
    drafts: Vec<Drafts<'s>>,
}

#[derive(Default)]
pub struct Compiled {
    /// The words of each grammar, see `store`.
    pub grammars: Vec<Vec<u32>>,
    pub letters: Vec<u32>,
    pub questions: Vec<Vec<String>>,
    pub problems: Vec<String>,
}

fn number(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(NO)
}

impl<'s> Builder<'s> {
    fn new(sources: &'s [Source]) -> Self {
        let scopes = sources
            .iter()
            .enumerate()
            .map(|(i, source)| (source.scope.as_str(), number(i)));
        Builder {
            sources,
            scopes: scopes.collect(),
            drafts: sources
                .iter()
                .map(|_| Drafts {
                    rules: vec![Draft::default()],
                    known: HashMap::new(),
                })
                .collect(),
        }
    }

    fn names_of(&self, grammar: u32) -> Names<'s> {
        let repository = self.sources[grammar as usize].json.get("repository");
        repository.and_then(Value::as_object).into_iter().collect()
    }

    fn root(&mut self, grammar: u32) -> u32 {
        let names = self.names_of(grammar);
        self.rule(grammar, &self.sources[grammar as usize].json, &names)
    }

    fn rule(&mut self, grammar: u32, json: &'s Value, names: &Names<'s>) -> u32 {
        let known = &mut self.drafts[grammar as usize];
        if let Some(place) = known.known.get(&std::ptr::from_ref(json).addr()) {
            return grammar << RULE_BITS | place;
        }
        let is_root = json.get("scopeName").is_some();
        let place = if is_root { 0 } else { known.rules.len() };
        known.known.insert(std::ptr::from_ref(json).addr(), number(place));
        if !is_root {
            known.rules.push(Draft::default());
        }
        let draft = self.draft(grammar, json, names);
        self.drafts[grammar as usize].rules[place] = draft;
        grammar << RULE_BITS | number(place)
    }

    fn draft(&mut self, grammar: u32, json: &'s Value, names: &Names<'s>) -> Draft<'s> {
        let text = |key: &str| json.get(key).and_then(Value::as_str);
        let mut draft = Draft {
            kind: rule::LIST,
            name: text("name").filter(|name| !name.is_empty()),
            content: text("contentName").filter(|name| !name.is_empty()),
            begin: text("begin"),
            end: None,
            begin_captures: Vec::new(),
            end_captures: Vec::new(),
            patterns: Vec::new(),
            has_gaps: false,
        };
        if json.get("scopeName").is_some() {
            draft.name = Some(&self.sources[grammar as usize].scope);
            draft.begin = None;
        } else if let Some(pattern) = text("match").filter(|pattern| !pattern.is_empty()) {
            draft.kind = rule::MATCH;
            draft.begin = Some(pattern);
            draft.begin_captures = self.captures(grammar, json.get("captures"), names);
            return draft;
        }
        if draft.begin.is_none() {
            let mut names = names.clone();
            if let Some(own) = json.get("repository").and_then(Value::as_object) {
                names.insert(0, own);
            }
            match (json.get("patterns").and_then(Value::as_array), json.get("include")) {
                (Some(patterns), _) => self.patterns(grammar, patterns, &names, &mut draft),
                (None, Some(_)) => self.patterns(grammar, std::slice::from_ref(json), &names, &mut draft),
                _ => {}
            }
            return draft;
        }
        let captures = |key: &str| json.get(key).or_else(|| json.get("captures"));
        draft.begin_captures = self.captures(grammar, captures("beginCaptures"), names);
        if let Some(pattern) = text("while") {
            draft.kind = rule::BEGIN_WHILE;
            draft.end = Some(pattern);
            draft.end_captures = self.captures(grammar, captures("whileCaptures"), names);
        } else {
            draft.kind = rule::BEGIN_END;
            draft.end = Some(text("end").unwrap_or("\u{fdd0}"));
            draft.end_captures = self.captures(grammar, captures("endCaptures"), names);
            if json
                .get("applyEndPatternLast")
                .is_some_and(|last| !matches!(last, Value::Bool(false)) && last != 0)
            {
                draft.kind |= rule::END_LAST;
            }
        }
        if let Some(patterns) = json.get("patterns").and_then(Value::as_array) {
            self.patterns(grammar, patterns, names, &mut draft);
        }
        draft
    }

    fn patterns(&mut self, grammar: u32, patterns: &'s [Value], names: &Names<'s>, draft: &mut Draft<'s>) {
        for pattern in patterns {
            let found = match pattern.get("include").and_then(Value::as_str) {
                Some(include) => self.included(grammar, include, names),
                None => Some(self.rule(grammar, pattern, names)),
            };
            match found {
                Some(rule) => draft.patterns.push(rule),
                None => draft.has_gaps = true,
            }
        }
    }

    fn included(&mut self, grammar: u32, include: &str, names: &Names<'s>) -> Option<u32> {
        if include == "$base" {
            return Some(BASE);
        }
        if include == "$self" {
            return Some(self.root(grammar));
        }
        if let Some(name) = include.strip_prefix('#') {
            let json = names.iter().find_map(|names| names.get(name))?;
            return Some(self.rule(grammar, json, names));
        }
        let (scope, name) = include.split_once('#').unwrap_or((include, ""));
        let other = *self.scopes.get(scope)?;
        if name.is_empty() {
            return Some(self.root(other));
        }
        let names = self.names_of(other);
        let json = names.first()?.get(name)?;
        Some(self.rule(other, json, &names))
    }

    fn captures(&mut self, grammar: u32, json: Option<&'s Value>, names: &Names<'s>) -> Vec<Capture<'s>> {
        let entries: Vec<(u32, &'s Value)> = match json {
            Some(Value::Object(map)) => map
                .iter()
                .filter_map(|(key, value)| Some((key.parse().ok()?, value)))
                .collect(),
            Some(Value::Array(list)) => list.iter().enumerate().map(|(i, value)| (number(i), value)).collect(),
            _ => Vec::new(),
        };
        let mut captures: Vec<Capture> = Vec::with_capacity(entries.len());
        for (group, value) in entries {
            let text = |key: &str| value.get(key).and_then(Value::as_str).filter(|name| !name.is_empty());
            let has_patterns = value.get("patterns").is_some_and(Value::is_array);
            let capture = Capture {
                group,
                name: text("name"),
                content: text("contentName"),
                rule: if has_patterns {
                    self.rule(grammar, value, names)
                } else {
                    NO
                },
            };
            if capture.name.is_some() || has_patterns {
                captures.push(capture);
            }
        }
        captures.sort_by_key(|capture| capture.group);
        captures
    }

    /// Takes out rules that only point at things that do not exist.
    fn drop_empty(&mut self) {
        loop {
            let mut empty = BTreeSet::new();
            for (i, drafts) in self.drafts.iter().enumerate() {
                for (place, draft) in drafts.rules.iter().enumerate() {
                    if draft.has_gaps && draft.patterns.is_empty() && draft.kind & rule::KINDS != rule::MATCH {
                        empty.insert(number(i) << RULE_BITS | number(place));
                    }
                }
            }
            let mut has_changed = false;
            for draft in self.drafts.iter_mut().flat_map(|drafts| &mut drafts.rules) {
                let before = draft.patterns.len();
                draft.patterns.retain(|pattern| !empty.contains(pattern));
                if draft.patterns.len() < before {
                    draft.has_gaps = true;
                    has_changed = true;
                }
            }
            if !has_changed {
                return;
            }
        }
    }

    /// Rules whose patterns, through lists only, reach the grammar that the code is in.
    fn users_of_base(&self) -> BTreeSet<u32> {
        let mut found = BTreeSet::new();
        loop {
            let before = found.len();
            for (i, drafts) in self.drafts.iter().enumerate() {
                for (place, draft) in drafts.rules.iter().enumerate() {
                    let is_list = |rule: u32| {
                        let drafts = &self.drafts[(rule >> RULE_BITS) as usize];
                        drafts.rules[(rule & 0xffff) as usize].kind & rule::KINDS == rule::LIST
                    };
                    let reaches = |rule: &u32| *rule == BASE || found.contains(rule) && is_list(*rule);
                    if draft.patterns.iter().any(reaches) {
                        found.insert(number(i) << RULE_BITS | number(place));
                    }
                }
            }
            if found.len() == before {
                return found;
            }
        }
    }
}

/// Everything that belongs to one grammar while it is written.
struct Writer<'t> {
    tables: Tables,
    questions: &'t Questions,
    theme: &'t [Rule<u8>],
    code: Vec<u32>,
    programs: Vec<[u32; program::SIZE]>,
    known_programs: HashMap<Vec<u32>, u32>,
    known_code: HashMap<Vec<u32>, u32>,
    lists: Vec<u32>,
    known_lists: HashMap<Vec<u32>, u32>,
    texts: Vec<u32>,
    problems: Vec<String>,
    grammar: String,
}

/// The groups that a name asks for, with the text around them.
fn parts_of(name: &str) -> Vec<(String, u32, String)> {
    let mut found = Vec::new();
    let mut before = String::new();
    let mut rest = name;
    while let Some(place) = rest.find('$') {
        before.push_str(&rest[..place]);
        let after = &rest[place + 1..];
        let digits = |text: &str| text.chars().take_while(char::is_ascii_digit).count();
        let plain = digits(after);
        if plain > 0 {
            found.push((
                std::mem::take(&mut before),
                after[..plain].parse().unwrap_or(0),
                String::new(),
            ));
            rest = &after[plain..];
            continue;
        }
        let inside = after.strip_prefix('{').and_then(|inside| inside.split_once('}'));
        let parts = inside.and_then(|(inside, rest)| {
            let (group, change) = inside.split_once(":/")?;
            Some((group.parse().ok()?, change.to_string(), rest))
        });
        if let Some((group, change, after)) = parts {
            found.push((std::mem::take(&mut before), group, change));
            rest = after;
            continue;
        }
        before.push('$');
        rest = after;
    }
    before.push_str(rest);
    found.push((before, NO, String::new()));
    found
}

fn groups_in<'n>(names: impl Iterator<Item = Option<&'n str>>) -> BTreeSet<u32> {
    let parts = names.flatten().flat_map(parts_of);
    parts.map(|(_, group, _)| group).filter(|group| *group != NO).collect()
}

impl Writer<'_> {
    fn list(&mut self, words: Vec<u32>) -> u32 {
        let next = number(self.lists.len());
        let place = *self.known_lists.entry(words.clone()).or_insert(next);
        if place == next {
            self.lists.extend(words);
        }
        place
    }

    fn effect(&self, scope: &str) -> Effect {
        self.questions.effect(self.theme, scope)
    }

    /// Whether the text of a group can change the colours that belong to a scope.
    fn depends(&self, parts: &[(String, u32, String)]) -> bool {
        let (first, _, _) = &parts[0];
        let rules = self.theme.iter().map(|rule| &rule.scope);
        let asked = self.questions.paths.iter().flatten();
        let mut wanted = rules
            .chain(asked)
            .chain(self.theme.iter().flat_map(|rule| &rule.parents));
        wanted.any(|wanted| wanted.len() > first.len() && wanted.starts_with(first.as_str()))
    }

    fn name(&mut self, name: Option<&str>, slots: &BTreeMap<u32, u32>) -> u32 {
        let Some(name) = name else { return NO };
        let mut words = vec![0];
        for scope in name.split(' ').filter(|scope| !scope.is_empty()) {
            words[0] += 1;
            let parts = parts_of(scope);
            if parts.len() > 1 && self.depends(&parts) {
                let mut template = String::new();
                for (before, group, change) in &parts {
                    template.push_str(before);
                    if let Some(slot) = slots.get(group) {
                        let change = if change.is_empty() {
                            String::new()
                        } else {
                            format!(":/{change}")
                        };
                        template.push_str(&format!("${{{slot}{change}}}"));
                    }
                }
                let bytes = template.as_bytes();
                words.extend([effect::DYNAMIC, number(self.texts.len()), number(bytes.len())]);
                for bytes in bytes.chunks(4) {
                    let mut word = [0; 4];
                    word[..bytes.len()].copy_from_slice(bytes);
                    self.texts.push(u32::from_le_bytes(word));
                }
                continue;
            }
            let filled: String = parts
                .iter()
                .map(|(before, group, _)| before.clone() + if *group == NO { "" } else { "*" })
                .collect();
            words.extend(store::effect_words(&self.effect(&filled)));
        }
        self.list(words)
    }

    fn read(&mut self, source: &str, is_end: bool) -> Pattern {
        syntax::parse(source, is_end).unwrap_or_else(|problem| {
            self.problems.push(format!("{}: {problem}", self.grammar));
            Pattern {
                root: Node::Fail,
                groups: 0,
            }
        })
    }

    /// Gives the number of the program and the slots of its groups.
    fn program(&mut self, pattern: &Pattern, used: &BTreeSet<u32>, outer: &[u32]) -> (u32, BTreeMap<u32, u32>) {
        let used: BTreeSet<u32> = used.iter().copied().filter(|group| *group <= pattern.groups).collect();
        let Program {
            code,
            slots,
            view,
            only_at_start,
            need,
        } = compile(pattern, &used, outer, &mut self.tables);
        let View {
            before,
            at,
            next,
            solid,
            sign,
            ..
        } = view;
        let next_code = number(self.code.len());
        let start = *self.known_code.entry(code.clone()).or_insert(next_code);
        if start == next_code {
            self.code.extend(&code);
        }
        let record = [
            start,
            number(code.len()),
            slots | if only_at_start { program::AT_START } else { 0 },
            self.tables.mask(before),
            self.tables.mask(at),
            self.tables.mask(next),
            self.tables.mask(solid),
            self.tables.mask(sign),
            self.tables.mask(need),
        ];
        let next_program = number(self.programs.len());
        let place = *self.known_programs.entry(record.to_vec()).or_insert(next_program);
        if place == next_program {
            self.programs.push(record);
        }
        (place, slots_of(&used))
    }

    fn captures(&mut self, captures: &[Capture], slots: &BTreeMap<u32, u32>) -> u32 {
        let mut words = vec![0];
        for capture in captures {
            let Some(slot) = slots.get(&capture.group) else {
                continue;
            };
            let name = self.name(capture.name, slots);
            let content = self.name(capture.content, slots);
            words[0] += 1;
            words.extend([*slot, name, content, capture.rule]);
        }
        if words[0] == 0 { NO } else { self.list(words) }
    }

    fn rule(&mut self, draft: &Draft, uses_base: bool) -> [u32; rule::SIZE] {
        let names_of = |captures: &[Capture]| -> Vec<Option<String>> {
            let names = captures.iter().flat_map(|capture| [capture.name, capture.content]);
            names.map(|name| name.map(str::to_string)).collect()
        };
        let end = draft.end.map(|source| self.read(source, true));
        let outer = end.as_ref().map(outer_groups).unwrap_or_default();
        let mut used = groups_in(names_of(&draft.begin_captures).iter().map(Option::as_deref));
        used.extend(groups_in([draft.name, draft.content].into_iter()));
        used.extend(draft.begin_captures.iter().map(|capture| capture.group));
        used.extend(&outer);
        let begin = draft.begin.map(|source| self.read(source, false));
        let (begin, slots) = match &begin {
            Some(pattern) => self.program(pattern, &used, &[]),
            None => (NO, slots_of(&BTreeSet::new())),
        };
        let mut used = groups_in(names_of(&draft.end_captures).iter().map(Option::as_deref));
        used.extend(draft.end_captures.iter().map(|capture| capture.group));
        let (end, end_slots) = match &end {
            Some(pattern) => self.program(pattern, &used, &outer),
            None => (NO, BTreeMap::new()),
        };
        let mut words = [NO; rule::SIZE];
        words[rule::KIND] = draft.kind | if uses_base { rule::USES_BASE } else { 0 };
        words[rule::NAME] = self.name(draft.name, &slots);
        words[rule::CONTENT] = self.name(draft.content, &slots);
        words[rule::BEGIN] = begin;
        words[rule::END] = end;
        words[rule::BEGIN_CAPTURES] = self.captures(&draft.begin_captures, &slots);
        words[rule::END_CAPTURES] = self.captures(&draft.end_captures, &end_slots);
        if !draft.patterns.is_empty() {
            let count = [number(draft.patterns.len())];
            words[rule::PATTERNS] = self.list(count.iter().chain(&draft.patterns).copied().collect());
        }
        if !outer.is_empty() {
            let missing = NO - 1;
            let slots = outer.iter().map(|group| slots.get(group).copied().unwrap_or(missing));
            let count = [number(outer.len())];
            words[rule::OUTER] = self.list(count.into_iter().chain(slots).collect());
        }
        words
    }
}

/// Compiles all grammars for a theme whose colours are roles.
pub fn all(sources: &[Source], theme: &[Rule<u8>]) -> Compiled {
    let mut builder = Builder::new(sources);
    let mut questions = Questions::default();
    for rule in theme.iter().filter(|rule| !rule.parents.is_empty()) {
        questions.bit(&rule.parents);
    }
    for i in 0..sources.len() {
        builder.root(number(i));
    }
    let mut injections: Vec<Vec<(i32, u32, Vec<u32>)>> = Vec::with_capacity(sources.len());
    for (i, source) in sources.iter().enumerate() {
        let mut found = Vec::new();
        let own = source.json.get("injections").and_then(Value::as_object);
        for (selector, json) in own.into_iter().flatten() {
            let names = builder.names_of(number(i));
            let rule = builder.rule(number(i), json, &names);
            let parsed = injection::parse(selector, &mut questions);
            found.extend(parsed.into_iter().map(|one| (one.priority, rule, one.test)));
        }
        for (other, adds) in sources.iter().enumerate() {
            let fits = |scope: &String| crate::style::is_kind_of(&source.scope, scope);
            let selector = adds.json.get("injectionSelector").and_then(Value::as_str);
            let Some(selector) = selector.filter(|_| adds.inject_to.iter().any(fits)) else {
                continue;
            };
            let rule = builder.root(number(other));
            let parsed = injection::parse(selector, &mut questions);
            found.extend(parsed.into_iter().map(|one| (one.priority, rule, one.test)));
        }
        found.sort_by_key(|(priority, ..)| *priority);
        injections.push(found);
    }
    builder.drop_empty();
    let users = builder.users_of_base();
    let shared = Shared {
        questions: &questions,
        theme,
        users: &users,
    };
    let next = AtomicUsize::new(0);
    let threads = std::thread::available_parallelism().map_or(1, usize::from);
    let mut written: Vec<(usize, Written)> = std::thread::scope(|scope| {
        let work = || {
            let mut done = Vec::new();
            loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                let Some(drafts) = builder.drafts.get(i) else {
                    return done;
                };
                done.push((i, shared.write(number(i), &sources[i].scope, drafts, &injections[i])));
            }
        };
        let threads: Vec<_> = (0..threads).map(|_| scope.spawn(work)).collect();
        threads
            .into_iter()
            .flat_map(|thread| thread.join().unwrap_or_else(|panic| std::panic::resume_unwind(panic)))
            .collect()
    });
    written.sort_by_key(|(i, _)| *i);
    let mut letters = Letters::default();
    let mut compiled = Compiled::default();
    for (_, mut one) in written {
        letters.join(&mut one.tables);
        one.parts[part::SETS] = one.tables.sets.iter().flatten().copied().collect();
        let mut words = Vec::new();
        let mut at = part::COUNT;
        for part in &one.parts {
            words.push(number(at));
            at += part.len();
        }
        words.extend(one.parts.into_iter().flatten());
        compiled.grammars.push(words);
        compiled.problems.append(&mut one.problems);
    }
    compiled.letters = letters.words();
    compiled.questions = questions.paths;
    compiled
}

/// What the grammars need of each other, and of the theme.
struct Shared<'t> {
    questions: &'t Questions,
    theme: &'t [Rule<u8>],
    /// Rules that depend on the grammar that the code is in.
    users: &'t BTreeSet<u32>,
}

struct Written {
    parts: [Vec<u32>; part::COUNT],
    tables: Tables,
    problems: Vec<String>,
}

impl Shared<'_> {
    fn write(&self, own: u32, scope: &str, drafts: &Drafts, injections: &[(i32, u32, Vec<u32>)]) -> Written {
        let mut writer = Writer {
            tables: Tables::default(),
            questions: self.questions,
            theme: self.theme,
            code: Vec::new(),
            programs: Vec::new(),
            known_programs: HashMap::new(),
            known_code: HashMap::new(),
            lists: Vec::new(),
            known_lists: HashMap::new(),
            texts: Vec::new(),
            problems: Vec::new(),
            grammar: scope.to_string(),
        };
        writer.tables.set(&syntax::word());
        let mut parts: [Vec<u32>; part::COUNT] = std::array::from_fn(|_| Vec::new());
        for (place, draft) in drafts.rules.iter().enumerate() {
            let uses_base = self.users.contains(&(own << RULE_BITS | number(place)));
            parts[part::RULES].extend(writer.rule(draft, uses_base));
        }
        parts[part::PROGRAMS] = writer.programs.into_iter().flatten().collect();
        parts[part::MASKS] = writer.tables.masks.iter().flat_map(|mask| mask.0).collect();
        parts[part::CODE] = writer.code;
        parts[part::LISTS] = writer.lists;
        parts[part::TEXTS] = writer.texts;
        for (priority, rule, test) in injections {
            parts[part::INJECTIONS].extend([priority.cast_unsigned(), *rule, number(test.len())]);
            parts[part::INJECTIONS].extend(test);
        }
        Written {
            parts,
            tables: writer.tables,
            problems: writer.problems,
        }
    }
}
