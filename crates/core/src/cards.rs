//! Draws the picture that people see with a shared link, from the SVG of the `SocialCard` component.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::OnceLock;

use png::{BitDepth, ColorType, DeflateCompression, Encoder, Filter};
use resvg::tiny_skia::{Pixmap, Transform};
use resvg::usvg::{FontdbResolver, Group, Node, Options, Resolvers, Tree, fontdb, roxmltree};
use rustc_hash::FxHashMap;

const FONT: &str = "PancakeMD Sans";
const ELEMENTS: [&str; 5] = ["svg", "g", "rect", "text", "tspan"];
const COMPRESSION: u8 = 6;
/// The most that a PNG can refer to by number.
const COLOURS: usize = 256;

type Colour = [u8; 3];

/// Returns a PNG, or nothing for a drawing with more in it than boxes and text in our own font. `fonts` counts only the
/// first time.
pub fn draw(svg: &str, fonts: &[PathBuf]) -> Option<Vec<u8>> {
    let document = roxmltree::Document::parse(svg).ok().filter(is_simple)?;
    let tree = tree(&document, own_fonts(fonts)?)?;
    if !has_all_glyphs(&document, &tree) {
        return None;
    }
    encode(&picture(&tree)?)
}

/// A PNG of any drawing, also with the fonts of this computer. Letters that none of them has are left out.
pub fn draw_any(svg: &str, fonts: &[PathBuf]) -> Option<Vec<u8>> {
    let document = roxmltree::Document::parse(svg).ok()?;
    let picture = picture(&tree(&document, all_fonts(fonts))?)?;
    encode(&picture).or_else(|| png(picture.width(), picture.height(), &picture.take_demultiplied()))
}

pub(crate) fn tree(document: &roxmltree::Document, font: &FontdbResolver) -> Option<Tree> {
    let options = Options {
        font_family: FONT.into(),
        ..Options::default()
    };
    let resolvers = Resolvers {
        font,
        ..Resolvers::default()
    };
    Tree::from_xmltree(document, &options, &resolvers).ok()
}

fn picture(tree: &Tree) -> Option<Pixmap> {
    let size = tree.size().to_int_size();
    let mut picture = Pixmap::new(size.width(), size.height())?;
    resvg::render(tree, Transform::default(), &mut picture.as_mut());
    Some(picture)
}

/// A PNG of pixels with transparency.
pub(crate) fn png(width: u32, height: u32, pixels: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut encoder = Encoder::new(&mut out, width, height);
    encoder.set_depth(BitDepth::Eight);
    encoder.set_color(ColorType::Rgba);
    let mut writer = encoder.write_header().ok()?;
    writer.write_image_data(pixels).ok()?;
    writer.finish().ok()?;
    Some(out)
}

/// Finding the fonts of a computer takes a while, so only a drawing that needs them does it.
pub(crate) fn all_fonts(files: &[PathBuf]) -> &'static FontdbResolver {
    static FONTS: OnceLock<FontdbResolver> = OnceLock::new();
    FONTS.get_or_init(|| {
        let mut fonts = fontdb::Database::new();
        for file in files {
            // Without our own, the drawing takes one of the others.
            let _ = fonts.load_font_file(file);
        }
        fonts.load_system_fonts();
        FontdbResolver::new(move || fonts)
    })
}

fn own_fonts(files: &[PathBuf]) -> Option<&'static FontdbResolver> {
    static FONTS: OnceLock<Option<FontdbResolver>> = OnceLock::new();
    let load = || {
        let mut fonts = fontdb::Database::new();
        for file in files {
            fonts.load_font_data(std::fs::read(file).ok()?);
        }
        Some(FontdbResolver::new(move || fonts))
    };
    FONTS.get_or_init(load).as_ref()
}

fn is_simple(document: &roxmltree::Document) -> bool {
    document.descendants().filter(roxmltree::Node::is_element).all(|node| {
        ELEMENTS.contains(&node.tag_name().name())
            && node.attributes().all(|attribute| match attribute.name() {
                "font-family" => attribute.value() == FONT,
                "style" | "class" => false,
                _ => true,
            })
    })
}

/// Other scripts and emoji need a font from the system. Text that our font lacks is not in the tree at all.
fn has_all_glyphs(document: &roxmltree::Document, tree: &Tree) -> bool {
    let mut drawn = HashSet::new();
    drawn_characters(tree.root(), &mut drawn);
    let texts = document.descendants().filter(roxmltree::Node::is_text);
    let mut written = texts.filter_map(|node| node.text()).flat_map(str::chars);
    written.all(|c| c.is_whitespace() || drawn.contains(&c))
}

fn drawn_characters(group: &Group, drawn: &mut HashSet<char>) {
    for node in group.children() {
        match node {
            Node::Group(inner) => drawn_characters(inner, drawn),
            Node::Text(text) => {
                let glyphs = text.layouted().iter().flat_map(|span| &span.positioned_glyphs);
                drawn.extend(
                    glyphs
                        .filter(|glyph| glyph.id.0 != 0)
                        .flat_map(|glyph| glyph.text.chars()),
                );
            }
            _ => {}
        }
    }
}

/// Text on a plain background has few colours, so most pictures are stored as numbers in a list of those.
fn encode(picture: &Pixmap) -> Option<Vec<u8>> {
    if picture
        .data()
        .as_chunks::<4>()
        .0
        .iter()
        .any(|pixel| pixel[3] != u8::MAX)
    {
        return None;
    }
    let mut out = Vec::new();
    let mut encoder = Encoder::new(&mut out, picture.width(), picture.height());
    encoder.set_depth(BitDepth::Eight);
    encoder.set_deflate_compression(DeflateCompression::Level(COMPRESSION));
    encoder.set_filter(Filter::NoFilter);
    let data = match indexed(picture) {
        Some((colours, data)) => {
            encoder.set_color(ColorType::Indexed);
            encoder.set_palette(colours.concat());
            data
        }
        None => {
            encoder.set_color(ColorType::Rgb);
            pixels(picture).flatten().collect()
        }
    };
    let mut writer = encoder.write_header().ok()?;
    writer.write_image_data(&data).ok()?;
    writer.finish().ok()?;
    Some(out)
}

fn pixels(picture: &Pixmap) -> impl Iterator<Item = Colour> {
    picture
        .data()
        .as_chunks::<4>()
        .0
        .iter()
        .map(|pixel| [pixel[0], pixel[1], pixel[2]])
}

fn indexed(picture: &Pixmap) -> Option<(Vec<Colour>, Vec<u8>)> {
    let mut colours: Vec<Colour> = Vec::new();
    let mut known: FxHashMap<Colour, u8> = FxHashMap::default();
    let mut data = Vec::with_capacity(picture.data().len() / 4);
    let mut last: Option<(Colour, u8)> = None;
    for colour in pixels(picture) {
        if let Some((same, index)) = last
            && same == colour
        {
            data.push(index);
            continue;
        }
        let index = match known.get(&colour) {
            Some(index) => *index,
            None if colours.len() == COLOURS => return None,
            None => {
                let index = u8::try_from(colours.len()).ok()?;
                colours.push(colour);
                known.insert(colour, index);
                index
            }
        };
        last = Some((colour, index));
        data.push(index);
    }
    Some((colours, data))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fonts() -> Vec<PathBuf> {
        let folder = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../packages/pancakemd/fonts");
        ["Regular", "Bold"]
            .map(|weight| folder.join(format!("PancakemdSans-{weight}.otf")))
            .to_vec()
    }

    fn card(inside: &str) -> String {
        format!(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="120" height="63" viewBox="0 0 120 63" font-family="PancakeMD Sans"><rect width="120" height="63" fill="#ffffff"/>{inside}</svg>"##
        )
    }

    fn colours(png: &[u8]) -> Vec<Colour> {
        let mut decoder = png::Decoder::new(std::io::Cursor::new(png));
        decoder.set_transformations(png::Transformations::EXPAND);
        let mut reader = decoder.read_info().unwrap();
        let mut data = vec![0; reader.output_buffer_size().unwrap()];
        let info = reader.next_frame(&mut data).unwrap();
        assert_eq!((info.width, info.height), (120, 63));
        data.as_chunks::<3>()
            .0
            .iter()
            .map(|pixel| [pixel[0], pixel[1], pixel[2]])
            .collect()
    }

    #[test]
    fn boxes_and_text_become_a_picture() {
        let plain = draw(&card(r##"<rect width="60" height="63" fill="#b03a20"/>"##), &fonts());
        let plain = colours(&plain.unwrap());
        assert_eq!((plain[0], plain[119]), ([0xb0, 0x3a, 0x20], [0xff; 3]));
        let text = draw(
            &card(r##"<text x="5" y="40" font-size="30" fill="#000000">Übung</text>"##),
            &fonts(),
        );
        assert!(colours(&text.unwrap()).contains(&[0; 3]));
    }

    #[test]
    fn a_picture_with_many_colours_keeps_them() {
        let boxes: String = (0..300)
            .map(|i| {
                let (x, y) = (i % 120, i / 120);
                format!(r##"<rect x="{x}" y="{y}" width="1" height="1" fill="#{i:06x}"/>"##)
            })
            .collect();
        let found = colours(&draw(&card(&boxes), &fonts()).unwrap());
        assert_eq!((found[1], found[299 % 120 + 120 * 2]), ([0, 0, 1], [0, 1, 43]));
    }

    #[test]
    fn any_drawing_becomes_a_picture() {
        let circle = r##"<circle cx="60" cy="30" r="20" fill="#b03a20"/><text x="5" y="40">漢字 a</text>"##;
        let found = colours(&draw_any(&card(circle), &fonts()).unwrap());
        assert_eq!(found[30 * 120 + 60], [0xb0, 0x3a, 0x20]);
        let see_through = r#"<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>"#;
        assert!(draw_any(see_through, &fonts()).is_some());
        assert_eq!(draw_any("<svg", &fonts()), None);
    }

    #[test]
    fn what_needs_more_than_our_own_font_is_left_to_others() {
        for inside in [
            "<text x=\"5\" y=\"40\">漢字</text>",
            "<text x=\"5\" y=\"40\">Lamp 漢字</text>",
            "<text x=\"5\" y=\"40\">Lamp 💡</text>",
            "<text font-family=\"Georgia\">a</text>",
            "<text style=\"font-family: Georgia\">a</text>",
            "<image href=\"a.png\" width=\"10\" height=\"10\"/>",
            "<style>rect { fill: red }</style>",
        ] {
            assert_eq!(draw(&card(inside), &fonts()), None, "{inside}");
        }
        let see_through = r#"<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>"#;
        assert_eq!(draw(see_through, &fonts()), None);
        assert_eq!(draw("<svg", &fonts()), None);
    }
}
