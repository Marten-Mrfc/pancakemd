//! The colours of an editor theme as values for the `--pc-code-*` tokens.

use std::collections::{BTreeMap, HashMap};
use std::sync::LazyLock;

use pancakemd_highlight::style::{self, Rule};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::diagnostic::closest;

/// Enough for coloured text on a marked line, where the background is a little darker.
const CONTRAST: f64 = 5.2;
const ROLES: [&str; 11] = [
    "text",
    "comment",
    "punctuation",
    "keyword",
    "string",
    "constant",
    "function",
    "type",
    "property",
    "attribute",
    "error",
];

/// What `bun scripts/grammars.ts` found out about the built-in themes, and about the code in `samples.json`.
#[derive(Deserialize)]
struct Themes {
    /// The background and a colour for each role, by the name of the theme.
    themes: BTreeMap<String, String>,
    /// How many letters there are in some scopes, the number of their role, and those scopes from the outside in.
    scopes: Vec<String>,
}

static THEMES: LazyLock<Themes> =
    LazyLock::new(|| serde_json::from_str(include_str!("themes.json")).expect("themes.json is written by a script"));

#[derive(Debug, Serialize)]
pub struct Palette {
    pub dark: bool,
    /// Values by the name of the token, without `--pc-code-`.
    pub colors: BTreeMap<&'static str, String>,
}

/// Reads a built-in theme by name, or a VS Code theme from its JSON.
pub fn palette(name: &str, json: Option<&str>) -> Result<Palette, String> {
    let Some(json) = json else {
        let Some(colors) = THEMES.themes.get(name) else {
            let names = THEMES.themes.keys().map(String::as_str);
            let hint = closest(name, names).map_or(String::new(), |known| format!(". Did you mean \"{known}\"?"));
            return Err(format!("there is no code theme \"{name}\"{hint}"));
        };
        let mut colors = colors.split(' ').map(str::to_string);
        let background = colors.next().unwrap_or_default();
        return Ok(Palette::new(&background, colors));
    };
    let theme: Value = serde_json::from_str(json).map_err(|e| format!("{name}: {e}"))?;
    if !theme.is_object() {
        return Err(format!("{name} is not a VS Code theme"));
    }
    Ok(own(&theme))
}

/// Asks a theme for the colours of the code in `samples.json`. A role gets the one that most of its letters have.
fn own(theme: &Value) -> Palette {
    let rules = style::rules(theme, |color| Some(color.to_lowercase()));
    let (text, background) = base(theme);
    let mut votes: Vec<HashMap<String, usize>> = vec![HashMap::new(); ROLES.len()];
    votes[0].insert(text.clone(), 1000);
    for line in &THEMES.scopes {
        let mut words = line.split(' ');
        let mut number = || {
            words
                .next()
                .and_then(|word| word.parse::<usize>().ok())
                .unwrap_or_default()
        };
        let (count, role) = (number(), number());
        let scopes: Vec<&str> = words.collect();
        *votes[role]
            .entry(color(&rules, &scopes).unwrap_or(text.clone()))
            .or_default() += count;
    }
    let most = votes.into_iter().map(|votes| {
        let most = votes
            .into_iter()
            .max_by(|a, b| a.1.cmp(&b.1).then_with(|| b.0.cmp(&a.0)));
        most.map_or(text.clone(), |(color, _)| color)
    });
    Palette::new(&background, most)
}

/// The colour of code that is inside all of these scopes.
fn color(rules: &[Rule<String>], scopes: &[&str]) -> Option<String> {
    let is_inside = |rule: &Rule<String>, around: &[&str]| {
        let mut around = around.iter().rev();
        let mut wanted = rule.parents.iter().rev();
        wanted.all(|parent| around.any(|scope| style::is_kind_of(scope, parent)))
    };
    scopes.iter().enumerate().fold(None, |color, (i, scope)| {
        let looks = style::looks(rules, scope);
        let look = looks.into_iter().find(|rule| is_inside(rule, &scopes[..i]));
        look.and_then(|rule| rule.color).or(color)
    })
}

/// The colour of plain text, and the one behind it.
fn base(theme: &Value) -> (String, String) {
    let settings = theme.get("tokenColors").or_else(|| theme.get("settings"));
    let mut entries = settings.and_then(Value::as_array).into_iter().flatten();
    let plain = entries.find(|entry| entry.get("scope").is_none());
    let find = |names: &[&str], part: &str, otherwise: &str| {
        let color = names.iter().find_map(|name| theme["colors"][name].as_str());
        let color = color.or_else(|| plain?["settings"][part].as_str());
        color.unwrap_or(otherwise).to_lowercase()
    };
    let (text, background) = match theme["type"].as_str() {
        Some("light") => ("#333333", "#fffffe"),
        _ => ("#bbbbbb", "#1e1e1e"),
    };
    (
        find(&["editor.foreground", "foreground"], "foreground", text),
        find(&["editor.background"], "background", background),
    )
}

impl Palette {
    fn new(background: &str, roles: impl IntoIterator<Item = String>) -> Self {
        let background = rgb(background, [255.0; 3]);
        let dark = luminance(background) < 0.18;
        let mut colors = BTreeMap::from([("bg", hex(background))]);
        for (role, color) in ROLES.into_iter().zip(roles) {
            colors.insert(role, hex(readable(rgb(&color, background), background, dark)));
        }
        Palette { dark, colors }
    }
}

/// Moves a colour towards white or black until it can be read.
fn readable(color: [f64; 3], background: [f64; 3], dark: bool) -> [f64; 3] {
    let end = if dark { 255.0 } else { 0.0 };
    let mixed = |amount: f64| color.map(|c| c + (end - c) * amount);
    (0..=50)
        .map(|step| mixed(f64::from(step) / 50.0))
        .find(|color| contrast(*color, background) >= CONTRAST)
        .unwrap_or([end; 3])
}

fn contrast(a: [f64; 3], b: [f64; 3]) -> f64 {
    let (a, b) = (luminance(a), luminance(b));
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

fn luminance(color: [f64; 3]) -> f64 {
    let [r, g, b] = color.map(|c| {
        let c = c / 255.0;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    });
    0.2126 * r + 0.7152 * g + 0.0722 * b
}

/// Reads `#RRGGBB` or `#RRGGBBAA`, laying a see-through colour over the background. Both can be half as long.
fn rgb(hex: &str, background: [f64; 3]) -> [f64; 3] {
    let digits = hex.trim_start_matches('#');
    let part = |i: usize| {
        let value = |digits: &str| u8::from_str_radix(digits, 16).ok();
        let value = match digits.len() {
            3 | 4 => value(digits.get(i..=i)?)? * 17,
            _ => value(digits.get(i * 2..i * 2 + 2)?)?,
        };
        Some(f64::from(value))
    };
    let alpha = part(3).unwrap_or(255.0) / 255.0;
    std::array::from_fn(|i| background[i] + (part(i).unwrap_or(0.0) - background[i]) * alpha)
}

fn hex(color: [f64; 3]) -> String {
    let [r, g, b] = color.map(|c| c.round().clamp(0.0, 255.0) as u8);
    format!("#{r:02x}{g:02x}{b:02x}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_theme_is_readable() {
        assert_eq!(THEMES.themes.len(), 65);
        for name in THEMES.themes.keys() {
            let palette = palette(name, None).unwrap();
            assert_eq!(palette.colors.len(), ROLES.len() + 1, "{name}: {palette:?}");
            let background = rgb(&palette.colors["bg"], [0.0; 3]);
            for (role, color) in palette.colors.iter().filter(|(role, _)| **role != "bg") {
                let found = contrast(rgb(color, background), background);
                assert!(found >= 4.9, "{name} {role} {color} has {found}");
            }
        }
    }

    #[test]
    fn a_theme_keeps_its_own_colours() {
        let dracula = palette("dracula", None).unwrap();
        assert!(dracula.dark);
        assert_eq!(dracula.colors["bg"], "#282a36");
        assert_eq!(dracula.colors["keyword"], "#ff79c6");
        assert_eq!(dracula.colors["string"], "#f1fa8c");
        assert!(!palette("github-light", None).unwrap().dark);
        assert_eq!(
            palette("drakula", None).unwrap_err(),
            "there is no code theme \"drakula\". Did you mean \"dracula\"?"
        );
    }

    #[test]
    fn own_theme_files_work() {
        let json = r##"{ "type": "dark", "colors": { "editor.background": "#101010", "editor.foreground": "#eeeeee" },
            "tokenColors": [{ "scope": ["keyword", "storage"], "settings": { "foreground": "#ff0000" } }] }"##;
        let own = palette("mine.json", Some(json)).unwrap();
        assert_eq!(own.colors["string"], "#eeeeee");
        assert_ne!(own.colors["keyword"], own.colors["string"]);
        assert!(palette("mine.json", Some("[]")).is_err());
    }
}
