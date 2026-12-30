//! Colours code with the grammars of VS Code. Their patterns are compiled when PancakeMD itself is built, not when it
//! runs: `grammars.bin` holds them as instructions, and a grammar is unpacked when code first needs it.

#[cfg(feature = "compile")]
pub mod compile;
mod context;
mod matcher;
mod memory;
mod op;
mod store;
pub mod style;
mod tokens;

use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::{LazyLock, OnceLock, PoisonError, RwLock};

use rustc_hash::FxHashMap;
use serde_json::Value;

use crate::context::{Added, Context};
use crate::store::Grammar;
pub use crate::store::VERSION;
use crate::style::{Effect, Questions, Rule, Style};
pub use tokens::{Piece, Reader};

static PACKED: &[u8] = include_bytes!("../grammars.bin");

/// The first part of `grammars.bin`: its own length in four bytes, then this as JSON, then everything else.
struct Index {
    /// Place, length and unpacked length of each grammar, and the name that people know it by. One that only adds to
    /// others has no name.
    grammars: Vec<(usize, usize, usize, String)>,
    letters: (usize, usize, usize),
    names: HashMap<String, u32>,
    theme: Value,
    questions: Vec<Vec<String>>,
    body: usize,
}

static INDEX: LazyLock<Index> = LazyLock::new(|| read_index().unwrap_or_else(|| panic!("grammars.bin is damaged")));
static GRAMMARS: LazyLock<Vec<OnceLock<Grammar>>> =
    LazyLock::new(|| INDEX.grammars.iter().map(|_| OnceLock::new()).collect());
static LETTERS: LazyLock<Vec<u32>> = LazyLock::new(|| unpack(INDEX.letters));
static RULES: LazyLock<(Vec<Rule<u8>>, Questions)> = LazyLock::new(|| {
    let questions = Questions {
        paths: INDEX.questions.clone(),
    };
    (style::rules(&INDEX.theme, role_of), questions)
});

/// The number that stands for a role in `theme.json`: colour 1 is plain text.
pub fn role_of(color: &str) -> Option<u8> {
    u8::from_str_radix(color.trim_start_matches('#'), 16)
        .ok()?
        .checked_sub(1)
}

fn read_index() -> Option<Index> {
    let size = u32::from_le_bytes(PACKED.get(..4)?.try_into().ok()?) as usize;
    let json: Value = serde_json::from_slice(PACKED.get(4..4 + size)?).ok()?;
    if json["version"].as_u64()? != u64::from(store::VERSION) {
        return None;
    }
    let number = |value: &Value| usize::try_from(value.as_u64()?).ok();
    let place = |value: &Value| Some((number(&value[0])?, number(&value[1])?, number(&value[2])?));
    let mut names = HashMap::new();
    let mut grammars = Vec::new();
    for (i, grammar) in json["grammars"].as_array()?.iter().enumerate() {
        let (start, packed, whole) = place(grammar)?;
        let known: Vec<&str> = grammar[3].as_str()?.split_whitespace().collect();
        grammars.push((
            start,
            packed,
            whole,
            known.first().copied().unwrap_or_default().to_string(),
        ));
        names.extend(
            known
                .into_iter()
                .map(|name| (name.to_string(), u32::try_from(i).unwrap_or_default())),
        );
    }
    Some(Index {
        grammars,
        names,
        letters: place(&json["letters"])?,
        theme: json["theme"].clone(),
        questions: serde_json::from_value(json["questions"].clone()).ok()?,
        body: 4 + size,
    })
}

fn unpack((start, packed, whole): (usize, usize, usize)) -> Vec<u32> {
    let start = INDEX.body + start;
    store::unpack(&PACKED[start..start + packed], whole)
}

fn grammar(number: u32) -> &'static Grammar {
    let number = number as usize;
    GRAMMARS[number].get_or_init(|| {
        let (start, packed, whole, _) = INDEX.grammars[number];
        Grammar::new(unpack((start, packed, whole)), &LETTERS)
    })
}

/// Contexts that depend on more than their rule: on the grammar that the code is in, or on what is injected.
type Contexts = RwLock<FxHashMap<(u32, u32, Added), &'static Context>>;

/// The patterns inside a rule, shared by all threads.
fn shared_context(rule: u32, base: u32, added: &Added) -> &'static Context {
    static KNOWN: LazyLock<Contexts> = LazyLock::new(RwLock::default);
    let (own, number) = context::split(rule);
    let own = grammar(own);
    if own.rule(number)[store::rule::KIND] & store::rule::USES_BASE == 0 && *added == Added::default() {
        return own
            .context(number)
            .get_or_init(|| Box::new(Context::of(rule, base, added)));
    }
    let key = (rule, base, added.clone());
    if let Some(context) = KNOWN.read().unwrap_or_else(PoisonError::into_inner).get(&key) {
        return context;
    }
    let made: &'static Context = Box::leak(Box::new(Context::of(rule, base, added)));
    KNOWN
        .write()
        .unwrap_or_else(PoisonError::into_inner)
        .entry(key)
        .or_insert(made)
}

/// The style inside a scope whose name has parts of the code in it, such as `keyword.control.${2}`.
fn dynamic(template: &str, text: &[u8], groups: &[u32], style: Style) -> Style {
    thread_local! {
        static KNOWN: RefCell<FxHashMap<String, Effect>> = RefCell::default();
    }
    let name = filled(template, text, groups);
    KNOWN.with_borrow_mut(|known| {
        let effect = known.entry(name).or_insert_with_key(|name| {
            let (rules, questions) = &*RULES;
            questions.effect(rules, name)
        });
        effect.on(style)
    })
}

fn filled(template: &str, text: &[u8], groups: &[u32]) -> String {
    let mut name = String::with_capacity(template.len() + 8);
    let mut rest = template;
    while let Some((before, after)) = rest.split_once("${") {
        name.push_str(before);
        let Some((inside, after)) = after.split_once('}') else {
            break;
        };
        rest = after;
        let (slot, change) = inside.split_once(":/").unwrap_or((inside, ""));
        let slot = slot.parse::<usize>().unwrap_or_default();
        let place = |slot: usize| {
            groups
                .get(slot)
                .filter(|place| **place != op::NO)
                .map(|place| *place as usize)
        };
        let found = place(slot)
            .zip(place(slot + 1))
            .and_then(|(from, to)| text.get(from..to));
        let found = String::from_utf8_lossy(found.unwrap_or_default());
        let found = found.trim_start_matches('.');
        match change {
            "downcase" => name.push_str(&found.to_lowercase()),
            "upcase" => name.push_str(&found.to_uppercase()),
            _ => name.push_str(found),
        }
    }
    name.push_str(rest);
    name
}

/// The number of a language, by any of its names.
pub fn language(name: &str) -> Option<u32> {
    INDEX.names.get(name).copied()
}

/// Every language by its first name.
pub fn languages() -> impl Iterator<Item = &'static str> {
    INDEX
        .grammars
        .iter()
        .map(|grammar| grammar.3.as_str())
        .filter(|name| !name.is_empty())
}

/// Splits code into pieces of one style, a list for each line.
pub fn read(code: &str, language: u32) -> Vec<Vec<Piece>> {
    thread_local! {
        static READERS: RefCell<FxHashMap<u32, Reader>> = RefCell::default();
    }
    READERS.with_borrow_mut(|readers| {
        let reader = readers.entry(language).or_insert_with(|| Reader::new(language));
        reader.read(code)
    })
}
