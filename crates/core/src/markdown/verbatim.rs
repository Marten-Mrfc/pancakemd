//! Code and formulas, which keep their text as it is written.

use pulldown_cmark::{CowStr, Event, TagEnd};

use super::{CodeState, Converter};
use crate::diagnostic::Diagnostic;

impl<'a> Converter<'a, '_> {
    pub(super) fn handle_code(&mut self, event: Event<'a>) {
        match event {
            Event::Text(t) => {
                if let Some(code) = &mut self.code {
                    code.text.push_str(&t);
                }
            }
            Event::End(TagEnd::CodeBlock) => {
                self.dropped.pop();
                let Some(code) = self.code.take() else { return };
                self.finish_code(code);
            }
            _ => {}
        }
    }

    pub(super) fn math(&mut self, latex: &str, is_block: bool) {
        let Some(math) = self.ctx.math else { return };
        self.note(latex);
        let (html, mistake) = math.html(latex, is_block);
        self.push(Event::InlineHtml(html.into()));
        if let Some(mistake) = mistake {
            self.report(Diagnostic::warning(
                "math/broken",
                format!("cannot read this formula: {mistake}"),
            ));
        }
    }

    fn finish_code(&mut self, mut code: CodeState) {
        if code.info == "math" && self.ctx.math.is_some() {
            self.math(&code.text, true);
            return;
        }
        if code.info.split_whitespace().skip(1).any(|word| word == "vars") {
            code.text = self.substitute(&code.text);
        }
        self.found.code_lines += code.text.lines().count();
        let mut scope = crate::code::Scope {
            highlight: self.ctx.highlight,
            is_sample: self.ctx.only_formatting,
            content: self.ctx.content,
            source: self.ctx.source,
            links: self.ctx.code_links,
            route: self.ctx.route,
            problems: Vec::new(),
            files: Vec::new(),
        };
        let mut component = crate::code::component(&code.info, code.text, &mut scope);
        component.line = self.line();
        self.found.includes.extend(scope.files);
        for problem in scope.problems {
            self.report(problem);
        }
        self.push_slot(component);
    }

    /// Text is read from the source instead of the event, because the parser splits it at every bracket.
    pub(super) fn inline_code(&mut self, code: CowStr<'a>, end: usize) {
        self.note(&code);
        let option = self.text.get(end..).and_then(crate::code::inline_lang);
        if let Some((_, length)) = option {
            self.skip_to = end + length;
        }
        let lang = option.map(|(lang, _)| lang).filter(|_| self.ctx.highlight);
        let can_link = self.link_depth == 0 && self.heading.is_none();
        let href = can_link
            .then(|| self.ctx.code_links.find(&code, self.ctx.route))
            .flatten();
        if lang.is_none() && href.is_none() {
            self.push(Event::Code(code));
            return;
        }
        self.push(Event::InlineHtml(crate::code::inline(&code, lang, href).into()));
    }
}

/// The options of a code fence as written. The parser would drop the backslashes of a pattern such as /a\(b/.
pub(super) fn fence_info(block: &str) -> &str {
    let first = block.lines().next().unwrap_or_default();
    first.trim_start().trim_start_matches(['`', '~']).trim()
}
