//! Reads the classes of a Kotlin or Java file as JSON schemas: constructor parameters, record components and fields,
//! with their KDoc or Javadoc. It follows classes within one file, and shows another type by its name.

use serde_json::{Map, Value, json};

use super::text::plain_line;
use super::typescript::{comment, describe, name_unknown};

const MAX_DEPTH: usize = 32;
const LONGEST_DEFAULT: usize = 60;
const KINDS: [&str; 5] = ["class", "interface", "record", "enum", "object"];
/// Annotations that hold the text for a field.
const TEXTS: [&str; 6] = [
    "Help",
    "Comment",
    "Description",
    "JsonPropertyDescription",
    "Schema",
    "Parameter",
];
/// Annotations that hold the name a field has in a file.
const NAMES: [&str; 5] = ["SerialName", "JsonProperty", "SerializedName", "Json", "Setting"];
const NEEDED: [&str; 4] = ["NotNull", "NonNull", "NotBlank", "NotEmpty"];
const HIDDEN: [&str; 3] = ["private", "protected", "internal"];

#[derive(Debug, Clone, Copy, PartialEq)]
enum Kind {
    Word,
    Text,
    Doc,
    Sign,
    Break,
}

#[derive(Debug, Clone, Copy)]
struct Token<'s> {
    kind: Kind,
    text: &'s str,
    start: usize,
}

impl Token<'_> {
    fn is(&self, text: &str) -> bool {
        self.text == text && matches!(self.kind, Kind::Word | Kind::Sign)
    }
}

/// What stands before a declaration.
#[derive(Default)]
struct Lead<'s> {
    doc: Option<String>,
    annotations: Vec<(&'s str, Option<String>)>,
    modifiers: Vec<&'s str>,
}

impl Lead<'_> {
    fn has(&self, modifier: &str) -> bool {
        self.modifiers.contains(&modifier)
    }

    fn annotation(&self, names: &[&str]) -> Option<&str> {
        let found = self
            .annotations
            .iter()
            .find(|(name, text)| names.contains(name) && text.is_some());
        found.and_then(|(_, text)| text.as_deref())
    }

    fn is_marked(&self, names: &[&str]) -> bool {
        self.annotations.iter().any(|(name, _)| names.contains(name))
    }
}

struct Class {
    name: String,
    parents: Vec<String>,
    is_sealed: bool,
    schema: Value,
}

/// `{ "$defs": { "Name": schema } }` with every class, record, interface and enum of the file.
pub fn schemas(source: &str, is_kotlin: bool) -> Value {
    let mut reader = Reader {
        source,
        tokens: tokens(source),
        at: 0,
        depth: 0,
        is_kotlin,
    };
    let mut classes: Vec<Class> = Vec::new();
    while reader.at < reader.tokens.len() {
        let lead = reader.lead();
        match reader.class(&lead) {
            Some(class) => classes.push(class),
            None => reader.at += 1,
        }
    }
    let mut all = Map::new();
    for class in &classes {
        let kinds = classes
            .iter()
            .filter(|other| class.is_sealed && other.parents.contains(&class.name));
        let kinds: Vec<Value> = kinds
            .map(|other| json!({ "$ref": format!("#/$defs/{}", other.name) }))
            .collect();
        let mut schema = class.schema.clone();
        if !kinds.is_empty() {
            schema = json!({ "description": schema.get("description"), "oneOf": kinds });
        }
        all.insert(class.name.clone(), schema);
    }
    let known: Vec<String> = all.keys().cloned().collect();
    for schema in all.values_mut() {
        name_unknown(schema, &known);
    }
    json!({ "$defs": all })
}

struct Reader<'s> {
    source: &'s str,
    tokens: Vec<Token<'s>>,
    at: usize,
    depth: usize,
    is_kotlin: bool,
}

impl<'s> Reader<'s> {
    fn peek(&self) -> Option<Token<'s>> {
        self.tokens.get(self.at).copied()
    }

    fn sees(&self, text: &str) -> bool {
        self.peek().is_some_and(|token| token.is(text))
    }

    fn eat(&mut self, text: &str) -> bool {
        let found = self.sees(text);
        self.at += usize::from(found);
        found
    }

    fn word(&mut self) -> Option<&'s str> {
        let token = self.peek().filter(|token| token.kind == Kind::Word)?;
        self.at += 1;
        Some(token.text)
    }

    fn lines(&mut self) {
        while self
            .peek()
            .is_some_and(|token| matches!(token.kind, Kind::Break | Kind::Doc))
        {
            self.at += 1;
        }
    }

    /// Whether the next sign, also on a later line, is this one. Moves past it.
    fn continues_with(&mut self, text: &str) -> bool {
        let start = self.at;
        self.lines();
        if self.eat(text) {
            return true;
        }
        self.at = start;
        false
    }

    /// Moves past the bracket that closes the one at this place.
    fn skip_brackets(&mut self) {
        let mut open = 0_usize;
        while let Some(token) = self.peek() {
            if token.kind == Kind::Sign {
                match token.text {
                    "(" | "[" | "{" | "<" => open += 1,
                    ")" | "]" | "}" | ">" => open = open.saturating_sub(1),
                    _ => {}
                }
            }
            self.at += 1;
            if open == 0 {
                return;
            }
        }
    }

    fn lead(&mut self) -> Lead<'s> {
        let mut lead = Lead::default();
        while let Some(token) = self.peek() {
            match token.kind {
                Kind::Doc => lead.doc = Some(clean(&comment(token.text))),
                Kind::Break => {}
                Kind::Sign if token.text == "@" => {
                    self.at += 1;
                    let mut name = self.word().unwrap_or_default();
                    if name == "interface" {
                        continue;
                    }
                    if self.eat(":") {
                        name = self.word().unwrap_or_default();
                    }
                    let start = self.at;
                    if self.sees("(") {
                        self.skip_brackets();
                    }
                    let inside = &self.tokens[start..self.at];
                    lead.annotations.push((last_part(name), annotation_text(inside)));
                    continue;
                }
                Kind::Word if is_modifier(token.text) && !self.is_name_next() => lead.modifiers.push(token.text),
                _ => break,
            }
            self.at += 1;
        }
        lead
    }

    /// A word such as `data` or `value` is also a fine name for a parameter.
    fn is_name_next(&self) -> bool {
        let next = self.tokens.get(self.at + 1);
        next.is_none_or(|next| next.kind == Kind::Sign && !["@", "<"].contains(&next.text))
    }

    fn class(&mut self, lead: &Lead) -> Option<Class> {
        let start = self.at;
        let mut kind = "";
        while let Some(token) = self.peek().filter(|token| KINDS.iter().any(|kind| token.is(kind))) {
            if kind != "enum" {
                kind = token.text;
            }
            self.at += 1;
        }
        let Some(name) = self.word().filter(|_| !kind.is_empty()) else {
            self.at = start;
            return None;
        };
        if self.sees("<") {
            self.skip_brackets();
        }
        let mut fields = Fields::default();
        let tags = tags_of(lead.doc.as_deref().unwrap_or_default());
        let before = self.at;
        self.lead();
        self.eat("constructor");
        if self.sees("(") {
            self.at += 1;
            self.parameters(&mut fields, &tags, kind == "record");
        } else {
            self.at = before;
        }
        let parents = self.parents();
        let mut schema = Value::Null;
        if self.continues_with("{") {
            let body = self.at;
            if kind == "enum" {
                schema = json!({ "enum": self.constants() });
            } else if kind != "record" {
                self.body(&mut fields, &tags, kind == "interface");
            }
            self.at = body;
        }
        if schema.is_null() {
            schema = fields.schema();
        }
        if let Some(map) = schema.as_object_mut().filter(|_| kind != "enum") {
            map.insert("title".into(), json!(name));
        }
        describe(&mut schema, lead.doc.clone());
        Some(Class {
            name: name.to_string(),
            parents,
            is_sealed: lead.has("sealed"),
            schema,
        })
    }

    /// The names after `:`, `extends`, `implements` and `permits`.
    fn parents(&mut self) -> Vec<String> {
        let mut out = Vec::new();
        let start = self.at;
        self.lines();
        if !(self.sees(":") || self.sees("extends") || self.sees("implements") || self.sees("permits")) {
            self.at = start;
            return out;
        }
        while let Some(token) = self.peek() {
            match token.text {
                "{" | ";" | "}" => break,
                "(" | "<" => {
                    self.skip_brackets();
                    continue;
                }
                _ if token.kind == Kind::Word => out.push(last_part(token.text).to_string()),
                _ if token.kind == Kind::Break && !self.goes_on() => break,
                _ => {}
            }
            self.at += 1;
        }
        out
    }

    /// Whether a list of parents goes on after this line break.
    fn goes_on(&self) -> bool {
        let is_comma = self.tokens[..self.at]
            .last()
            .is_some_and(|token| token.is(",") || token.is(":"));
        let next = self.tokens[self.at..].iter().find(|token| token.kind != Kind::Break);
        is_comma || next.is_some_and(|next| ["{", ",", "extends", "implements", "permits"].contains(&next.text))
    }

    /// `/** … */ @Help("…") val port: Int = 8080, …)` in Kotlin and `int port, …)` in a Java record.
    fn parameters(&mut self, fields: &mut Fields, tags: &[(String, String)], is_record: bool) {
        loop {
            let lead = self.lead();
            if self.at >= self.tokens.len() || self.eat(")") {
                return;
            }
            let start = self.at;
            if self.is_kotlin {
                self.kotlin_field(fields, &lead, tags);
            } else {
                self.java_field(fields, &lead, tags, is_record);
            }
            self.lines();
            self.eat(",");
            self.at += usize::from(self.at == start);
        }
    }

    fn body(&mut self, fields: &mut Fields, tags: &[(String, String)], is_interface: bool) {
        loop {
            let lead = self.lead();
            if self.at >= self.tokens.len() || self.eat("}") {
                return;
            }
            let start = self.at;
            let is_hidden = HIDDEN.iter().any(|word| lead.has(word)) && self.is_kotlin;
            let is_field = if self.is_kotlin {
                lead.has("val") || lead.has("var")
            } else {
                !lead.has("static") && !lead.has("transient") && !is_interface && !self.sees("{")
            };
            if is_field && !is_hidden && !lead.has("override") && !KINDS.iter().any(|kind| self.sees(kind)) {
                let count = fields.properties.len();
                if self.is_kotlin {
                    self.kotlin_field(fields, &lead, tags);
                    if self.continues_with("get") && fields.properties.len() > count {
                        fields.drop_last();
                    }
                } else {
                    self.java_field(fields, &lead, tags, false);
                }
            }
            self.skip_member();
            self.at += usize::from(self.at == start && !self.sees("}"));
        }
    }

    /// Moves to the start of the next member of a class.
    fn skip_member(&mut self) {
        while let Some(token) = self.peek() {
            match token.text {
                "}" => return,
                "{" => {
                    self.skip_brackets();
                    return;
                }
                "(" => {
                    self.skip_brackets();
                    continue;
                }
                ";" => {
                    self.at += 1;
                    return;
                }
                _ if token.kind == Kind::Break && self.is_kotlin && !self.value_goes_on() => return,
                _ => self.at += 1,
            }
        }
    }

    /// `= x` on the next line belongs to this one, and so does `.map { }`.
    fn value_goes_on(&self) -> bool {
        let next = self.tokens[self.at..].iter().find(|token| token.kind != Kind::Break);
        next.is_some_and(|next| next.text.starts_with(['=', '.', '?', '{', ':']))
    }

    fn kotlin_field(&mut self, fields: &mut Fields, lead: &Lead, tags: &[(String, String)]) {
        let Some(name) = self.word() else { return };
        self.lines();
        let mut schema = json!({});
        let mut is_nullable = false;
        let has_type = self.eat(":");
        if has_type {
            (schema, is_nullable) = self.kotlin_type();
            if lead.has("vararg") {
                schema = json!({ "type": "array", "items": schema });
            }
        }
        let is_lazy = self.sees("by");
        let default = self.continues_with("=").then(|| self.default());
        if !has_type && default.is_none() {
            return;
        }
        if let (false, Some(Some(value))) = (has_type, &default)
            && let Some(kind) = kind_of(value)
        {
            schema = json!({ "type": kind });
        }
        let is_required = !is_nullable && default.is_none() && !is_lazy && !lead.has("vararg");
        fields.add(
            name.trim_matches('`'),
            schema,
            default.flatten(),
            is_required,
            lead,
            tags,
        );
    }

    fn java_field(&mut self, fields: &mut Fields, lead: &Lead, tags: &[(String, String)], is_record: bool) {
        let start = self.at;
        let (mut schema, is_optional) = self.java_type();
        let is_list = self.eat("...");
        let Some(name) = self.word() else {
            self.at = start;
            return;
        };
        if self.sees("(") {
            return;
        }
        if is_list || self.is_array() {
            schema = json!({ "type": "array", "items": schema });
        }
        let default = self.continues_with("=").then(|| self.default());
        let is_needed = lead.is_marked(&NEEDED) || is_record && !is_optional && !lead.is_marked(&["Nullable"]);
        fields.add(
            name,
            schema,
            default.clone().flatten(),
            is_needed && default.is_none(),
            lead,
            tags,
        );
    }

    /// The type, and whether it can be null.
    fn kotlin_type(&mut self) -> (Value, bool) {
        self.lead();
        if self.sees("(") {
            let start = self.at;
            self.skip_brackets();
            if self.eat("->") {
                self.kotlin_type();
                return (json!({ "type": "function" }), false);
            }
            self.at = start + 1;
            let (inner, _) = self.kotlin_type();
            self.eat(")");
            return (inner, self.eat("?"));
        }
        let Some(name) = self.word() else {
            return (json!({}), false);
        };
        let schema = self.named(name);
        (schema, self.eat("?"))
    }

    fn java_type(&mut self) -> (Value, bool) {
        self.lead();
        let Some(name) = self.word() else {
            return (json!({}), false);
        };
        let mut schema = self.named(name);
        while self.is_array() {
            schema = json!({ "type": "array", "items": schema });
        }
        (schema, last_part(name) == "Optional")
    }

    fn is_array(&mut self) -> bool {
        let is_array = matches!(self.tokens.get(self.at..self.at + 2), Some([a, b]) if a.is("[") && b.is("]"));
        self.at += 2 * usize::from(is_array);
        is_array
    }

    fn named(&mut self, name: &str) -> Value {
        let mut inner = Vec::new();
        self.depth += 1;
        if self.sees("<") && self.depth > MAX_DEPTH {
            self.skip_brackets();
        } else if self.eat("<") {
            while self.at < self.tokens.len() && !self.eat(">") {
                self.lines();
                let start = self.at;
                while self.eat("*") || self.eat("?") || self.eat("out") || self.eat("in") || self.eat("extends") {}
                if !self.sees(",") && !self.sees(">") {
                    let (schema, _) = if self.is_kotlin {
                        self.kotlin_type()
                    } else {
                        self.java_type()
                    };
                    inner.push(schema);
                }
                self.lines();
                self.eat(",");
                self.at += usize::from(self.at == start);
            }
        }
        self.depth -= 1;
        let kind = |kind: &str| json!({ "type": kind });
        match last_part(name) {
            "String" | "CharSequence" | "Char" | "char" | "Character" => kind("string"),
            "Int" | "Integer" | "int" | "Long" | "long" | "Short" | "short" | "Byte" | "byte" | "UInt" | "ULong"
            | "BigInteger" => kind("integer"),
            "Double" | "double" | "Float" | "float" | "BigDecimal" | "Number" => kind("number"),
            "Boolean" | "boolean" => kind("boolean"),
            "Any" | "Object" => json!({}),
            "IntArray" | "LongArray" => json!({ "type": "array", "items": { "type": "integer" } }),
            "Optional" if inner.len() == 1 => inner.remove(0),
            list if ["List", "Set", "Collection", "Array", "Iterable", "Sequence"]
                .iter()
                .any(|end| list.ends_with(end))
                && inner.len() == 1 =>
            {
                json!({ "type": "array", "items": inner.remove(0) })
            }
            map if map.ends_with("Map") && inner.len() == 2 => {
                json!({ "type": "object", "additionalProperties": inner.remove(1) })
            }
            other => json!({ "$ref": format!("#/$defs/{other}") }),
        }
    }

    /// The value after `=`, up to the end of the member. `None` for one that says nothing.
    fn default(&mut self) -> Option<Value> {
        self.lines();
        let from = self.at;
        while let Some(token) = self.peek() {
            match token.text {
                "(" | "[" | "{" => {
                    self.skip_brackets();
                    continue;
                }
                "," | ";" | ")" | "}" if token.kind == Kind::Sign => break,
                _ if token.kind == Kind::Break && !self.value_goes_on() => break,
                _ => self.at += 1,
            }
        }
        let (first, last) = (self.tokens[from..self.at].first()?, self.tokens[from..self.at].last()?);
        value_of(&self.source[first.start..last.start + last.text.len()])
    }

    fn constants(&mut self) -> Vec<Value> {
        let mut out = Vec::new();
        loop {
            self.lead();
            let Some(name) = self.word() else { return out };
            out.push(json!(name));
            if self.sees("(") {
                self.skip_brackets();
            }
            self.lines();
            if self.sees("{") {
                self.skip_brackets();
            }
            self.lines();
            if !self.eat(",") {
                return out;
            }
        }
    }
}

#[derive(Default)]
struct Fields {
    properties: Map<String, Value>,
    required: Vec<String>,
}

impl Fields {
    fn add(
        &mut self,
        name: &str,
        mut schema: Value,
        default: Option<Value>,
        is_required: bool,
        lead: &Lead,
        tags: &[(String, String)],
    ) {
        let from_class = || tags.iter().find(|(tag, _)| tag == name).map(|(_, text)| text.clone());
        let written = lead.annotation(&TEXTS).map(str::to_string);
        let about = lead.doc.clone().or(written).or_else(from_class);
        if about.as_deref().is_some_and(|text| text.contains("@internal")) {
            return;
        }
        if let (Some(map), Some(default)) = (schema.as_object_mut(), default) {
            map.insert("default".into(), default);
        }
        describe(&mut schema, about);
        if lead.is_marked(&["Deprecated"])
            && let Some(map) = schema.as_object_mut()
        {
            map.insert("deprecated".into(), json!(true));
            if let Some(reason) = lead.annotation(&["Deprecated"]) {
                let text = map.get("description").and_then(Value::as_str).unwrap_or_default();
                let text = format!("{text}\n\n{reason}").trim().to_string();
                map.insert("description".into(), json!(text));
            }
        }
        let name = lead.annotation(&NAMES).unwrap_or(name).to_string();
        if is_required {
            self.required.push(name.clone());
        }
        self.properties.insert(name, schema);
    }

    fn drop_last(&mut self) {
        if let Some(name) = self.properties.keys().next_back().cloned() {
            self.properties.shift_remove(&name);
            self.required.retain(|other| *other != name);
        }
    }

    fn schema(self) -> Value {
        json!({ "type": "object", "properties": self.properties, "required": self.required })
    }
}

fn is_modifier(word: &str) -> bool {
    const WORDS: &str = "public private protected internal open abstract final sealed data value inline inner companion \
        override lateinit const val var vararg suspend static transient volatile annotation expect actual crossinline \
        noinline default";
    WORDS.split_whitespace().any(|modifier| modifier == word)
}

fn last_part(name: &str) -> &str {
    name.rsplit('.').next().unwrap_or(name)
}

/// The first text in an annotation, also when it has a name, as in `@Schema(description = "…")`.
fn annotation_text(tokens: &[Token]) -> Option<String> {
    let named = tokens
        .iter()
        .position(|token| token.is("description") || token.is("name"))
        .unwrap_or(0);
    let parts: Vec<String> = tokens[named..]
        .iter()
        .skip_while(|token| token.kind != Kind::Text)
        .take_while(|token| token.kind != Kind::Sign || token.is("+"))
        .filter(|token| token.kind == Kind::Text)
        .map(|token| unquoted(token.text))
        .collect();
    Some(parts.concat()).filter(|text| !text.is_empty())
}

fn unquoted(text: &str) -> String {
    if let Some(text) = text.strip_prefix("\"\"\"") {
        return plain_line(text.trim_end_matches("\"\"\""));
    }
    crate::literal::parse(text)
        .and_then(|value| value.as_str().map(str::to_string))
        .unwrap_or_else(|| text.trim_matches('"').to_string())
}

fn kind_of(value: &Value) -> Option<&'static str> {
    match value {
        Value::Bool(_) => Some("boolean"),
        Value::Number(number) if number.is_i64() => Some("integer"),
        Value::Number(_) => Some("number"),
        Value::Array(_) => Some("array"),
        _ => None,
    }
}

/// `8080L` as 8080, `Mode.ON` as ON and `listOf("a")` as `["a"]`. Other code stays as it is written when it is short.
fn value_of(code: &str) -> Option<Value> {
    if code == "null" || code.is_empty() {
        return None;
    }
    if code.starts_with('"') {
        return Some(json!(unquoted(code)));
    }
    let number = code.trim_end_matches(['L', 'f', 'F', 'd', 'D']).replace('_', "");
    if let Ok(number) = number.parse::<serde_json::Number>() {
        return Some(Value::Number(number));
    }
    if code == "true" || code == "false" {
        return Some(json!(code == "true"));
    }
    if let Some((call, inside)) = code.split_once('(').filter(|_| code.ends_with(')')) {
        let call = call.trim_start_matches("new ").split('<').next().unwrap_or(call);
        let inside = &inside[..inside.len() - 1];
        let is_list = [
            "listOf",
            "setOf",
            "arrayOf",
            "ListOf",
            "SetOf",
            "List.of",
            "Set.of",
            "emptyList",
            "emptySet",
        ];
        let is_empty_list = ["ArrayList", "HashSet"].contains(&call) && inside.is_empty();
        if is_empty_list || is_list.iter().any(|name| call.ends_with(name)) {
            if let Some(items) = crate::literal::parse(&format!("[{inside}]")) {
                return Some(items);
            }
        } else if inside.is_empty()
            && ["emptyMap", "mapOf", "Map.of", "HashMap"]
                .iter()
                .any(|name| call.ends_with(name))
        {
            return Some(json!({}));
        }
    }
    let is_constant = code.starts_with(char::is_uppercase)
        && code.contains('.')
        && code.chars().all(|c| c.is_alphanumeric() || c == '.' || c == '_');
    let shown = if is_constant { last_part(code) } else { code };
    (shown.len() <= LONGEST_DEFAULT && !shown.contains('\n')).then(|| json!(shown))
}

/// `@param port …` and `@property port …` in the comment of a class.
fn tags_of(doc: &str) -> Vec<(String, String)> {
    let tags = doc.split("\n@").skip(usize::from(!doc.starts_with('@')));
    let tags = tags.filter_map(|tag| {
        let tag = tag.trim_start_matches('@');
        let rest = tag.strip_prefix("param ").or_else(|| tag.strip_prefix("property "))?;
        let (name, text) = rest.trim_start().split_once(char::is_whitespace)?;
        Some((name.to_string(), plain_line(text)))
    });
    tags.collect()
}

/// `{@code x}`, `{@link Lamp}` and `[Lamp]` become code, and `<p>` a new paragraph.
fn clean(doc: &str) -> String {
    let mut out = String::with_capacity(doc.len());
    let mut rest = doc;
    let mut in_code = false;
    while let Some(c) = rest.chars().next() {
        in_code ^= c == '`';
        if !in_code {
            if let Some((tag, after)) = rest.strip_prefix("{@").and_then(|inside| inside.split_once('}')) {
                let (_, text) = tag.split_once(' ').unwrap_or(("", tag));
                out.push_str(&format!("`{}`", text.trim().trim_start_matches('#')));
                rest = after;
                continue;
            }
            if let Some(after) = rest.strip_prefix("<p>").or_else(|| rest.strip_prefix("</p>")) {
                out.truncate(out.trim_end().len());
                out.push_str("\n\n");
                rest = after.trim_start();
                continue;
            }
            if let Some((name, after)) = rest.strip_prefix('[').and_then(|inside| inside.split_once(']'))
                && !after.starts_with(['(', '['])
                && name.chars().all(|c| c.is_alphanumeric() || c == '.' || c == '_')
                && !name.is_empty()
            {
                out.push_str(&format!("`{name}`"));
                rest = after;
                continue;
            }
        }
        out.push(c);
        rest = &rest[c.len_utf8()..];
    }
    out.trim().to_string()
}

fn tokens(source: &str) -> Vec<Token<'_>> {
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(c) = source[at..].chars().next() {
        let rest = &source[at..];
        let (kind, length) = if c == '\n' {
            (Some(Kind::Break), 1)
        } else if c.is_whitespace() {
            (None, c.len_utf8())
        } else if rest.starts_with("//") {
            (None, rest.find('\n').unwrap_or(rest.len()))
        } else if rest.starts_with("/*") {
            let length = rest.find("*/").map_or(rest.len(), |end| end + 2);
            if rest.starts_with("/**") && length > 4 && rest[..length].ends_with("*/") {
                out.push(Token {
                    kind: Kind::Doc,
                    text: &rest[3..length - 2],
                    start: at,
                });
            }
            (None, length)
        } else if let Some(inside) = rest.strip_prefix("\"\"\"") {
            let length = inside.find("\"\"\"").map_or(rest.len(), |end| end + 6);
            (Some(Kind::Text), length)
        } else if c == '"' || c == '\'' {
            (Some(Kind::Text), quoted_length(rest, c))
        } else if let Some(sign) = ["...", "->"].iter().find(|sign| rest.starts_with(**sign)) {
            (Some(Kind::Sign), sign.len())
        } else {
            let is_word = |c: char| c.is_alphanumeric() || matches!(c, '_' | '.' | '$' | '`');
            let length = rest.find(|c| !is_word(c)).unwrap_or(rest.len());
            let kind = if length == 0 { Kind::Sign } else { Kind::Word };
            (Some(kind), length.max(c.len_utf8()))
        };
        if let Some(kind) = kind {
            out.push(Token {
                kind,
                text: &rest[..length],
                start: at,
            });
        }
        at += length;
    }
    out
}

fn quoted_length(rest: &str, quote: char) -> usize {
    let mut is_escaped = false;
    for (i, c) in rest.char_indices().skip(1) {
        if is_escaped {
            is_escaped = false;
        } else if c == '\\' {
            is_escaped = true;
        } else if c == quote || c == '\n' {
            return i + 1;
        }
    }
    rest.len()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kotlin(source: &str, name: &str) -> Value {
        schemas(source, true)["$defs"][name].clone()
    }

    fn java(source: &str, name: &str) -> Value {
        schemas(source, false)["$defs"][name].clone()
    }

    #[test]
    fn kotlin_constructor() {
        let it = kotlin(
            r#"
package a.b

import kotlin.time.Duration

/**
 * A lamp, see [Room].
 *
 * @property name Name in the app.
 * @param pin Pin on the board
 *   that it is connected to.
 */
@Serializable
data class Lamp(
    val name: String,
    val pin: Int = 4,
    /** Rooms with this lamp. */
    val rooms: List<Room> = emptyList(),
    @Help("How " + "bright.") @SerialName("light-level") var level: Double? = 0.5,
    val mode: Mode = Mode.AUTO,
    val fade: Duration = 5.seconds,
    @Deprecated("Use rooms.") private val room: Room?,
    val labels: Map<String, List<String>> = mapOf(),
    val onChange: (Lamp, Int) -> Unit = {},
    vararg tags: String,
) : Thing(), Named<String> {
    val shown get() = name
    val full: String
        get() = "$name $pin"
    /** Seconds since the start. */
    var age = 0L
    private val secret = 1
    fun toggle(times: Int = 1) { val inner = 2 }
    data class Room(val id: String)
}

enum class Mode(val x: Int) { /** By itself. */ AUTO(1), OFF(2) { override fun a() {} }; val y = 1 }
"#,
            "Lamp",
        );
        assert_eq!(it["description"], "A lamp, see `Room`.");
        let fields = it["properties"].as_object().unwrap();
        let names: Vec<_> = fields.keys().map(String::as_str).collect();
        assert_eq!(
            names,
            [
                "name",
                "pin",
                "rooms",
                "light-level",
                "mode",
                "fade",
                "room",
                "labels",
                "onChange",
                "tags",
                "age"
            ]
        );
        assert_eq!(it["required"], json!(["name"]));
        assert_eq!(
            fields["name"],
            json!({"type": "string", "description": "Name in the app."})
        );
        assert_eq!(
            fields["pin"]["description"],
            "Pin on the board that it is connected to."
        );
        assert_eq!(fields["pin"]["default"], 4);
        assert_eq!(fields["rooms"]["items"]["$ref"], "#/$defs/Room");
        assert_eq!(fields["rooms"]["default"], json!([]));
        assert_eq!(fields["light-level"]["description"], "How bright.");
        assert_eq!(fields["mode"]["default"], "AUTO");
        assert_eq!(fields["fade"], json!({"default": "5.seconds", "type": "Duration"}));
        assert_eq!(fields["room"]["deprecated"], true);
        assert_eq!(fields["room"]["description"], "Use rooms.");
        assert_eq!(fields["labels"]["additionalProperties"]["type"], "array");
        assert_eq!(fields["onChange"]["type"], "function");
        assert_eq!(
            fields["age"],
            json!({"type": "integer", "default": 0, "description": "Seconds since the start."})
        );
    }

    #[test]
    fn enums_nested_and_sealed_classes() {
        let source = "/** What to do. */\nsealed interface Action {\n  data class Wait(val ms: Long) : Action\n  data object Stop : Action\n}\nclass Jump(val to: Int) : Base(), Action\nenum class Mode { ON, OFF }";
        let refs = json!([{"$ref": "#/$defs/Wait"}, {"$ref": "#/$defs/Stop"}, {"$ref": "#/$defs/Jump"}]);
        assert_eq!(
            kotlin(source, "Action"),
            json!({"description": "What to do.", "oneOf": refs})
        );
        assert_eq!(kotlin(source, "Mode"), json!({"enum": ["ON", "OFF"]}));
    }

    #[test]
    fn java_records_and_classes() {
        let source = r#"
/**
 * A lamp with a {@code pin}.
 * <p>Second.
 *
 * @param name  Name in the app
 */
public record Lamp(@NotNull String name, int pin, Optional<String> room, @Nullable int[] steps) implements Thing {
    public Lamp { if (pin < 0) throw new X("a"); }
}

@ConfigurationProperties("lamp")
public class Settings extends Base<Lamp> {
    private static final int MAX = 3;
    /** Port of the page. */
    private int port = 8_080;
    @NotNull private String host;
    private List<Lamp> lamps = new ArrayList<>();
    private Mode mode = Mode.ON;
    private Duration timeout = Duration.ofSeconds(30);

    public int getPort() { return port; }
    abstract void run();
    public Settings(int port) { this.port = port; }
    static { MAX = 1; }
    enum Mode { ON, OFF; }
}
"#;
        let lamp = java(source, "Lamp");
        assert_eq!(lamp["description"], "A lamp with a `pin`.\n\nSecond.");
        assert_eq!(lamp["required"], json!(["name", "pin"]));
        assert_eq!(lamp["properties"]["name"]["description"], "Name in the app");
        assert_eq!(lamp["properties"]["steps"]["items"]["type"], "integer");
        let settings = java(source, "Settings");
        let names: Vec<_> = settings["properties"].as_object().unwrap().keys().cloned().collect();
        assert_eq!(names, ["port", "host", "lamps", "mode", "timeout"]);
        assert_eq!(settings["required"], json!(["host"]));
        assert_eq!(settings["properties"]["port"]["default"], 8080);
        assert_eq!(settings["properties"]["lamps"]["default"], json!([]));
        assert_eq!(settings["properties"]["timeout"]["default"], "Duration.ofSeconds(30)");
        assert_eq!(java(source, "Mode"), json!({"enum": ["ON", "OFF"]}));
    }

    #[test]
    fn broken_code_ends() {
        for source in [
            "class",
            "class A(",
            "class A(val",
            "class A { val",
            "enum class A {",
            "record A(int",
            "class A(val x: List<",
            "@",
            "class A : ",
            "class A(val a: Int = (",
        ] {
            schemas(source, true);
            schemas(source, false);
        }
    }
}
