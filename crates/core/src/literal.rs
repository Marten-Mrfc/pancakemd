use serde_json::{Map, Number, Value};

use crate::jsx;

const MAX_DEPTH: usize = 32;

/// Reads a JavaScript literal: JSON plus single quotes, bare keys, trailing commas, plain templates and elements.
pub fn parse(src: &str) -> Option<Value> {
    let mut reader = Reader { src, pos: 0 };
    let value = reader.value(0)?;
    reader.space();
    (reader.pos == src.len()).then_some(value)
}

/// Types an unquoted attribute value. Text that would change when printed back stays a string.
pub fn scalar(text: &str) -> Value {
    match text {
        "true" => return Value::Bool(true),
        "false" => return Value::Bool(false),
        _ => {}
    }
    match text.parse::<Number>() {
        Ok(number) if number.to_string() == text => Value::Number(number),
        _ => Value::String(text.to_string()),
    }
}

struct Reader<'s> {
    src: &'s str,
    pos: usize,
}

impl Reader<'_> {
    fn space(&mut self) {
        let rest = &self.src[self.pos..];
        if rest.starts_with(|c: char| c.is_ascii_graphic()) {
            return;
        }
        self.pos += rest.len() - rest.trim_start().len();
    }

    fn eat(&mut self, c: char) -> bool {
        self.space();
        let found = self.src[self.pos..].starts_with(c);
        self.pos += if found { c.len_utf8() } else { 0 };
        found
    }

    fn value(&mut self, depth: usize) -> Option<Value> {
        if depth > MAX_DEPTH {
            return None;
        }
        self.space();
        let first = self.src[self.pos..].chars().next()?;
        match first {
            '[' => {
                self.pos += 1;
                return self.array(depth);
            }
            '{' => {
                self.pos += 1;
                return self.object(depth);
            }
            '(' => {
                self.pos += 1;
                let value = self.value(depth + 1)?;
                return self.eat(')').then_some(value);
            }
            '<' => {
                let end = jsx::jsx_end(self.src, self.pos, depth)?;
                let source = self.src[self.pos..end].to_string();
                self.pos = end;
                return Some(Value::Object(Map::from_iter([(
                    jsx::ELEMENT.to_string(),
                    source.into(),
                )])));
            }
            '"' | '\'' | '`' => return self.string(first).map(Value::String),
            _ => {}
        }
        match self.word() {
            "true" => Some(Value::Bool(true)),
            "false" => Some(Value::Bool(false)),
            "null" | "undefined" => Some(Value::Null),
            word => word.parse::<Number>().ok().map(Value::Number),
        }
    }

    fn array(&mut self, depth: usize) -> Option<Value> {
        let mut items = Vec::new();
        while !self.eat(']') {
            items.push(self.value(depth + 1)?);
            if !self.eat(',') {
                return self.eat(']').then_some(Value::Array(items));
            }
        }
        Some(Value::Array(items))
    }

    fn object(&mut self, depth: usize) -> Option<Value> {
        let mut entries = Map::new();
        while !self.eat('}') {
            let quote = self.src[self.pos..].chars().next()?;
            let key = if matches!(quote, '"' | '\'') {
                self.string(quote)?
            } else {
                self.word().to_string()
            };
            if key.is_empty() || !self.eat(':') {
                return None;
            }
            entries.insert(key, self.value(depth + 1)?);
            if !self.eat(',') {
                return self.eat('}').then_some(Value::Object(entries));
            }
        }
        Some(Value::Object(entries))
    }

    fn word(&mut self) -> &str {
        let rest = &self.src[self.pos..];
        let len = rest
            .find(|c: char| !(c.is_alphanumeric() || matches!(c, '_' | '$' | '-' | '+' | '.')))
            .unwrap_or(rest.len());
        self.pos += len;
        &rest[..len]
    }

    fn string(&mut self, quote: char) -> Option<String> {
        let mut out = String::new();
        let mut rest = &self.src[self.pos + 1..];
        loop {
            let is_special = |byte: u8| byte == b'\\' || byte == b'$' || u32::from(byte) == u32::from(quote);
            let length = rest.bytes().position(is_special)?;
            let (text, after) = rest.split_at(length);
            out.push_str(text);
            if let Some(after) = after.strip_prefix(quote) {
                self.pos = self.src.len() - after.len();
                return Some(out);
            }
            if let Some(after) = after.strip_prefix('$') {
                if quote == '`' && after.starts_with('{') {
                    return None;
                }
                out.push('$');
                rest = after;
                continue;
            }
            let mut chars = after[1..].chars();
            match chars.next()? {
                'n' => out.push('\n'),
                't' => out.push('\t'),
                'r' => out.push('\r'),
                'u' => {
                    let hex: String = chars.by_ref().take(4).collect();
                    out.push(char::from_u32(u32::from_str_radix(&hex, 16).ok()?)?);
                }
                other => out.push(other),
            }
            rest = chars.as_str();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_javascript_literals() {
        assert_eq!(parse("['a', \"b\",]"), Some(json!(["a", "b"])));
        assert_eq!(
            parse("{ name: 'it\\'s', 'x-y': [1, -2.5], ok: true, no: undefined }"),
            Some(json!({"name": "it's", "x-y": [1, -2.5], "ok": true, "no": null}))
        );
        assert_eq!(parse("`plain`"), Some(json!("plain")));
        assert_eq!(parse("`a ${b}`"), None);
        assert_eq!(parse("`$a \\u00e9\\\\é`"), Some(json!("$a é\\é")));
        assert_eq!(parse("'${a}'"), Some(json!("${a}")));
        assert_eq!(parse("'a"), None);
        assert_eq!(parse("items.map(x => x)"), None);
        assert_eq!(parse(&"[".repeat(500)), None);
    }

    #[test]
    fn keeps_text_that_only_looks_like_a_number() {
        assert_eq!(scalar("50"), json!(50));
        assert_eq!(scalar("0.5"), json!(0.5));
        assert_eq!(scalar("false"), json!(false));
        assert_eq!(scalar("1.20"), json!("1.20"));
        assert_eq!(scalar("007"), json!("007"));
        assert_eq!(scalar("2026-12-21"), json!("2026-12-21"));
    }
}
