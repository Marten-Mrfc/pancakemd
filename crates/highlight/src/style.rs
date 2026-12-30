//! Which colour a piece of code gets: the theme's answer to the scopes around it, worked out one scope at a time.

use serde_json::Value;

pub const NO_ROLE: u8 = u8::MAX;
pub const BOLD: u8 = 1;
pub const ITALIC: u8 = 2;

/// Everything about the scopes around a piece of code that can matter later.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub struct Style {
    pub role: u8,
    pub font: u8,
    /// A bit for every scope that a rule asks for among the scopes around the code.
    pub seen: [u64; 4],
}

/// What entering a scope changes.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Default)]
pub struct Effect {
    pub role: u8,
    pub font: u8,
    pub seen: [u64; 4],
    /// Looks that need a bit, best one first: the bit, the role and the font.
    pub choices: Vec<(u8, u8, u8)>,
    /// Bits that need another bit from before this scope: the one that is needed and the one that is set.
    pub chain: Vec<(u8, u8)>,
}

pub fn has_bit(seen: [u64; 4], bit: u8) -> bool {
    seen[usize::from(bit / 64)] >> (bit % 64) & 1 == 1
}

pub fn bits_of(seen: [u64; 4]) -> impl Iterator<Item = u8> {
    (0..=u8::MAX).filter(move |bit| has_bit(seen, *bit))
}

pub fn set_bit(seen: &mut [u64; 4], bit: u8) {
    seen[usize::from(bit / 64)] |= 1 << (bit % 64);
}

impl Effect {
    pub fn on(&self, style: Style) -> Style {
        let choice = self.choices.iter().find(|(need, ..)| has_bit(style.seen, *need));
        let (role, font) = choice.map_or((self.role, self.font), |(_, role, font)| (*role, *font));
        let mut seen = std::array::from_fn(|i| style.seen[i] | self.seen[i]);
        for (need, gain) in &self.chain {
            if has_bit(style.seen, *need) {
                set_bit(&mut seen, *gain);
            }
        }
        Style {
            role: if role == NO_ROLE { style.role } else { role },
            font: if font == NO_ROLE { style.font } else { font },
            seen,
        }
    }
}

/// Whether a scope is the one that is asked for, or a kind of it.
pub fn is_kind_of(scope: &str, wanted: &str) -> bool {
    scope
        .strip_prefix(wanted)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with('.'))
}

/// A look for a scope inside certain other scopes. Without a colour or font, the one around it stays.
#[derive(Debug, Clone, PartialEq)]
pub struct Rule<C> {
    pub scope: String,
    /// From the outside in.
    pub parents: Vec<String>,
    pub color: Option<C>,
    pub font: Option<u8>,
}

/// The rules of a VS Code theme, in the order in which a later one wins.
pub fn rules<C>(theme: &Value, color: impl Fn(&str) -> Option<C>) -> Vec<Rule<C>> {
    let settings = theme.get("tokenColors").or_else(|| theme.get("settings"));
    let mut rules = Vec::new();
    for entry in settings.and_then(Value::as_array).into_iter().flatten() {
        let Some(look) = entry.get("settings") else { continue };
        let scopes: Vec<&str> = match entry.get("scope") {
            Some(Value::String(list)) => list.trim_matches(',').split(',').collect(),
            Some(Value::Array(list)) => list.iter().filter_map(Value::as_str).collect(),
            _ => continue,
        };
        let font = look.get("fontStyle").and_then(Value::as_str).map(|names| {
            names.split(' ').fold(0, |font, name| match name {
                "bold" => font | BOLD,
                "italic" => font | ITALIC,
                _ => font,
            })
        });
        for selector in scopes {
            let mut names: Vec<String> = selector.split_whitespace().map(str::to_string).collect();
            let Some(scope) = names.pop() else { continue };
            rules.push(Rule {
                scope,
                parents: names,
                color: look.get("foreground").and_then(Value::as_str).and_then(&color),
                font,
            });
        }
    }
    rules.sort_by(|a, b| {
        let (left, right) = (a.parents.iter().rev(), b.parents.iter().rev());
        let shorter = a.parents.len().cmp(&b.parents.len());
        a.scope.cmp(&b.scope).then(shorter).then(left.cmp(right))
    });
    rules
}

/// What a theme says about a scope: looks that need parents, best one first, and the one that always fits last.
pub fn looks<C: Clone>(rules: &[Rule<C>], scope: &str) -> Vec<Rule<C>> {
    let mut found: Vec<Rule<C>> = Vec::new();
    let mut plain = Rule {
        scope: String::new(),
        parents: Vec::new(),
        color: None,
        font: None,
    };
    let mut fitting: Vec<&Rule<C>> = rules.iter().filter(|rule| is_kind_of(scope, &rule.scope)).collect();
    fitting.sort_by_key(|rule| rule.scope.len());
    for rule in fitting {
        if rule.parents.is_empty() {
            plain.scope.clone_from(&rule.scope);
            plain.color = rule.color.clone().or(plain.color);
            plain.font = rule.font.or(plain.font);
            continue;
        }
        if let Some(known) = found.iter_mut().find(|known| known.parents == rule.parents) {
            known.scope.clone_from(&rule.scope);
            known.color = rule.color.clone().or(known.color.clone());
            known.font = rule.font.or(known.font);
            continue;
        }
        found.push(Rule {
            color: rule.color.clone().or(plain.color.clone()),
            font: rule.font.or(plain.font),
            ..rule.clone()
        });
    }
    found.push(plain);
    let depth = |rule: &Rule<C>| {
        if rule.scope.is_empty() {
            0
        } else {
            rule.scope.split('.').count()
        }
    };
    found.sort_by(|a, b| {
        let pairs = a.parents.iter().rev().zip(b.parents.iter().rev());
        let longer = pairs.map(|(a, b)| b.len().cmp(&a.len())).find(|order| order.is_ne());
        depth(b)
            .cmp(&depth(a))
            .then(longer.unwrap_or(b.parents.len().cmp(&a.parents.len())))
    });
    found
}

/// Everything that is asked about the scopes around a piece of code, each with a bit.
#[derive(Debug, Default)]
pub struct Questions {
    /// Scopes from the outside in. The last one gets the bit when all of them are there in this order.
    pub paths: Vec<Vec<String>>,
}

impl Questions {
    /// The bit of a path. Its beginnings get bits too.
    pub fn bit(&mut self, path: &[String]) -> u8 {
        if path.len() > 1 {
            self.bit(&path[..path.len() - 1]);
        }
        let place = self.paths.iter().position(|known| known == path).unwrap_or_else(|| {
            self.paths.push(path.to_vec());
            self.paths.len() - 1
        });
        assert!(place < 256, "more questions about scopes than bits");
        u8::try_from(place).unwrap_or_default()
    }

    fn known(&self, path: &[String]) -> Option<u8> {
        u8::try_from(self.paths.iter().position(|known| known == path)?).ok()
    }

    /// What a scope does to the style, for a theme whose colours are roles.
    pub fn effect(&self, rules: &[Rule<u8>], scope: &str) -> Effect {
        let mut effect = Effect {
            role: NO_ROLE,
            font: NO_ROLE,
            ..Effect::default()
        };
        for rule in looks(rules, scope) {
            let (role, font) = (rule.color.unwrap_or(NO_ROLE), rule.font.unwrap_or(NO_ROLE));
            if rule.parents.is_empty() {
                (effect.role, effect.font) = (role, font);
                break;
            }
            if let Some(bit) = self.known(&rule.parents) {
                effect.choices.push((bit, role, font));
            }
        }
        for (place, path) in self.paths.iter().enumerate() {
            let bit = u8::try_from(place).unwrap_or_default();
            match path.as_slice() {
                [only] if is_kind_of(scope, only) => set_bit(&mut effect.seen, bit),
                [before @ .., last] if !before.is_empty() && is_kind_of(scope, last) => {
                    effect.chain.extend(self.known(before).map(|need| (need, bit)));
                }
                _ => {}
            }
        }
        effect
    }
}
