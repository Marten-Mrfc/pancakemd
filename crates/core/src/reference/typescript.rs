//! Reads the interfaces and types of a TypeScript file as JSON schemas, with their doc comments.
//! It follows declarations within one file, and shows a type that it does not know by its name.

use serde_json::{Map, Value, json};

use super::text::plain_line;

const MAX_DEPTH: usize = 32;

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Word(String),
    Text(String),
    Sign(&'static str),
    Doc(String),
    Break,
}

const SIGNS: [&str; 20] = [
    "=>", "...", "{", "}", "[", "]", "(", ")", "<", ">", "|", "&", ":", ";", ",", "?", "=", "-", "+", "!",
];

/// `{ "$defs": { "Name": schema } }` with every interface and type alias of the file.
pub fn schemas(source: &str) -> Value {
    let mut reader = Reader {
        tokens: tokens(source),
        at: 0,
        depth: 0,
    };
    let mut all = Map::new();
    while reader.at < reader.tokens.len() {
        let about = reader.doc();
        while matches!(reader.peek(), Some(Token::Word(word)) if word == "export" || word == "declare") {
            reader.at += 1;
        }
        let is_kind = matches!(reader.peek(), Some(Token::Word(word)) if word == "interface" || word == "type");
        let (true, Some(Token::Word(name))) = (is_kind, reader.tokens.get(reader.at + 1).cloned()) else {
            reader.at += 1;
            continue;
        };
        reader.at += 2;
        if let Some(mut schema) = reader.declaration() {
            describe(&mut schema, about);
            all.insert(name, schema);
        }
    }
    let known: Vec<String> = all.keys().cloned().collect();
    for schema in all.values_mut() {
        name_unknown(schema, &known);
    }
    json!({ "$defs": all })
}

struct Reader {
    tokens: Vec<Token>,
    at: usize,
    depth: usize,
}

impl Reader {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.at)
    }

    fn eat(&mut self, sign: &str) -> bool {
        let found = matches!(self.peek(), Some(Token::Sign(next)) if *next == sign);
        self.at += usize::from(found);
        found
    }

    /// Skips line breaks where they end nothing, and forgets the comments between them.
    fn lines(&mut self) {
        while matches!(self.peek(), Some(Token::Break | Token::Doc(_))) {
            self.at += 1;
        }
    }

    fn doc(&mut self) -> Option<String> {
        let mut last = None;
        while let Some(token) = self.peek() {
            match token {
                Token::Doc(text) => last = Some(text.clone()),
                Token::Break => {}
                _ => break,
            }
            self.at += 1;
        }
        last
    }

    fn declaration(&mut self) -> Option<Value> {
        if self.eat("<") {
            self.skip_to(">");
        }
        if self.eat("=") {
            return Some(self.union());
        }
        let mut parents = Vec::new();
        if matches!(self.peek(), Some(Token::Word(word)) if word == "extends") {
            self.at += 1;
            loop {
                parents.push(self.single());
                if !self.eat(",") {
                    break;
                }
            }
        }
        self.lines();
        if !self.eat("{") {
            return None;
        }
        let own = self.members();
        if parents.is_empty() {
            return Some(own);
        }
        parents.push(own);
        Some(json!({ "allOf": parents }))
    }

    fn members(&mut self) -> Value {
        let mut properties = Map::new();
        let mut required = Vec::new();
        let mut out = Map::from_iter([("type".to_string(), json!("object"))]);
        loop {
            let about = self.doc();
            if self.eat("}") || self.peek().is_none() {
                break;
            }
            if self.eat(";") || self.eat(",") {
                continue;
            }
            if self.eat("[") {
                self.skip_to("]");
                if self.eat(":") {
                    let values = self.union();
                    out.insert("additionalProperties".into(), values);
                }
                continue;
            }
            let Some(name) = self.member_name() else {
                self.at += 1;
                continue;
            };
            let optional = self.eat("?");
            let mut schema = if self.eat("(") {
                self.skip_to(")");
                if self.eat(":") {
                    self.union();
                }
                json!({ "type": "function" })
            } else if self.eat(":") {
                self.union()
            } else {
                continue;
            };
            if about.as_deref().is_some_and(|text| text.contains("@internal")) {
                continue;
            }
            describe(&mut schema, about);
            if !optional {
                required.push(name.clone());
            }
            properties.insert(name, schema);
        }
        out.insert("properties".into(), Value::Object(properties));
        out.insert("required".into(), json!(required));
        Value::Object(out)
    }

    fn member_name(&mut self) -> Option<String> {
        while matches!(self.peek(), Some(Token::Word(word)) if word == "readonly")
            && matches!(self.tokens.get(self.at + 1), Some(Token::Word(_) | Token::Text(_)))
        {
            self.at += 1;
        }
        let (Token::Word(name) | Token::Text(name)) = self.peek()?.clone() else {
            return None;
        };
        self.at += 1;
        Some(name)
    }

    fn union(&mut self) -> Value {
        if self.depth > MAX_DEPTH {
            self.at += 1;
            return json!({});
        }
        self.depth += 1;
        self.lines();
        self.eat("|");
        let mut options = vec![self.intersection()];
        while self.continues_with("|") {
            options.push(self.intersection());
        }
        self.depth -= 1;
        options.retain(|option| option.get("type") != Some(&json!("undefined")));
        if options.len() == 1 {
            return options.remove(0);
        }
        let constants: Vec<Value> = options
            .iter()
            .filter_map(|option| option.get("const").cloned())
            .collect();
        let is_flag = |value: &Value| value.is_boolean();
        if constants.len() == options.len() && !constants.is_empty() && !constants.iter().all(is_flag) {
            return json!({ "enum": constants });
        }
        if constants.len() > 1 && constants.iter().all(Value::is_string) {
            options.retain(|option| option.get("const").is_none());
            options.insert(0, json!({ "enum": constants }));
        }
        json!({ "anyOf": options })
    }

    /// A type may go on after a line break when the next line starts with the sign.
    fn continues_with(&mut self, sign: &str) -> bool {
        let start = self.at;
        self.lines();
        if self.eat(sign) {
            self.lines();
            return true;
        }
        self.at = start;
        false
    }

    fn intersection(&mut self) -> Value {
        let mut parts = vec![self.single()];
        while self.continues_with("&") {
            parts.push(self.single());
        }
        if parts.len() == 1 {
            parts.remove(0)
        } else {
            json!({ "allOf": parts })
        }
    }

    fn single(&mut self) -> Value {
        self.lines();
        let start = self.at;
        let mut schema = self.base();
        while matches!(
            self.tokens.get(self.at..self.at + 2),
            Some([Token::Sign("["), Token::Sign("]")])
        ) {
            self.at += 2;
            schema = json!({ "type": "array", "items": schema });
        }
        if self.eat("[") {
            let list = self.listed(start);
            self.skip_to("]");
            return list.unwrap_or_else(|| json!({}));
        }
        schema
    }

    /// The texts of a list in the file, for `(typeof SIZES)[number]` that starts at `start`.
    fn listed(&self, start: usize) -> Option<Value> {
        let written = &self.tokens[start..self.at];
        let at = written
            .iter()
            .position(|token| *token == Token::Word("typeof".into()))?;
        let name = written.get(at + 1)?;
        let is_list = |four: &[Token]| {
            four[0] == Token::Word("const".into())
                && four[1] == *name
                && four[2..] == [Token::Sign("="), Token::Sign("[")]
        };
        let from = self.tokens.windows(4).position(is_list)? + 4;
        let texts: Vec<&String> = self.tokens[from..]
            .iter()
            .take_while(|token| **token != Token::Sign("]"))
            .filter_map(|token| {
                if let Token::Text(text) = token {
                    Some(text)
                } else {
                    None
                }
            })
            .collect();
        match texts.len() {
            0 => None,
            1 => Some(json!({ "type": "string" })),
            _ => Some(json!({ "enum": texts })),
        }
    }

    fn base(&mut self) -> Value {
        if self.eat("{") {
            return self.members();
        }
        if self.eat("[") {
            self.skip_to("]");
            return json!({ "type": "array" });
        }
        if self.eat("(") {
            let start = self.at;
            self.skip_to(")");
            if self.eat("=>") {
                self.union();
                return json!({ "type": "function" });
            }
            self.at = start;
            let inner = self.union();
            self.lines();
            self.eat(")");
            return inner;
        }
        let Some(token) = self.peek().cloned() else {
            return json!({});
        };
        match token {
            Token::Text(text) => {
                self.at += 1;
                json!({ "const": text })
            }
            Token::Word(word) => {
                self.at += 1;
                self.named(&word)
            }
            _ => json!({}),
        }
    }

    fn named(&mut self, word: &str) -> Value {
        match word {
            "string" | "number" | "boolean" | "null" | "undefined" | "object" => return json!({ "type": word }),
            "any" | "unknown" | "never" => return json!({}),
            "true" | "false" => return json!({ "const": word == "true" }),
            "readonly" => return self.single(),
            "typeof" | "keyof" => {
                self.single();
                return json!({ "type": "string" });
            }
            _ => {}
        }
        if let Ok(number) = word.parse::<serde_json::Number>() {
            return json!({ "const": number });
        }
        let mut inner = Vec::new();
        if self.eat("<") {
            loop {
                inner.push(self.union());
                if !self.eat(",") {
                    break;
                }
            }
            self.lines();
            self.eat(">");
        }
        match (word, inner.len()) {
            ("Array" | "ReadonlyArray" | "Set", 1) => json!({ "type": "array", "items": inner.remove(0) }),
            ("Partial" | "Required" | "Readonly" | "Promise", 1) => inner.remove(0),
            ("Pick" | "Omit", 2) => json!({ "type": "object" }),
            ("Record" | "Map", 2) => json!({ "type": "object", "additionalProperties": inner.remove(1) }),
            _ => json!({ "$ref": format!("#/$defs/{word}") }),
        }
    }

    /// Moves past the sign that closes what was just opened.
    fn skip_to(&mut self, close: &str) {
        let mut open = 1;
        let opens = match close {
            ")" => "(",
            "]" => "[",
            "}" => "{",
            _ => "<",
        };
        while let Some(token) = self.peek() {
            if let Token::Sign(sign) = token {
                if *sign == opens {
                    open += 1;
                } else if *sign == close {
                    open -= 1;
                }
            }
            self.at += 1;
            if open == 0 {
                return;
            }
        }
    }
}

pub fn describe(schema: &mut Value, about: Option<String>) {
    let (Some(about), Some(map)) = (about, schema.as_object_mut()) else {
        return;
    };
    let (text, tags) = about.split_at(tag_start(&about));
    if !text.trim().is_empty() {
        map.insert("description".into(), json!(text.trim()));
    }
    for tag in tags.split("\n@") {
        let tag = tag.trim_start_matches('@');
        let (name, value) = tag.split_once(char::is_whitespace).unwrap_or((tag, ""));
        let value = value.trim();
        match name {
            "default" | "defaultValue" => {
                let value = value.trim_matches('`');
                let parsed = crate::literal::parse(value).unwrap_or_else(|| json!(value));
                map.insert("default".into(), parsed);
            }
            "deprecated" => {
                map.insert("deprecated".into(), json!(true));
                if !value.is_empty() {
                    let text = map.get("description").and_then(Value::as_str).unwrap_or_default();
                    let text = format!("{text}\n\n{}", plain_line(value));
                    map.insert("description".into(), json!(text.trim()));
                }
            }
            _ => {}
        }
    }
}

fn tag_start(text: &str) -> usize {
    if text.starts_with('@') {
        return 0;
    }
    text.find("\n@").unwrap_or(text.len())
}

/// A type from another file has no fields here, so only its name is shown.
pub fn name_unknown(value: &mut Value, known: &[String]) {
    match value {
        Value::Object(map) => {
            let name = map
                .get("$ref")
                .and_then(Value::as_str)
                .and_then(|r| r.strip_prefix("#/$defs/"));
            if let Some(name) = name.filter(|name| !known.iter().any(|k| k == name)).map(str::to_string) {
                map.shift_remove("$ref");
                map.insert("type".into(), json!(name));
            }
            map.values_mut().for_each(|value| name_unknown(value, known));
        }
        Value::Array(items) => items.iter_mut().for_each(|value| name_unknown(value, known)),
        _ => {}
    }
}

fn tokens(source: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let mut rest = source;
    while let Some(c) = rest.chars().next() {
        if c == '\n' {
            out.push(Token::Break);
            rest = &rest[1..];
        } else if c.is_whitespace() {
            rest = &rest[c.len_utf8()..];
        } else if rest.starts_with("//") {
            rest = &rest[rest.find('\n').unwrap_or(rest.len())..];
        } else if rest.starts_with("/*") {
            let end = rest.find("*/").map_or(rest.len(), |end| end + 2);
            if rest.starts_with("/**") && end > 4 {
                out.push(Token::Doc(comment(&rest[3..end - 2])));
            }
            rest = &rest[end..];
        } else if matches!(c, '"' | '\'' | '`') {
            let (text, length) = quoted(rest, c);
            out.push(Token::Text(text));
            rest = &rest[length..];
        } else if let Some(sign) = SIGNS.iter().find(|sign| rest.starts_with(**sign)) {
            out.push(Token::Sign(sign));
            rest = &rest[sign.len()..];
        } else {
            let is_word = |c: char| c.is_alphanumeric() || matches!(c, '_' | '$' | '.');
            let length = rest.find(|c| !is_word(c)).unwrap_or(rest.len()).max(c.len_utf8());
            out.push(Token::Word(rest[..length].to_string()));
            rest = &rest[length..];
        }
    }
    out
}

fn quoted(rest: &str, quote: char) -> (String, usize) {
    let mut out = String::new();
    let mut escaped = false;
    for (i, c) in rest.char_indices().skip(1) {
        if escaped {
            out.push(c);
            escaped = false;
        } else if c == '\\' {
            escaped = true;
        } else if c == quote {
            return (out, i + 1);
        } else {
            out.push(c);
        }
    }
    (out, rest.len())
}

pub fn comment(text: &str) -> String {
    let lines = text.lines().map(|line| {
        let line = line.trim();
        line.strip_prefix('*')
            .map_or(line, |line| line.strip_prefix(' ').unwrap_or(line))
    });
    lines.collect::<Vec<_>>().join("\n").trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(source: &str) -> Value {
        schemas(source)["$defs"].clone()
    }

    #[test]
    fn interfaces_with_comments() {
        let all = read(
            "import x from 'y';\nexport interface Config extends Base {\n\t/** The port.\n\t * @default 4321 */\n\tport?: number;\n\tname: string // no\n\tlinks: SiteLink[];\n\tlogo?: string | { light: string; dark?: string };\n\tmode: \"a\" | 'b';\n\tonDone?: (x: { y: number }) => void;\n\tmake(a: string): void\n\t/** @internal */\n\tsecret: string;\n\tother: Imported<string>\n}\nfunction f() { return 1 }\ninterface SiteLink { href: string }\ninterface Base { id: string }",
        );
        let own = &all["Config"]["allOf"][1];
        assert_eq!(
            own["properties"]["port"],
            json!({"type": "number", "description": "The port.", "default": 4321})
        );
        assert_eq!(own["required"], json!(["name", "links", "mode", "make", "other"]));
        assert_eq!(own["properties"]["links"]["items"]["$ref"], "#/$defs/SiteLink");
        assert_eq!(own["properties"]["logo"]["anyOf"][1]["required"], json!(["light"]));
        assert_eq!(own["properties"]["mode"]["enum"], json!(["a", "b"]));
        assert_eq!(own["properties"]["onDone"]["type"], "function");
        assert_eq!(own["properties"]["make"]["type"], "function");
        assert_eq!(own["properties"]["other"]["type"], "Imported");
        assert!(own["properties"].get("secret").is_none());
        assert_eq!(all["SiteLink"]["required"], json!(["href"]));
    }

    #[test]
    fn type_aliases_and_unions_over_lines() {
        let all = read(
            "type A =\n\t| \"x\"\n\t| { b: Record<string, number[]> }\n\ntype B = A & { [key: string]: boolean };\n/** Text. */\nexport type C<T> = (string | null)[]",
        );
        assert_eq!(all["A"]["anyOf"][0]["const"], "x");
        assert_eq!(
            all["A"]["anyOf"][1]["properties"]["b"]["additionalProperties"]["items"]["type"],
            "number"
        );
        assert_eq!(all["B"]["allOf"][1]["additionalProperties"]["type"], "boolean");
        assert_eq!(all["C"]["description"], "Text.");
        assert_eq!(all["C"]["items"]["anyOf"][1]["type"], "null");
    }

    #[test]
    fn a_type_can_come_from_a_list() {
        let all = read(
            "export const SIZES = [\"s\", \"m\"] as const;\nconst ONE = [\"a\"] as const;\ntype Size = (typeof SIZES)[number];\ntype One = (typeof ONE)[number];\ntype Other = (typeof ELSEWHERE)[number];\ntype Part = Pick<Base, \"id\"> & { more: string };",
        );
        assert_eq!(all["Size"]["enum"], json!(["s", "m"]));
        assert_eq!(all["One"], json!({"type": "string"}));
        assert_eq!(all["Other"], json!({}));
        assert_eq!(all["Part"]["allOf"][0], json!({"type": "object"}));
    }

    #[test]
    fn broken_input_ends() {
        for source in [
            "interface A {",
            "type B = ",
            "interface C { a: (",
            "type D = { [",
            "interface E { a: <<< }",
            "/** x",
        ] {
            schemas(source);
        }
        schemas(&"type A = ".repeat(300));
        schemas(&format!("type A = {}", "(".repeat(5000)));
    }
}
