use std::collections::BTreeMap;
use std::fmt::Write;
use std::fs::File;
use std::hash::{DefaultHasher, Hasher};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::SystemTime;

use serde::Serialize;

use crate::content::Content;
use crate::photo;
use crate::route;

pub const BREAKPOINTS: [u32; 4] = [480, 768, 1080, 1440];
/// For the small picture beside a post in a list.
pub const THUMBNAIL: u32 = 240;
pub const MAX_WIDTH: u32 = 1920;
pub const SIZES: &str = "(min-width: 46rem) 43rem, 100vw";

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Image {
    pub source: String,
    pub width: u32,
    pub height: u32,
    pub widths: Vec<u32>,
    /// Changes with the file, so browsers can keep the smaller versions forever.
    pub hash: String,
    /// The file belongs to the original of a translation, which publishes it.
    pub original: bool,
}

#[derive(Default)]
pub struct Tag<'t> {
    pub src: &'t str,
    pub alt: &'t str,
    pub title: &'t str,
    pub size: Option<(u32, u32)>,
    pub class: &'t str,
    pub width: Option<Width>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Width {
    Pixels(u32),
    Percent(u32),
}

impl Width {
    pub fn parse(text: &str) -> Option<Self> {
        if let Some(percent) = text.strip_suffix('%') {
            return percent
                .parse()
                .ok()
                .filter(|p| (1..=100).contains(p))
                .map(Width::Percent);
        }
        text.trim_end_matches("px")
            .parse()
            .ok()
            .filter(|p| *p > 0)
            .map(Width::Pixels)
    }
}

pub fn measure(path: &Path) -> Option<(u32, u32)> {
    if path
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("svg"))
    {
        return drawing_size(path);
    }
    let size = imagesize::size(path).ok()?;
    let turn = photo::turn_of(path).unwrap_or_default();
    Some(turn.size(u32::try_from(size.width).ok()?, u32::try_from(size.height).ok()?))
}

/// The size that an SVG file gives itself. Nothing when it has only a `viewBox`, because it then fills its place.
fn drawing_size(path: &Path) -> Option<(u32, u32)> {
    let mut start = Vec::new();
    File::open(path).ok()?.take(4096).read_to_end(&mut start).ok()?;
    let start = String::from_utf8_lossy(&start);
    let tag = &start[start.find("<svg")?..];
    let tag = &tag[..tag.find('>')?];
    Some((pixels(tag, "width")?, pixels(tag, "height")?))
}

fn pixels(tag: &str, name: &str) -> Option<u32> {
    let (_, value) = tag
        .split(char::is_whitespace)
        .filter_map(|part| part.split_once('='))
        .find(|(key, _)| *key == name)?;
    let value = value.trim_matches(['"', '\'']);
    let size: f64 = value.strip_suffix("px").unwrap_or(value).parse().ok()?;
    (1.0..100_000.0).contains(&size).then_some(size.round() as u32)
}

pub fn is_raster(source: &str) -> bool {
    let lower = source.to_ascii_lowercase();
    [".png", ".jpg", ".jpeg", ".webp"]
        .iter()
        .any(|ext| lower.ends_with(ext))
}

pub fn widths(width: u32) -> Vec<u32> {
    let largest = width.min(MAX_WIDTH);
    let mut out: Vec<u32> = BREAKPOINTS.iter().copied().filter(|w| *w < largest).collect();
    out.push(largest);
    out
}

type Known = BTreeMap<(PathBuf, u64, Option<SystemTime>), String>;

/// Hashes of files that were read before, by path, size and time. Many pages show the same picture.
static HASHES: Mutex<Known> = Mutex::new(BTreeMap::new());

pub fn content_hash(path: &Path) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    let key = (path.to_path_buf(), meta.len(), meta.modified().ok());
    if let Some(hash) = HASHES.lock().ok()?.get(&key) {
        return Some(hash.clone());
    }
    let mut hasher = DefaultHasher::new();
    hasher.write(&std::fs::read(path).ok()?);
    let hash = format!("{:012x}", hasher.finish() >> 16);
    HASHES.lock().ok()?.insert(key, hash.clone());
    Some(hash)
}

pub fn variant_path(source: &str, width: u32, hash: &str) -> String {
    let flat = source.replace('.', "-");
    format!("_pancakemd/img/{flat}-{width}.{hash}.webp")
}

pub fn img_html(tag: &Tag) -> String {
    let mut out = format!("<img src=\"{}\" alt=\"{}\"", escape(tag.src), escape(tag.alt));
    if !tag.title.is_empty() {
        let _ = write!(out, " title=\"{}\"", escape(tag.title));
    }
    if !tag.class.is_empty() {
        let _ = write!(out, " class=\"{}\"", tag.class);
    }
    match (tag.size, tag.width) {
        (Some((width, height)), Some(Width::Pixels(wanted))) => {
            let scaled = (f64::from(height) * f64::from(wanted) / f64::from(width.max(1))).round();
            let _ = write!(out, " width=\"{wanted}\" height=\"{scaled}\"");
        }
        (Some((width, height)), _) => {
            let _ = write!(out, " width=\"{width}\" height=\"{height}\"");
        }
        (None, Some(Width::Pixels(wanted))) => {
            let _ = write!(out, " width=\"{wanted}\"");
        }
        (None, _) => {}
    }
    if let Some(Width::Percent(percent)) = tag.width {
        let _ = write!(out, " style=\"width:{percent}%\"");
    }
    out.push_str(" loading=\"lazy\" decoding=\"async\">");
    out
}

impl Image {
    /// A picture of the content folder that gets smaller versions. Nothing for a drawing, or for a file that is not there.
    pub fn read(content: &Content, source: &str) -> Option<Self> {
        let file = content.asset(source);
        let (width, height) = is_raster(source).then(|| measure(&file)).flatten()?;
        Some(Image {
            hash: content_hash(&file).unwrap_or_default(),
            widths: widths(width),
            original: content.falls_back(source),
            source: source.to_string(),
            width,
            height,
        })
    }

    /// The addresses of all sizes, as `srcset` wants them.
    pub fn srcset(&self, base: &str) -> String {
        let address = |w: &u32| route::with_base(base, &variant_path(&self.source, *w, &self.hash));
        let sizes: Vec<String> = self.widths.iter().map(|w| format!("{} {w}w", address(w))).collect();
        sizes.join(", ")
    }
}

pub fn picture_html(tag: &Tag, image: &Image, base: &str) -> String {
    let sizes = match tag.width {
        Some(Width::Pixels(wanted)) => format!("{wanted}px"),
        _ => SIZES.to_string(),
    };
    format!(
        "<picture><source type=\"image/webp\" srcset=\"{}\" sizes=\"{sizes}\">{}</picture>",
        escape(&image.srcset(base)),
        img_html(tag)
    )
}

pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    crate::code::escape(&mut out, text);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drawings_have_the_size_they_name() {
        let path = std::env::temp_dir().join(format!("pancakemd-size-{}.svg", std::process::id()));
        let size_of = |tag: &str| {
            std::fs::write(&path, format!("<?xml version=\"1.0\"?>\n{tag}<path/></svg>")).unwrap();
            measure(&path)
        };
        assert_eq!(
            size_of("<svg width=\"320\" height='119.6px' viewBox=\"0 0 1 1\">"),
            Some((320, 120))
        );
        assert_eq!(size_of("<svg stroke-width=\"2\" height=\"9\">"), None);
        assert_eq!(size_of("<svg width=\"100%\" height=\"9\">"), None);
        std::fs::remove_file(&path).unwrap();
    }

    #[test]
    fn picks_widths_below_the_original() {
        assert_eq!(widths(300), [300]);
        assert_eq!(widths(1000), [480, 768, 1000]);
        assert_eq!(widths(4000), [480, 768, 1080, 1440, 1920]);
    }

    #[test]
    fn variant_paths_are_unique_per_extension() {
        assert_eq!(
            variant_path("docs/a.png", 480, "0f"),
            "_pancakemd/img/docs/a-png-480.0f.webp"
        );
        assert_ne!(
            variant_path("docs/a.png", 480, "0f"),
            variant_path("docs/a.jpg", 480, "0f")
        );
    }
}
