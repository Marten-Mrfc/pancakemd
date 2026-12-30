//! Colours the blocks of a `.jsonl` file with `lang` and `code`, for comparing with another tokenizer.

use std::io::Write;
use std::time::Instant;

use serde_json::{Value, json};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let input = args.next().ok_or("usage: read-code <blocks.jsonl> [output.jsonl]")?;
    let text = std::fs::read_to_string(input)?;
    let blocks: Vec<Value> = text.lines().map(serde_json::from_str).collect::<Result<_, _>>()?;
    let mut out = args
        .next()
        .map(std::fs::File::create)
        .transpose()?
        .map(std::io::BufWriter::new);
    let rounds = if out.is_some() { 1 } else { 5 };
    for _ in 0..rounds {
        let started = Instant::now();
        let mut times = Vec::with_capacity(blocks.len());
        let mut pieces = 0;
        for (i, block) in blocks.iter().enumerate() {
            let (lang, code) = (
                block["lang"].as_str().unwrap_or(""),
                block["code"].as_str().unwrap_or(""),
            );
            let Some(language) = pancakemd_highlight::language(lang) else {
                if let Some(out) = &mut out {
                    writeln!(out, "{}", json!([i, null]))?;
                }
                continue;
            };
            let begin = Instant::now();
            let lines = pancakemd_highlight::read(code, language);
            pieces += lines.iter().map(Vec::len).sum::<usize>();
            times.push((begin.elapsed().as_micros(), i, lang));
            let Some(out) = &mut out else { continue };
            let lines: Vec<Value> = code
                .split('\n')
                .zip(lines)
                .map(|(line, pieces)| {
                    let mut start = 0;
                    let shown = pieces.into_iter().map(|piece| {
                        let end = piece.end as usize;
                        let text = &line[start..end];
                        start = end;
                        json!([text, piece.role, piece.font])
                    });
                    Value::Array(shown.collect())
                })
                .collect();
            writeln!(out, "{}", json!([i, lines]))?;
        }
        let took = started.elapsed().as_secs_f64() * 1000.0;
        times.sort_unstable();
        eprintln!("{took:.1} ms, {pieces} pieces");
        for (time, i, lang) in times.iter().rev().take(if out.is_some() { 10 } else { 0 }) {
            eprintln!("  {time} us: block {i}, {lang}");
        }
    }
    Ok(())
}
