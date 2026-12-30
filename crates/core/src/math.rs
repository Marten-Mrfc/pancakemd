use std::collections::BTreeMap;

use math_core::{LatexToMathML, MathCoreConfig, MathDisplay, TaggingStrategy};

use crate::images::escape;

/// A formula with more source than this can be wider than a phone, so it gets a box that scrolls. The theme lets the
/// keyboard reach the box while its content does not fit.
const FITS_A_PHONE: usize = 24;

/// Turns LaTeX into MathML, which browsers show without a script.
#[derive(Debug)]
pub struct Math {
    converter: LatexToMathML,
}

impl Math {
    /// Takes the site's own commands, such as `R` for `\mathbb{R}`.
    pub fn new(macros: &BTreeMap<String, String>) -> Result<Self, String> {
        let config = MathCoreConfig {
            annotation: true,
            tags: TaggingStrategy::None,
            ..MathCoreConfig::default()
        };
        let named = macros
            .iter()
            .map(|(name, body)| (name.trim_start_matches('\\').to_string(), body.clone()));
        let converter = LatexToMathML::new(config, named.collect())
            .map_err(|(error, _, body)| format!("math.macros: {error} in {body}"))?;
        Ok(Math { converter })
    }

    /// The HTML for one formula. With a mistake in it, the source, and what is wrong.
    pub fn html(&self, latex: &str, is_block: bool) -> (String, Option<String>) {
        let latex = latex.trim();
        let display = if is_block {
            MathDisplay::Block
        } else {
            MathDisplay::Inline
        };
        match self.converter.convert_with_local_state(latex, display) {
            Ok(found) => (boxed(&found.mathml, is_block, latex.len() > FITS_A_PHONE), None),
            Err(error) => (format!("<code>{}</code>", escape(latex)), Some(error.to_string())),
        }
    }
}

fn boxed(mathml: &str, is_block: bool, is_long: bool) -> String {
    match (is_block, is_long) {
        (true, _) => format!("<span class=\"pc-math\">{mathml}</span>"),
        (false, true) => format!("<span class=\"pc-math-inline\">{mathml}</span>"),
        (false, false) => mathml.to_string(),
    }
}
