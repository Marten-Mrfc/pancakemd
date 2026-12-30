//! Writes a schema as a nested list of fields, and makes an example value for it.

use std::borrow::Cow;
use std::collections::{BTreeSet, HashMap};
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};

use serde_json::{Map, Value, json};

use super::Words;
use super::document::Document;
use super::text::{Names, code, description, indent, kebab, sentence, value_code};
use crate::slug::slugify;

/// How deep fields unfold on the page itself. Deeper shared objects get a section on the objects page.
const MAX_DEPTH: usize = 5;
/// Inline schemas have no page of their own, so they only stop here.
const HARD_DEPTH: usize = 14;
/// Above this many fields the list unfolds less deep.
const MAX_FIELDS: usize = 160;
const EXAMPLE_DEPTH: usize = 8;
const LONG_DEFAULT: usize = 60;

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub enum Direction {
    Request,
    Response,
}

pub struct Schemas<'d> {
    pub document: &'d Document,
    /// Address of the page with shared objects.
    pub objects: Option<String>,
    /// Shared schemas that some page links to.
    wanted: Mutex<BTreeSet<String>>,
    /// Heading ids of shared schemas.
    anchors: OnceLock<HashMap<String, String>>,
    /// Lists of shared schemas, which an API repeats in many responses.
    lists: Mutex<HashMap<(String, Direction), String>>,
}

fn lock<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Names that only differ in case or punctuation get a number. They get it here for the whole file, so that it does not
/// depend on which page is made first.
fn anchors(document: &Document) -> HashMap<String, String> {
    let mut references: Vec<&str> = document.references().map(String::as_str).collect();
    references.sort_unstable_by_key(|reference| (!reference.contains("/schemas/"), *reference));
    let mut names = Names::default();
    let anchor = |reference: &str| {
        let wanted = slugify(&kebab(Schemas::name_of(reference)));
        (reference.to_string(), names.unique(&wanted, "object"))
    };
    references.into_iter().map(anchor).collect()
}

/// What a field has besides its schema.
#[derive(Default)]
pub struct Field<'d> {
    pub name: &'d str,
    pub required: bool,
    pub deprecated: bool,
    /// Replaces the description of the schema.
    pub description: Option<&'d Value>,
    /// Such as "header", for a list that mixes places.
    pub place: Option<&'d str>,
    pub example: Option<&'d Value>,
}

type Shape<'s> = Cow<'s, Map<String, Value>>;

enum Inside<'s> {
    Nothing,
    Fields(Vec<(Cow<'s, str>, Cow<'s, Value>, bool)>),
    Options(Vec<(String, Value)>),
}

impl Inside<'_> {
    fn into_owned(self) -> Inside<'static> {
        match self {
            Inside::Nothing => Inside::Nothing,
            Inside::Options(options) => Inside::Options(options),
            Inside::Fields(fields) => {
                let own = |(name, schema, required): (Cow<str>, Cow<Value>, bool)| {
                    (Cow::Owned(name.into_owned()), Cow::Owned(schema.into_owned()), required)
                };
                Inside::Fields(fields.into_iter().map(own).collect())
            }
        }
    }
}

struct Writer<'w, 'd> {
    schemas: &'w Schemas<'d>,
    direction: Direction,
    depth: usize,
    fields: usize,
    wanted: BTreeSet<String>,
}

impl<'d> Schemas<'d> {
    pub fn new(document: &'d Document, objects: Option<String>) -> Self {
        Schemas {
            document,
            objects,
            wanted: Mutex::default(),
            anchors: OnceLock::new(),
            lists: Mutex::default(),
        }
    }

    /// Takes the shared schemas that pages linked to since the last call.
    pub fn take_wanted(&self) -> BTreeSet<String> {
        std::mem::take(&mut *lock(&self.wanted))
    }

    /// The fields of a schema as a Markdown list. Empty when it has none.
    pub fn list(&self, schema: &Value, direction: Direction) -> String {
        let key = shared_name(schema).map(|name| (name, direction));
        if let Some(known) = key.as_ref().and_then(|key| lock(&self.lists).get(key).cloned()) {
            return known;
        }
        let list = self.fitting(direction, |writer| {
            let mut out = String::new();
            writer.inside(schema, 0, &[], &mut out);
            out
        });
        if let Some(key) = key {
            lock(&self.lists).insert(key, list.clone());
        }
        list
    }

    /// Parameters or headers as a Markdown list.
    pub fn fields(&self, fields: &[(Field, Value)], direction: Direction) -> String {
        self.fitting(direction, |writer| {
            let mut out = String::new();
            for (field, schema) in fields {
                writer.field(field, schema, 0, &[], &mut out);
            }
            out
        })
    }

    fn fitting(&self, direction: Direction, write: impl Fn(&mut Writer) -> String) -> String {
        for depth in (1..=MAX_DEPTH).rev() {
            let mut writer = Writer {
                schemas: self,
                direction,
                depth,
                fields: 0,
                wanted: BTreeSet::new(),
            };
            let out = write(&mut writer);
            if !writer.is_too_long() {
                lock(&self.wanted).extend(writer.wanted);
                return out;
            }
        }
        String::new()
    }

    /// The type in words, such as "array of strings".
    pub fn type_of(&self, schema: &Value) -> String {
        type_name(&self.owned(schema).0, self, 0)
    }

    /// A schema with its reference followed and its `allOf` parts merged, and the shared schema it is. Most schemas are
    /// used as they stand in the file, because copying large ones takes most of the time on a large API.
    pub fn owned<'s>(&'s self, schema: &'s Value) -> (Shape<'s>, Option<String>) {
        let Some(map) = schema.as_object() else {
            return (Cow::default(), None);
        };
        let is_reference = map.get("$ref").is_some_and(Value::is_string);
        let has_parts = map.get("allOf").is_some_and(Value::is_array);
        if !is_reference && !has_parts {
            return (Cow::Borrowed(map), None);
        }
        let mut reference = None;
        let mut shape = Cow::Borrowed(map);
        if is_reference {
            let found = self.document.follow(schema);
            let (target, inner) = match found.value.as_object() {
                Some(target) if target.contains_key("allOf") => self.owned(found.value),
                Some(target) => (Cow::Borrowed(target), None),
                None => (Cow::default(), None),
            };
            reference = found.reference.map(str::to_string).or(inner);
            if map.len() == 1 {
                return (target, reference);
            }
            let mut target = target.into_owned();
            let own = map.iter().filter(|(key, _)| *key != "$ref");
            target.extend(own.map(|(key, value)| (key.clone(), value.clone())));
            shape = Cow::Owned(target);
        }
        if !has_parts {
            return (shape, reference);
        }
        let mut out = shape.into_owned();
        if let Some(Value::Array(parts)) = out.shift_remove("allOf") {
            let is_only = parts.len() == 1 && !out.contains_key("properties");
            for part in &parts {
                let (part, id) = self.owned(part);
                reference = reference.or(id.filter(|_| is_only));
                merge(&mut out, &part);
            }
        }
        (Cow::Owned(out), reference)
    }

    pub fn example(&self, schema: &Value, direction: Direction) -> Value {
        self.example_at(schema, direction, 0, &mut Vec::new())
    }

    fn example_at(&self, schema: &Value, direction: Direction, depth: usize, open: &mut Vec<String>) -> Value {
        let (map, reference) = self.owned(schema);
        if let Some(given) = given_example(&map) {
            return given.clone();
        }
        if depth > EXAMPLE_DEPTH || reference.as_ref().is_some_and(|id| open.contains(id)) {
            return if is_array(&map) { json!([]) } else { json!({}) };
        }
        let closes = reference.map(|id| open.push(id)).is_some();
        let value = self.built_example(&map, direction, depth, open);
        if closes {
            open.pop();
        }
        value
    }

    fn built_example(
        &self,
        map: &Map<String, Value>,
        direction: Direction,
        depth: usize,
        open: &mut Vec<String>,
    ) -> Value {
        if let Some(first) = variants(map).and_then(|list| list.iter().find(|v| !is_null(v))) {
            let mut value = self.example_at(first, direction, depth + 1, open);
            if let (Value::Object(value), Some(Value::Object(properties))) = (&mut value, map.get("properties")) {
                for (name, property) in properties {
                    if !value.contains_key(name) {
                        let example = self.example_at(property, direction, depth + 1, open);
                        value.insert(name.clone(), example);
                    }
                }
            }
            return value;
        }
        if is_array(map) {
            let item = map
                .get("items")
                .map(|items| self.example_at(items, direction, depth + 1, open));
            let is_cut = |item: &Value| {
                item.as_object().is_some_and(Map::is_empty) || item.as_array().is_some_and(Vec::is_empty)
            };
            return Value::Array(item.into_iter().filter(|item| !is_cut(item)).collect());
        }
        if let Some(Value::Object(properties)) = map.get("properties") {
            let mut out = Map::new();
            for (name, property) in properties {
                let (shape, _) = self.owned(property);
                if is_hidden(&shape, direction) || shape.get("deprecated") == Some(&Value::Bool(true)) {
                    continue;
                }
                out.insert(name.clone(), self.example_at(property, direction, depth + 1, open));
            }
            return Value::Object(out);
        }
        if let Some(values @ Value::Object(_)) = map.get("additionalProperties") {
            return json!({ "key": self.example_at(values, direction, depth + 1, open) });
        }
        scalar_example(map)
    }

    pub fn name_of(reference: &str) -> &str {
        reference.rsplit('/').next().unwrap_or(reference)
    }

    /// The heading id of a shared schema.
    pub fn anchor(&self, reference: &str) -> &str {
        let anchors = self.anchors.get_or_init(|| anchors(self.document));
        anchors.get(reference).map_or("object", String::as_str)
    }
}

impl<'w> Writer<'w, '_> {
    /// The list is thrown away then, and written again less deep.
    fn is_too_long(&self) -> bool {
        self.fields > MAX_FIELDS && self.depth > 1
    }

    fn field(&mut self, field: &Field, schema: &Value, depth: usize, open: &[&str], out: &mut String) {
        self.fields += 1;
        if self.is_too_long() {
            return;
        }
        let (map, reference) = self.schemas.owned(schema);
        let type_name = type_name(&map, self.schemas, 0);
        let (target, inside) = self.look_inside(&map, reference.as_deref());
        let cut = !matches!(inside, Inside::Nothing) && self.is_cut(target.as_deref(), depth, open);
        let mut head = format!("- {} ", code(field.name));
        match target.as_deref().filter(|_| cut).zip(self.schemas.objects.as_deref()) {
            Some((target, page)) => {
                self.wanted.insert(target.to_string());
                head.push_str(&format!("[{type_name}]({page}#{})", self.schemas.anchor(target)));
            }
            None => head.push_str(&type_name),
        }
        if let Some(place) = field.place {
            head.push_str(&format!(" in {place}"));
        }
        if field.required {
            head.push_str(", required");
        }
        if let Some(default) = map.get("default").map(value_code).filter(|d| d.len() <= LONG_DEFAULT) {
            head.push_str(&format!(", default {default}"));
        }
        if field.deprecated || map.get("deprecated") == Some(&Value::Bool(true)) {
            head.push_str(", deprecated");
        }
        out.push_str(&head);
        let about = description(field.description.or_else(|| map.get("description")), 6);
        let about = with_facts(&about, &facts(&map, field.example, &self.schemas.document.words));
        push_text(out, &about);
        if cut {
            return;
        }
        let mut path = open.to_vec();
        path.extend(target.as_deref());
        let mut nested = String::new();
        self.write_inside(inside, depth + 1, &path, &mut nested);
        if !nested.is_empty() {
            out.push_str(&indent(&nested, 2));
            out.push('\n');
        }
    }

    fn is_cut(&self, target: Option<&str>, depth: usize, open: &[&str]) -> bool {
        let is_deep = depth + 1 >= self.depth && self.schemas.objects.is_some();
        target.is_some_and(|target| open.contains(&target) || is_deep) || depth >= HARD_DEPTH
    }

    /// The fields of a schema, seen through arrays and maps, and the shared schema they belong to.
    fn look_inside<'s>(&self, map: &'s Map<String, Value>, reference: Option<&str>) -> (Option<String>, Inside<'s>)
    where
        'w: 's,
    {
        let mut map = Cow::Borrowed(map);
        let mut reference = reference.map(str::to_string);
        for _ in 0..HARD_DEPTH {
            let key = if is_array(&map) {
                "items"
            } else if !map.contains_key("properties") && variants(&map).is_none() {
                "additionalProperties"
            } else {
                break;
            };
            let next = match &map {
                Cow::Borrowed(map) => map.get(key).map(|next| (next, self.schemas.owned(next))),
                Cow::Owned(map) => map.get(key).map(|next| {
                    let (inner, reference) = self.schemas.owned(next);
                    (next, (Cow::Owned(inner.into_owned()), reference))
                }),
            };
            let Some((_, inner)) = next.filter(|(next, _)| key == "items" || next.is_object()) else {
                break;
            };
            (map, reference) = inner;
        }
        if let Some(list) = variants(&map) {
            let list: Vec<&Value> = list.iter().filter(|v| !is_null(v)).collect();
            if let [only] = list[..] {
                let (inner, id) = self.schemas.owned(only);
                let mut inner = inner.into_owned();
                if let Some(properties) = map.get("properties") {
                    merge(
                        &mut inner,
                        &Map::from_iter([("properties".to_string(), properties.clone())]),
                    );
                }
                let (target, inside) = self.look_inside(&inner, id.as_deref());
                return (target, inside.into_owned());
            }
            let mut with_fields = list.iter().filter_map(|option| {
                let (shape, id) = self.schemas.owned(option);
                let (target, inside) = self.look_inside(&shape, id.as_deref());
                (!matches!(inside, Inside::Nothing)).then(|| (target, inside.into_owned()))
            });
            let Some(first) = with_fields.next() else {
                return (reference, Inside::Nothing);
            };
            if with_fields.next().is_none() && !map.contains_key("properties") {
                return first;
            }
            let shared = map.get("properties").cloned();
            let required = map.get("required").cloned();
            let options = list.iter().enumerate().map(|(i, option)| {
                let (shape, id) = self.schemas.owned(option);
                let title = shape.get("title").and_then(Value::as_str).map(str::to_string);
                let name = title.or_else(|| id.as_deref().map(|id| Schemas::name_of(id).to_string()));
                let name = name.unwrap_or_else(|| format!("option {}", i + 1));
                let Some(shared) = &shared else {
                    return (name, (*option).clone());
                };
                let mut own = Map::from_iter([("properties".to_string(), shared.clone())]);
                own.extend(required.clone().map(|required| ("required".to_string(), required)));
                merge(&mut own, &shape);
                let mut shape = shape.into_owned();
                shape.extend(own);
                (name, Value::Object(shape))
            });
            return (reference, Inside::Options(options.collect()));
        }
        let required = map
            .get("required")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let is_shown = |schema: &Value| !is_hidden(&self.schemas.owned(schema).0, self.direction);
        let is_required = |name: &str| required.iter().any(|one| one.as_str() == Some(name));
        let fields: Vec<_> = match map {
            Cow::Borrowed(map) => {
                let properties = map.get("properties").and_then(Value::as_object);
                let shown = properties.into_iter().flatten().filter(|(_, schema)| is_shown(schema));
                shown
                    .map(|(name, schema)| (Cow::Borrowed(name.as_str()), Cow::Borrowed(schema), is_required(name)))
                    .collect()
            }
            Cow::Owned(mut map) => {
                let Some(Value::Object(properties)) = map.shift_remove("properties") else {
                    return (reference, Inside::Nothing);
                };
                let shown = properties.into_iter().filter(|(_, schema)| is_shown(schema));
                shown
                    .map(|(name, schema)| {
                        let required = is_required(&name);
                        (Cow::Owned(name), Cow::Owned(schema), required)
                    })
                    .collect()
            }
        };
        if fields.is_empty() {
            return (reference, Inside::Nothing);
        }
        (reference, Inside::Fields(fields))
    }

    fn inside(&mut self, schema: &Value, depth: usize, open: &[&str], out: &mut String) {
        let (map, reference) = self.schemas.owned(schema);
        let (target, inside) = self.look_inside(&map, reference.as_deref());
        let mut path = open.to_vec();
        path.extend(target.as_deref());
        self.write_inside(inside, depth, &path, out);
    }

    fn write_inside(&mut self, inside: Inside, depth: usize, open: &[&str], out: &mut String) {
        match inside {
            Inside::Nothing => {}
            Inside::Fields(fields) => {
                for (name, schema, required) in &fields {
                    let field = Field {
                        name,
                        required: *required,
                        ..Field::default()
                    };
                    self.field(&field, schema, depth, open, out);
                }
            }
            Inside::Options(options) => {
                for (name, schema) in &options {
                    let field = Field {
                        name,
                        ..Field::default()
                    };
                    let at = out.len();
                    self.field(&field, schema, depth, open, out);
                    mark_option(out, at);
                }
            }
        }
    }
}

/// Names a schema that is only a reference, or an array of one: both have the same fields.
fn shared_name(schema: &Value) -> Option<String> {
    let map = schema.as_object()?;
    let map = match map.get("items") {
        Some(items) if is_array(map) => items.as_object()?,
        _ => map,
    };
    let reference = map.get("$ref").filter(|_| map.len() == 1)?;
    reference.as_str().map(str::to_string)
}

/// Says that this item is one of several alternatives, not a field.
fn mark_option(out: &mut String, at: usize) {
    let line_end = out[at..].find('\n').map_or(out.len(), |i| at + i);
    let head_end = out[at..line_end].find(": ").map_or(line_end, |i| at + i);
    let head_end = if out[..head_end].ends_with(':') {
        head_end - 1
    } else {
        head_end
    };
    out.insert_str(head_end, ", option");
}

fn push_text(out: &mut String, text: &str) {
    if text.is_empty() {
        out.push('\n');
        return;
    }
    if !text.contains('\n') {
        out.push_str(&format!(": {text}\n"));
        return;
    }
    out.push_str(&format!(":\n\n{}\n\n", indent(text, 2)));
}

fn with_facts(about: &str, facts: &[String]) -> String {
    let facts = facts.join(" ");
    if about.is_empty() || facts.is_empty() {
        return format!("{about}{facts}");
    }
    let last = about.lines().last().unwrap_or_default().trim_start();
    let ends_in_block = last.starts_with(['-', '*', '`', '~', '|', '<', '#', '>', ':'])
        || last.starts_with(|c: char| c.is_ascii_digit())
        || about.lines().last().is_some_and(|line| line.starts_with("    "));
    if ends_in_block {
        return format!("{about}\n\n{facts}");
    }
    format!("{} {facts}", sentence(about))
}

/// Limits and choices as short sentences.
fn facts(map: &Map<String, Value>, example: Option<&Value>, words: &Words) -> Vec<String> {
    let mut out = Vec::new();
    let text = |key: &str| map.get(key).filter(|v| v.is_number() || v.is_string()).map(value_text);
    let own = map.get("enum").and_then(Value::as_array);
    let of_items = map
        .get("items")
        .and_then(|items| items.get("enum"))
        .and_then(Value::as_array);
    if let Some(values) = own.or(of_items) {
        let list: Vec<String> = values.iter().map(value_code).collect();
        out.push(match list.as_slice() {
            [only] => words.fill("Always {value}.", &[("value", only)]),
            _ => words.fill("One of {values}.", &[("values", &list.join(", "))]),
        });
    }
    if let Some(value) = map.get("const") {
        out.push(words.fill("Always {value}.", &[("value", &value_code(value))]));
    }
    let exclusive = |limit: &str, flag: &str| match map.get(flag) {
        Some(Value::Bool(true)) => (text(limit), true),
        Some(value) if value.is_number() => (Some(value_text(value)), true),
        _ => (text(limit), false),
    };
    let (least, above) = exclusive("minimum", "exclusiveMinimum");
    let (most, below) = exclusive("maximum", "exclusiveMaximum");
    match (least, most) {
        (Some(least), Some(most)) if !above && !below => {
            out.push(words.fill("From {least} to {most}.", &[("least", &least), ("most", &most)]))
        }
        (least, most) => {
            let least = least.map(|n| {
                if above {
                    words.fill("More than {n}.", &[("n", &n)])
                } else {
                    words.fill("At least {n}.", &[("n", &n)])
                }
            });
            let most = most.map(|n| {
                if below {
                    words.fill("Less than {n}.", &[("n", &n)])
                } else {
                    words.fill("At most {n}.", &[("n", &n)])
                }
            });
            out.extend(least.into_iter().chain(most));
        }
    }
    out.extend(text("multipleOf").map(|n| words.fill("A multiple of {n}.", &[("n", &n)])));
    out.extend(range(
        text("minLength"),
        text("maxLength"),
        words,
        ["{n} character", "{n} characters"],
    ));
    out.extend(range(
        text("minItems"),
        text("maxItems"),
        words,
        ["{n} item", "{n} items"],
    ));
    out.extend(range(
        text("minProperties"),
        text("maxProperties"),
        words,
        ["{n} field", "{n} fields"],
    ));
    if map.get("uniqueItems") == Some(&Value::Bool(true)) {
        out.push(words.say("No item twice.").into());
    }
    if let Some(pattern) = map.get("pattern").and_then(Value::as_str) {
        out.push(words.fill("Matches {pattern}.", &[("pattern", &code(pattern))]));
    }
    if let Some(default) = map.get("default").map(value_code).filter(|d| d.len() > LONG_DEFAULT) {
        out.push(words.fill("Default: {value}.", &[("value", &default)]));
    }
    let is_short = |value: &&Value| !value.is_object() && !value.is_array();
    let choices = own.or(of_items).is_some();
    let shown =
        example.or_else(|| given_example(map).filter(|_| map.contains_key("example") || map.contains_key("examples")));
    if let Some(value) = shown.filter(is_short).filter(|_| !choices) {
        out.push(words.fill("Example: {value}.", &[("value", &value_code(value))]));
    }
    out
}

fn value_text(value: &Value) -> String {
    value.as_str().map_or_else(|| value.to_string(), str::to_string)
}

fn range(least: Option<String>, most: Option<String>, words: &Words, [one, many]: [&str; 2]) -> Option<String> {
    let least = least.filter(|n| n != "0");
    let count = |n: &str| words.fill(if n == "1" { one } else { many }, &[("n", n)]);
    Some(match (least, most) {
        (Some(a), Some(b)) if a == b => words.fill("Exactly {n}.", &[("n", &count(&a))]),
        (Some(a), Some(b)) => words.fill("From {least} to {most}.", &[("least", &a), ("most", &count(&b))]),
        (Some(a), None) => words.fill("At least {n}.", &[("n", &count(&a))]),
        (None, Some(b)) => words.fill("At most {n}.", &[("n", &count(&b))]),
        (None, None) => return None,
    })
}

fn merge(into: &mut Map<String, Value>, part: &Map<String, Value>) {
    for (key, value) in part {
        match (into.get_mut(key), value) {
            (Some(Value::Object(old)), Value::Object(new)) if key == "properties" => {
                for (name, schema) in new {
                    match (old.get_mut(name), schema) {
                        (Some(Value::Object(old)), Value::Object(new)) => {
                            for (key, value) in new {
                                old.entry(key.clone()).or_insert_with(|| value.clone());
                            }
                        }
                        (Some(_), _) => {}
                        (None, schema) => {
                            old.insert(name.clone(), schema.clone());
                        }
                    }
                }
            }
            (Some(Value::Array(old)), Value::Array(new)) if key == "required" => {
                let extra: Vec<Value> = new.iter().filter(|name| !old.contains(name)).cloned().collect();
                old.extend(extra);
            }
            (Some(_), _) => {}
            (None, value) => {
                into.insert(key.clone(), value.clone());
            }
        }
    }
}

fn variants(map: &Map<String, Value>) -> Option<&Vec<Value>> {
    ["oneOf", "anyOf"]
        .iter()
        .find_map(|key| map.get(*key)?.as_array())
        .filter(|list| !list.is_empty())
}

fn is_null(schema: &Value) -> bool {
    schema.get("type").and_then(Value::as_str) == Some("null")
}

fn is_array(map: &Map<String, Value>) -> bool {
    let kind = map.get("type");
    kind.and_then(Value::as_str) == Some("array")
        || kind
            .and_then(Value::as_array)
            .is_some_and(|list| list.contains(&json!("array")))
        || kind.is_none() && map.contains_key("items")
}

fn is_hidden(map: &Map<String, Value>, direction: Direction) -> bool {
    let key = if direction == Direction::Request {
        "readOnly"
    } else {
        "writeOnly"
    };
    map.get(key) == Some(&Value::Bool(true)) || map.get("x-internal") == Some(&Value::Bool(true))
}

fn type_name(map: &Map<String, Value>, schemas: &Schemas, level: usize) -> String {
    if level > MAX_DEPTH {
        return "any".into();
    }
    let inner = |value: &Value| type_name(&schemas.owned(value).0, schemas, level + 1);
    let mut names: Vec<String> = match map.get("type") {
        Some(Value::String(name)) => vec![name.clone()],
        Some(Value::Array(names)) => names.iter().filter_map(Value::as_str).map(str::to_string).collect(),
        _ => Vec::new(),
    };
    if names.is_empty()
        && let Some(list) = variants(map)
    {
        for name in list.iter().map(inner) {
            let parts = if name.contains(" of ") {
                vec![name.as_str()]
            } else {
                name.split(" or ").collect()
            };
            for name in parts {
                if !names.iter().any(|known| known == name) {
                    names.push(name.to_string());
                }
            }
        }
    }
    if names.is_empty() {
        names.push(guessed_type(map).into());
    }
    if map.get("nullable") == Some(&Value::Bool(true)) && !names.iter().any(|name| name == "null") {
        names.push("null".into());
    }
    if let Some(at) = names.iter().position(|name| name == "null").filter(|_| names.len() > 1) {
        let null = names.remove(at);
        names.push(null);
    }
    let format = map.get("format").and_then(Value::as_str);
    let format = format.filter(|format| !matches!(*format, "int32" | "int64" | "float" | "double" | ""));
    let named = names.into_iter().map(|name| match name.as_str() {
        "array" => map
            .get("items")
            .map(inner)
            .filter(|item| item != "any")
            .map_or_else(|| "array".into(), |item| format!("array of {}", plural(&item))),
        "object" if !map.contains_key("properties") => match map.get("additionalProperties") {
            Some(values @ Value::Object(shape)) if !shape.is_empty() => format!("map of {}", plural(&inner(values))),
            _ => name,
        },
        "string" | "number" | "integer" => format.map_or(name.clone(), |format| format!("{name} ({format})")),
        _ => name,
    });
    named.collect::<Vec<_>>().join(" or ")
}

fn guessed_type(map: &Map<String, Value>) -> &'static str {
    if map.contains_key("properties") || map.contains_key("additionalProperties") {
        return "object";
    }
    if map.contains_key("items") {
        return "array";
    }
    let value = map.get("const").or_else(|| map.get("enum")?.as_array()?.first());
    match value {
        Some(Value::String(_)) => "string",
        Some(Value::Bool(_)) => "boolean",
        Some(Value::Number(number)) if number.is_f64() => "number",
        Some(Value::Number(_)) => "integer",
        _ if map.contains_key("pattern") || map.contains_key("maxLength") => "string",
        _ => "any",
    }
}

/// Several of a type. A choice with lists in it gets brackets, because it could be read in two ways.
fn plural(name: &str) -> String {
    if name.contains(" or ") && name.contains(" of ") {
        return format!("({name})");
    }
    if name.contains(" or ") {
        return name.split(" or ").map(plural).collect::<Vec<_>>().join(" or ");
    }
    if name == "null" || name == "any" {
        return name.to_string();
    }
    for whole in ["array", "map"] {
        if let Some(rest) = name.strip_prefix(whole).filter(|rest| rest.starts_with(" of ")) {
            return format!("{whole}s{rest}");
        }
    }
    match name.split_once(" (") {
        Some((name, format)) => format!("{name}s ({format}"),
        None => format!("{name}s"),
    }
}

fn given_example(map: &Map<String, Value>) -> Option<&Value> {
    map.get("example")
        .or_else(|| map.get("examples")?.as_array()?.first())
        .or_else(|| map.get("default").filter(|value| !value.is_null()))
        .or_else(|| map.get("const"))
        .or_else(|| map.get("enum")?.as_array()?.first())
}

fn scalar_example(map: &Map<String, Value>) -> Value {
    let kind = match map.get("type") {
        Some(Value::String(kind)) => kind.as_str(),
        Some(Value::Array(kinds)) => kinds
            .iter()
            .filter_map(Value::as_str)
            .find(|k| *k != "null")
            .unwrap_or("null"),
        _ => guessed_type(map),
    };
    let least = || {
        ["minimum", "exclusiveMinimum"]
            .iter()
            .find_map(|key| map.get(*key).filter(|v| v.is_number()))
    };
    match kind {
        "string" => json!(match map.get("format").and_then(Value::as_str).unwrap_or_default() {
            "date-time" => "2026-01-31T09:30:00Z",
            "date" => "2026-01-31",
            "time" => "09:30:00",
            "email" => "ada@example.com",
            "uuid" => "3fa85f64-5717-4562-b3fc-2c963f66afa6",
            "uri" | "url" => "https://example.com",
            "hostname" => "example.com",
            "ipv4" => "192.0.2.1",
            "ipv6" => "2001:db8::1",
            "byte" => "aGVsbG8=",
            "binary" => "<file>",
            "password" => "********",
            _ => "string",
        }),
        "integer" => least().cloned().unwrap_or_else(|| json!(1)),
        "number" => least().cloned().unwrap_or_else(|| json!(1.5)),
        "boolean" => json!(true),
        "object" => json!({}),
        "array" => json!([]),
        "null" => Value::Null,
        _ => json!("any value"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::content::Content;

    fn schema(root: Value) -> Document {
        Document::of_schema(&Content::new("."), "a.json", "", &Words::default(), root)
    }

    fn name(value: Value) -> String {
        Schemas::new(&schema(json!({})), None).type_of(&value)
    }

    #[test]
    fn types_in_words() {
        let choice = json!({ "anyOf": [{ "type": "string" }, { "type": "number" }] });
        let list = json!({ "type": "array", "items": choice });
        let map = json!({ "type": "object", "additionalProperties": choice });
        assert_eq!(
            name(json!({ "type": ["null", "string"], "format": "uuid" })),
            "string (uuid) or null"
        );
        assert_eq!(name(list.clone()), "array of strings or numbers");
        assert_eq!(
            name(json!({ "type": "array", "items": { "type": "array", "items": { "type": "string" } } })),
            "array of arrays of strings"
        );
        assert_eq!(
            name(json!({ "type": "object", "additionalProperties": map })),
            "map of (map of strings or numbers)"
        );
        assert_eq!(
            name(json!({ "oneOf": [list, { "type": "string" }] })),
            "array of strings or numbers or string"
        );
        assert_eq!(name(json!({ "enum": ["a"] })), "string");
        assert_eq!(name(json!({})), "any");
    }

    #[test]
    fn read_only_fields_are_left_out_of_requests() {
        let document = schema(json!({ "type": "object", "required": ["id"], "properties": {
            "id": { "type": "string", "readOnly": true },
            "pin": { "type": "string", "writeOnly": true },
        } }));
        let schemas = Schemas::new(&document, None);
        assert_eq!(
            schemas.list(document.root(), Direction::Request).trim(),
            "- `pin` string"
        );
        assert_eq!(
            schemas.list(document.root(), Direction::Response).trim(),
            "- `id` string, required"
        );
    }
}
