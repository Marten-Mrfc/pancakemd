//! Draws the icon of a site as a PNG, for the systems that take no SVG.

use std::path::PathBuf;

use resvg::tiny_skia::{Color, Pixmap, Transform};
use resvg::usvg::{FontdbResolver, roxmltree};

use crate::cards::{all_fonts, png, tree};
use crate::convert::small_picture;

/// These need a font, another file or a full CSS engine, or are not drawn at all.
const LEFT_OUT: [&str; 5] = ["text", "image", "style", "foreignObject", "switch"];

/// A square picture with the drawing in the middle, or nothing for a drawing with parts that this cannot draw for sure.
/// Without a background it is transparent. With `fonts`, those and the ones of this computer, it draws what it can.
#[must_use]
pub fn draw(svg: &str, size: u32, padding: u32, is_white: bool, fonts: Option<&[PathBuf]>) -> Option<Vec<u8>> {
    let document = roxmltree::Document::parse(svg).ok()?;
    let is_whole = document
        .descendants()
        .all(|node| !LEFT_OUT.contains(&node.tag_name().name()));
    let none = FontdbResolver::default();
    let tree = match fonts {
        Some(fonts) if !is_whole => tree(&document, all_fonts(fonts))?,
        None if !is_whole => return None,
        _ => tree(&document, &none)?,
    };
    let inner = size.checked_sub(padding * 2)? as f32;
    let scale = (inner / tree.size().width()).min(inner / tree.size().height());
    let aside = |length: f32| (size as f32 - length * scale) / 2.0;
    let place =
        Transform::from_scale(scale, scale).post_translate(aside(tree.size().width()), aside(tree.size().height()));
    let mut picture = Pixmap::new(size, size)?;
    if is_white {
        picture.fill(Color::WHITE);
    }
    resvg::render(&tree, place, &mut picture.as_mut());
    png(size, size, &picture.take_demultiplied())
}

/// The same for a PNG, JPEG or WebP file. Nothing for one that this cannot read.
#[must_use]
pub fn from_picture(file: &std::path::Path, size: u32, padding: u32, is_white: bool) -> Option<Vec<u8>> {
    let inner = size.checked_sub(padding * 2)?;
    let (width, height, pixels) = small_picture(file, inner)?;
    let empty = if is_white { [u8::MAX; 4] } else { [0; 4] };
    let mut square = vec![empty; size as usize * size as usize];
    let (left, top) = ((size - width) / 2, (size - height) / 2);
    for (row, y) in pixels.as_chunks::<4>().0.chunks_exact(width as usize).zip(top..) {
        let start = (y * size + left) as usize;
        for (place, pixel) in square[start..].iter_mut().zip(row) {
            *place = if is_white { on_white(*pixel) } else { *pixel };
        }
    }
    png(size, size, square.as_flattened())
}

fn on_white([red, green, blue, alpha]: [u8; 4]) -> [u8; 4] {
    let mix = |colour: u8| {
        let (colour, alpha) = (u16::from(colour), u16::from(alpha));
        ((colour * alpha + 255 * (255 - alpha) + 127) / 255) as u8
    };
    [mix(red), mix(green), mix(blue), u8::MAX]
}

#[cfg(test)]
mod tests {
    use super::draw;

    const WIDE: &str =
        r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><path fill="red" d="M0 0h20v10H0z"/></svg>"#;

    fn pixels(picture: &[u8]) -> Vec<u8> {
        let mut reader = png::Decoder::new(std::io::Cursor::new(picture)).read_info().unwrap();
        let mut out = vec![0; reader.output_buffer_size().unwrap()];
        reader.next_frame(&mut out).unwrap();
        out
    }

    fn at(pixels: &[u8], size: usize, x: usize, y: usize) -> [u8; 4] {
        let start = (y * size + x) * 4;
        pixels[start..start + 4].try_into().unwrap()
    }

    #[test]
    fn a_drawing_keeps_its_shape_and_stands_in_the_middle() {
        let picture = pixels(&draw(WIDE, 40, 0, false, None).unwrap());
        assert_eq!(at(&picture, 40, 20, 20), [255, 0, 0, 255]);
        assert_eq!(at(&picture, 40, 20, 5), [0, 0, 0, 0]);
        assert_eq!(at(&picture, 40, 20, 35), [0, 0, 0, 0]);
    }

    #[test]
    fn padding_is_white_when_asked() {
        let picture = pixels(&draw(WIDE, 40, 10, true, None).unwrap());
        assert_eq!(at(&picture, 40, 5, 20), [255, 255, 255, 255]);
        assert_eq!(at(&picture, 40, 20, 20), [255, 0, 0, 255]);
    }

    #[test]
    fn drawings_with_text_or_styles_are_left_to_another_program() {
        let with = |part: &str| WIDE.replace("</svg>", &format!("{part}</svg>"));
        assert!(draw(&with("<text>A</text>"), 32, 0, false, None).is_none());
        assert!(draw(&with("<style>path{fill:blue}</style>"), 32, 0, false, None).is_none());
        assert!(draw("not a drawing", 32, 0, false, None).is_none());
    }
    #[test]
    fn what_it_cannot_draw_for_sure_is_drawn_as_well_as_it_can_when_asked() {
        let styled = WIDE.replace("<path fill=\"red\"", "<style>path{fill:blue}</style><path");
        let picture = pixels(&draw(&styled, 40, 0, false, Some(&[])).unwrap());
        assert_eq!(at(&picture, 40, 20, 20), [0, 0, 255, 255]);
    }

    #[test]
    fn a_picture_keeps_its_shape_and_stands_in_the_middle() {
        let file = std::env::temp_dir().join(format!("pancakemd-icon-{}.png", std::process::id()));
        let half_red = [255, 0, 0, 128].repeat(200 * 50);
        std::fs::write(&file, crate::cards::png(200, 50, &half_red).unwrap()).unwrap();
        let clear = pixels(&super::from_picture(&file, 40, 0, false).unwrap());
        assert_eq!(at(&clear, 40, 20, 20), [255, 0, 0, 128]);
        assert_eq!(at(&clear, 40, 20, 10), [0, 0, 0, 0]);
        let white = pixels(&super::from_picture(&file, 40, 10, true).unwrap());
        assert_eq!(at(&white, 40, 20, 20), [255, 127, 127, 255]);
        assert_eq!(at(&white, 40, 5, 20), [255, 255, 255, 255]);
        std::fs::remove_file(&file).unwrap();
        assert!(super::from_picture(&file, 40, 0, false).is_none());
    }
}
