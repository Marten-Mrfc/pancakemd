//! Writes `grammars.bin` from a JSON file with all grammars and the theme. `bun scripts/grammars.ts` makes that file.

use std::io::Write;

use flate2::Compression;
use flate2::write::ZlibEncoder;
use pancakemd_highlight::compile::grammar::{Source, all};
use pancakemd_highlight::{role_of, style};
use serde_json::{Value, json};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let (Some(input), Some(theme), Some(output)) = (args.next(), args.next(), args.next()) else {
        return Err("usage: compile-grammars <grammars.json> <theme.json> <grammars.bin>".into());
    };
    let grammars: Vec<Value> = serde_json::from_slice(&std::fs::read(input)?)?;
    let theme: Value = serde_json::from_slice(&std::fs::read(theme)?)?;
    let texts = |value: &Value| -> Vec<String> {
        let list = value.as_array().into_iter().flatten();
        list.filter_map(Value::as_str).map(str::to_string).collect()
    };
    let sources: Vec<Source> = grammars
        .into_iter()
        .map(|mut grammar| Source {
            names: texts(&grammar["names"]),
            scope: grammar["scope"].as_str().unwrap_or_default().to_string(),
            inject_to: texts(&grammar["injectTo"]),
            json: grammar["grammar"].take(),
        })
        .collect();
    let compiled = all(&sources, &style::rules(&theme, role_of));
    for problem in &compiled.problems {
        eprintln!("{problem}");
    }
    let mut body = Vec::new();
    let mut whole = 0;
    let mut pack = |words: &[u32]| -> std::io::Result<(usize, usize, usize)> {
        let bytes: Vec<u8> = words.iter().flat_map(|word| word.to_le_bytes()).collect();
        let mut encoder = ZlibEncoder::new(Vec::new(), Compression::best());
        encoder.write_all(&bytes)?;
        let packed = encoder.finish()?;
        let place = (body.len(), packed.len(), bytes.len());
        body.extend(packed);
        whole += bytes.len();
        Ok(place)
    };
    let letters = pack(&compiled.letters)?;
    let mut entries = Vec::with_capacity(sources.len());
    for (source, words) in sources.iter().zip(&compiled.grammars) {
        let (start, packed, size) = pack(words)?;
        entries.push(json!([start, packed, size, source.names.join(" ")]));
    }
    let index = json!({
        "version": pancakemd_highlight::VERSION,
        "grammars": entries,
        "letters": [letters.0, letters.1, letters.2],
        "theme": theme,
        "questions": compiled.questions,
    });
    let index = serde_json::to_vec(&index)?;
    let mut file = u32::try_from(index.len())?.to_le_bytes().to_vec();
    file.extend(index);
    file.extend(body);
    println!(
        "{} grammars, {} questions, {} kB from {} kB",
        sources.len(),
        compiled.questions.len(),
        file.len() / 1024,
        whole / 1024
    );
    std::fs::write(output, file)?;
    Ok(())
}
