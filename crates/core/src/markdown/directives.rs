//! Directives, and the files and option lists that they bring in.

use pulldown_cmark::{BlockQuoteKind, CowStr, Event};
use serde_json::{Map, Value};

use super::frames::unwrap_paragraph;
use super::{Component, Context, Converter, Fragment, Kind, LABEL_GUARD, MAX_DEPTH, Role, SLOT, convert_blocks};
use crate::code::files;
use crate::diagnostic::Diagnostic;
use crate::directive::Directive;
use crate::images::escape;
use crate::lines::Lines;
use crate::reference::{self, options::Options as TypeOptions};
use crate::{changelog, foreign, frontmatter, route};

const RAW_LABELS: [&str; 8] = ["kbd", "cmd", "var", "icon", "color", "since", "math", "endpoint"];

impl<'a> Converter<'a, '_> {
    pub(super) fn inline_directive(&mut self, directive: Directive) {
        if directive.name == "var" {
            let value = self.variable(directive.label.as_deref().unwrap_or_default());
            self.note(&value);
            self.push(Event::Text(CowStr::from(value)));
            return;
        }
        let before = self.found.words;
        let component = self.directive_component(directive);
        self.found.words = before;
        let label = component.props.get("label").and_then(Value::as_str).unwrap_or_default();
        let label = label.to_string();
        let words: Vec<&str> = label
            .split(|c: char| !c.is_alphanumeric())
            .filter(|w| !w.is_empty())
            .collect();
        self.note_as(&label, &label, &words.join(" "));
        self.push_slot(component);
    }

    pub(super) fn directive_component(&mut self, directive: Directive) -> Component {
        let mut props = directive.attrs;
        self.resolve_props(&mut props);
        let mut formatted = None;
        if let Some(label) = directive.label {
            let plain = if RAW_LABELS.contains(&directive.name.as_str()) {
                unescape_label(&label)
            } else {
                let (plain, fragment) = self.label(&label);
                formatted = fragment;
                plain
            };
            props.insert("label".into(), Value::String(plain));
        }
        if directive.name == "term" {
            self.resolve_term(&mut props);
        }
        Component {
            name: directive.name,
            kind: Kind::Directive,
            props,
            label: formatted,
            written: directive.written,
            line: self.line(),
            ..Component::default()
        }
    }

    fn label(&mut self, label: &str) -> (String, Option<Fragment>) {
        if !label.contains(|c: char| {
            c.is_ascii_punctuation() && !matches!(c, ',' | '.' | '\'' | '-' | '?' | '|' | '%' | '/')
        }) {
            return (label.to_string(), None);
        }
        let text = format!("{LABEL_GUARD}{label}");
        let lines = Lines::plain(&text, self.line());
        if self.nesting() >= MAX_DEPTH {
            return (label.to_string(), None);
        }
        let mut found = std::mem::take(&mut self.found);
        found.without_terms += 1;
        let mut converter = Converter::new(self.ctx, &text, lines, found, self.nesting() + 1, self.chain);
        converter.guard = LABEL_GUARD.len();
        let (fragment, plain, found) = converter.run();
        self.found = found;
        self.found.without_terms -= 1;
        let fragment = unwrap_paragraph(fragment);
        let plain = plain.trim().to_string();
        let is_plain = fragment.slots.is_empty() && fragment.html == escape(&plain);
        (plain, (!is_plain).then_some(fragment))
    }

    pub(super) fn nesting(&self) -> usize {
        self.level + self.stack.len()
    }

    /// Converts Markdown inside this page, sharing headings, links and everything else that was found.
    pub(super) fn nested(&mut self, text: &str, first_line: u32, ctx: &Context, chain: &[String]) -> Fragment {
        if self.nesting() >= MAX_DEPTH {
            self.too_deep();
            return Fragment {
                html: escape(text),
                slots: Vec::new(),
            };
        }
        let ctx = Context { first_line, ..*ctx };
        let is_plain = usize::from(!self.can_mark_terms());
        let mut found = std::mem::take(&mut self.found);
        found.without_terms += is_plain;
        let (fragment, plain, found) = convert_blocks(text, &ctx, found, self.nesting() + 1, chain);
        self.found = found;
        self.found.without_terms -= is_plain;
        self.plain.push_str(&plain);
        fragment
    }

    pub(super) fn too_deep(&mut self) {
        self.report(Diagnostic::warning(
            "component/too-deep",
            format!("blocks are nested more than {MAX_DEPTH} levels deep"),
        ));
    }

    pub(super) fn include(&mut self, directive: Directive, is_block: bool) {
        if is_block {
            let mut frame = self.frame("include".into(), Kind::Directive, Role::Component);
            frame.props = directive.attrs;
            self.stack.push(frame);
            self.report(
                Diagnostic::warning("include/block", "an include cannot have content")
                    .hint("Write it with two colons: ::include{file=\"./_shared/example.md\"}"),
            );
            return;
        }
        let mut attrs = directive.attrs;
        let written = match attrs.remove("file") {
            Some(Value::String(file)) => file,
            _ => directive.label.unwrap_or_default(),
        };
        let mut path = match written.strip_prefix('/') {
            Some(rooted) => files::resolve("", rooted),
            None => files::resolve(route::parent_dir(self.ctx.source), &written),
        };
        if let Some(near) = foreign::shared_file(self.ctx.content, self.ctx.source, &path, &written) {
            path = near;
        }
        self.found.includes.insert(path.clone());
        let chain: Vec<String> = self
            .chain
            .iter()
            .cloned()
            .chain([self.ctx.source.to_string()])
            .collect();
        if chain.contains(&path) {
            let message = format!("{written} includes itself: {} → {path}", chain.join(" → "));
            self.report(Diagnostic::error("include/loop", message));
            return;
        }
        let Some(text) = self.ctx.content.part(&path) else {
            let missing = if path.starts_with("../") {
                written.clone()
            } else {
                format!("content/{path}")
            };
            let message = format!("there is no file {missing} to include");
            self.report(Diagnostic::error("include/missing", message));
            return;
        };
        let split = frontmatter::split(&text);
        let section = attrs.remove("section");
        let wanted = section.as_ref().and_then(Value::as_str);
        let body = match wanted.map(|name| foreign::section(split.body, name)) {
            Some(None) => {
                let message = format!("{written} has no heading \"{}\" to include", wanted.unwrap_or_default());
                self.report(Diagnostic::warning("include/missing-section", message));
                return;
            }
            Some(Some(part)) => part,
            None => 0..split.body.len(),
        };
        let mut vars = self.ctx.vars.clone();
        for (key, value) in attrs {
            let text = value.as_str().map_or_else(|| value.to_string(), str::to_string);
            vars.insert(key, text);
        }
        let ctx = Context {
            source: &path,
            vars: &vars,
            mdx: path.ends_with(".mdx"),
            ..*self.ctx
        };
        let above = split.body[..body.start].matches('\n').count();
        let first_line = split.first_line + u32::try_from(above).unwrap_or(0);
        let part = &split.body[body];
        let releases = changelog::is_changelog(&path) && split.data.get("changelog") != Some(&Value::Bool(false));
        let releases = releases.then(|| changelog::convert(part, false)).flatten();
        let body = releases.as_deref().unwrap_or(part).replace(SLOT, "");
        let fragment = self.nested(&body, first_line, &ctx, &chain);
        self.push_fragment(fragment);
    }

    pub(super) fn options(&mut self, options: &TypeOptions) {
        self.found.includes.insert(options.path.clone());
        let mut problems = Vec::new();
        let list = options.markdown(self.ctx.content, self.ctx.words, &mut problems);
        for problem in problems {
            self.report(problem);
        }
        let line = self.line();
        let fragment = self.nested(&list, line, self.ctx, self.chain);
        self.push_fragment(fragment);
    }

    pub(super) fn name_fields(&mut self, html: &mut String, props: &Map<String, Value>) {
        if matches!(props.get("anchors"), Some(Value::Bool(false))) {
            return;
        }
        let heading = self.found.headings.last().map(|heading| heading.slug.clone());
        let prefix = props.get("prefix").and_then(Value::as_str).map(str::to_string);
        let prefix = prefix.or(heading).unwrap_or_default();
        let ids = reference::ids::give(html, &prefix, &mut self.found.slugger);
        self.found.anchors.extend(ids);
    }
}

pub(super) fn alert_directive(kind: BlockQuoteKind) -> &'static str {
    match kind {
        BlockQuoteKind::Note => "note",
        BlockQuoteKind::Tip => "tip",
        BlockQuoteKind::Important => "important",
        BlockQuoteKind::Warning => "warning",
        BlockQuoteKind::Caution => "caution",
    }
}

fn unescape_label(label: &str) -> String {
    label.replace("\\[", "[").replace("\\]", "]").replace("\\|", "|")
}
