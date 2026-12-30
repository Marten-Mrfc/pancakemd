//! Makes the smaller WebP versions of a picture.

use std::ffi::c_int;
use std::fs::{self, File};
use std::io::{self, BufReader};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use fast_image_resize::images::{Image, ImageRef};
use fast_image_resize::{FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
use libwebp_sys::{
    VP8StatusCode, WebPBitstreamFeatures, WebPConfig, WebPDecodeRGBA, WebPEncode, WebPFree, WebPGetFeatures,
    WebPMemoryWrite, WebPMemoryWriter, WebPMemoryWriterClear, WebPMemoryWriterInit, WebPPicture, WebPPictureFree,
    WebPPictureImportRGBA, WebPPictureImportRGBX,
};
use moxcms::{ColorProfile, DataColorSpace, Layout, Transform8BitExecutor, TransformOptions};
use png::{ColorType, Transformations};
use rayon::prelude::*;
use serde::Deserialize;
use zune_jpeg::JpegDecoder;
use zune_jpeg::zune_core::colorspace::ColorSpace;
use zune_jpeg::zune_core::options::{DecoderOptions, JpegScale};

use crate::photo::{self, Turn};

/// More work than this makes files 4% smaller, and takes more than twice as long.
const EFFORT: c_int = 2;

#[derive(Deserialize)]
pub struct Picture {
    file: PathBuf,
    quality: f32,
    /// Width and file of each version.
    versions: Vec<(u32, PathBuf)>,
}

/// Four bytes for each pixel, also without transparency: the resizer then needs code for one kind only.
struct Pixels {
    width: u32,
    height: u32,
    data: Vec<u8>,
    has_alpha: bool,
}

const PIXEL: usize = 4;

struct Source {
    pixels: Pixels,
    /// The size in the file, which is larger when it was made smaller while it was read.
    size: (u32, u32),
    turn: Turn,
    colours: Colours,
}

/// To the colours of the web, or nothing when they are that already.
type Colours = Option<Arc<Transform8BitExecutor>>;

/// Writes the versions of a picture. False for colours that this does not know, for an animation, and for a file that
/// is damaged.
#[must_use]
pub fn convert(picture: &Picture) -> bool {
    let largest = picture
        .versions
        .iter()
        .map(|(width, _)| *width)
        .max()
        .unwrap_or_default();
    let Some(source) = decode(&picture.file, largest) else {
        return false;
    };
    picture.versions.par_iter().all(|(width, target)| {
        let small = resized(&source, *width).map(|small| turned(small, source.turn));
        let small = small.and_then(|small| for_web(small, source.colours.as_ref()));
        let file = small.and_then(|small| webp(&small, picture.quality));
        file.is_some_and(|file| write_whole(target, &file).is_ok())
    })
}

/// The width, height and pixels of a picture that fits in a square with sides of `side`, for an icon.
pub(crate) fn small_picture(file: &Path, side: u32) -> Option<(u32, u32, Vec<u8>)> {
    let source = decode(file, side)?;
    let (width, height) = source.turn.size(source.size.0, source.size.1);
    let scale = f64::from(side) / f64::from(width.max(height));
    let scaled = |length: u32| ((f64::from(length) * scale).round() as u32).clamp(1, side);
    let (width, height) = (scaled(width), scaled(height));
    let before = if source.turn.is_sideways {
        (height, width)
    } else {
        (width, height)
    };
    let small = turned(resized_to(&source, before)?, source.turn);
    let small = for_web(small, source.colours.as_ref())?;
    Some((small.width, small.height, small.data))
}

/// A photo that is at least twice as large as any version is made smaller while it is read.
fn decode(file: &Path, largest: u32) -> Option<Source> {
    let extension = file.extension()?.to_str()?.to_ascii_lowercase();
    match extension.as_str() {
        "png" => decode_png(file),
        "jpg" | "jpeg" => decode_jpeg(file, largest),
        "webp" => decode_webp(file),
        _ => None,
    }
}

fn with_alpha(rgb: &[u8]) -> Vec<u8> {
    let mut all = vec![u8::MAX; rgb.len() / 3 * PIXEL];
    for (to, from) in all.as_chunks_mut::<PIXEL>().0.iter_mut().zip(rgb.as_chunks::<3>().0) {
        to[..3].copy_from_slice(from);
    }
    all
}

fn decode_png(file: &Path) -> Option<Source> {
    let mut decoder = png::Decoder::new(BufReader::new(File::open(file).ok()?));
    decoder.set_transformations(Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().ok()?;
    let colours = colours(reader.info().icc_profile.as_deref())?;
    let mut data = vec![0; reader.output_buffer_size()?];
    let frame = reader.next_frame(&mut data).ok()?;
    data.truncate(frame.buffer_size());
    let (data, has_alpha) = match frame.color_type {
        ColorType::Rgb => (with_alpha(&data), false),
        ColorType::Rgba => (data, true),
        ColorType::Grayscale => (
            data.iter().flat_map(|&grey| [grey, grey, grey, u8::MAX]).collect(),
            false,
        ),
        ColorType::GrayscaleAlpha => (
            data.as_chunks::<2>()
                .0
                .iter()
                .flat_map(|&[grey, alpha]| [grey, grey, grey, alpha])
                .collect(),
            true,
        ),
        ColorType::Indexed => return None,
    };
    let (width, height) = (frame.width, frame.height);
    Some(Source {
        pixels: Pixels {
            width,
            height,
            data,
            has_alpha,
        },
        size: (width, height),
        turn: Turn::default(),
        colours,
    })
}

fn decode_jpeg(file: &Path, largest: u32) -> Option<Source> {
    let options = DecoderOptions::default().jpeg_set_out_colorspace(ColorSpace::RGBA);
    let mut decoder = JpegDecoder::new_with_options(BufReader::new(File::open(file).ok()?), options);
    decoder.decode_headers().ok()?;
    let is_plain = matches!(
        decoder.input_colorspace()?,
        ColorSpace::YCbCr | ColorSpace::Luma | ColorSpace::RGB
    );
    if !is_plain {
        return None;
    }
    let colours = colours(decoder.icc_profile().as_deref())?;
    let turn = decoder.exif().and_then(|exif| photo::turn(exif)).unwrap_or_default();
    let (width, height) = decoder.dimensions()?;
    let size = (u32::try_from(width).ok()?, u32::try_from(height).ok()?);
    let shown = if turn.is_sideways { height } else { width };
    let scales = [(8, JpegScale::Eighth), (4, JpegScale::Quarter), (2, JpegScale::Half)];
    let scale = scales.into_iter().find(|(by, _)| shown / by >= largest as usize);
    if let Some((_, scale)) = scale {
        decoder.set_options(options.jpeg_set_scale(scale));
    }
    let data = decoder.decode().ok()?;
    let (width, height) = decoder.output_dimensions()?;
    let pixels = Pixels {
        width: u32::try_from(width).ok()?,
        height: u32::try_from(height).ok()?,
        data,
        has_alpha: false,
    };
    (pixels.data.len() == width * height * PIXEL).then_some(Source {
        pixels,
        size,
        turn,
        colours,
    })
}

fn decode_webp(file: &Path) -> Option<Source> {
    let bytes = fs::read(file).ok()?;
    let mut features = std::mem::MaybeUninit::<WebPBitstreamFeatures>::uninit();
    // SAFETY: it only reads `bytes`, and fills in `features` when it returns that all is well.
    let features = unsafe {
        let status = WebPGetFeatures(bytes.as_ptr(), bytes.len(), features.as_mut_ptr());
        (status == VP8StatusCode::VP8_STATUS_OK).then(|| features.assume_init())?
    };
    if features.has_animation != 0 {
        return None;
    }
    let colours = colours(webp_profile(&bytes))?;
    let (mut width, mut height) = (0, 0);
    // SAFETY: it only reads `bytes`, and gives memory with four bytes for each pixel, or nothing. That is copied before
    // it is freed.
    let (width, height, data) = unsafe {
        let pixels = WebPDecodeRGBA(bytes.as_ptr(), bytes.len(), &raw mut width, &raw mut height);
        if pixels.is_null() {
            return None;
        }
        let (width, height) = (width.cast_unsigned(), height.cast_unsigned());
        let data = std::slice::from_raw_parts(pixels, width as usize * height as usize * PIXEL).to_vec();
        WebPFree(pixels.cast());
        (width, height, data)
    };
    Some(Source {
        pixels: Pixels {
            width,
            height,
            data,
            has_alpha: features.has_alpha != 0,
        },
        size: (width, height),
        turn: Turn::default(),
        colours,
    })
}

/// A WebP file is a list of parts with a name and a length, and each starts at an even place.
fn webp_profile(bytes: &[u8]) -> Option<&[u8]> {
    let mut rest = bytes.get(12..)?;
    loop {
        let (name, after) = rest.split_first_chunk::<4>()?;
        let (length, after) = after.split_first_chunk::<4>()?;
        let length = usize::try_from(u32::from_le_bytes(*length)).ok()?;
        if name == b"ICCP" {
            return after.get(..length);
        }
        rest = after.get(length.checked_add(length % 2)?..)?;
    }
}

/// How to get from the profile in a file to the colours of the web. The outer nothing is for a profile that this cannot
/// read, or that is for grey or print.
fn colours(icc: Option<&[u8]>) -> Option<Colours> {
    let Some(icc) = icc.filter(|icc| !is_srgb(icc)) else {
        return Some(None);
    };
    let profile = ColorProfile::new_from_slice(icc).ok()?;
    if profile.color_space != DataColorSpace::Rgb {
        return None;
    }
    let options = TransformOptions::default();
    let web = ColorProfile::new_srgb();
    let transform = profile.create_transform_8bit(Layout::Rgba, &web, Layout::Rgba, options);
    transform.ok().map(Some)
}

fn for_web(pixels: Pixels, colours: Option<&Arc<Transform8BitExecutor>>) -> Option<Pixels> {
    let Some(colours) = colours else {
        return Some(pixels);
    };
    let mut data = vec![0; pixels.data.len()];
    colours.transform(&pixels.data, &mut data).ok()?;
    Some(Pixels { data, ..pixels })
}

/// The name stands there in one or two bytes per letter.
fn is_srgb(icc: &[u8]) -> bool {
    let has = |name: &[u8]| icc.windows(name.len()).any(|part| part == name);
    has(b"sRGB") || has(b"s\0R\0G\0B")
}

/// `width` is the one that readers see, so of a photo that lies on its side it is the height.
fn resized(source: &Source, width: u32) -> Option<Pixels> {
    let Source { size, turn, .. } = source;
    let scaled = |length: u32, by: u32| {
        let length = f64::from(length) * f64::from(width) / f64::from(by);
        (length.round() as u32).max(1)
    };
    let size = if turn.is_sideways {
        (scaled(size.0, size.1), width)
    } else {
        (width, scaled(size.1, size.0))
    };
    resized_to(source, size)
}

fn resized_to(source: &Source, (width, height): (u32, u32)) -> Option<Pixels> {
    let pixels = &source.pixels;
    let all = ImageRef::new(pixels.width, pixels.height, &pixels.data, PixelType::U8x4).ok()?;
    let mut small = Image::new(width, height, PixelType::U8x4);
    let options = ResizeOptions::new()
        .resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3))
        .use_alpha(pixels.has_alpha);
    Resizer::new().resize(&all, &mut small, &options).ok()?;
    Some(Pixels {
        width,
        height,
        data: small.into_vec(),
        has_alpha: pixels.has_alpha,
    })
}

/// The picture as it was taken, because WebP files do not say how to turn them.
fn turned(pixels: Pixels, turn: Turn) -> Pixels {
    if turn == Turn::default() {
        return pixels;
    }
    let (width, height) = turn.size(pixels.width, pixels.height);
    let mut data = Vec::with_capacity(pixels.data.len());
    for y in 0..height {
        for x in 0..width {
            let (x, y) = turn.source(x, y, pixels.width, pixels.height);
            let at = (y as usize * pixels.width as usize + x as usize) * PIXEL;
            data.extend_from_slice(&pixels.data[at..at + PIXEL]);
        }
    }
    Pixels {
        width,
        height,
        data,
        ..pixels
    }
}

fn webp(pixels: &Pixels, quality: f32) -> Option<Vec<u8>> {
    let width = c_int::try_from(pixels.width).ok()?;
    let height = c_int::try_from(pixels.height).ok()?;
    let stride = width.checked_mul(PIXEL as c_int)?;
    if pixels.data.len() < usize::try_from(stride).ok()? * pixels.height as usize {
        return None;
    }
    let mut config = WebPConfig::new().ok()?;
    config.quality = quality;
    config.method = EFFORT;
    let mut picture = WebPPicture::new().ok()?;
    picture.width = width;
    picture.height = height;
    let import = if pixels.has_alpha {
        WebPPictureImportRGBA
    } else {
        WebPPictureImportRGBX
    };
    // SAFETY: the pixels hold `height` rows of `stride` bytes, which was checked above. The writer lives until the
    // picture is freed, and its memory is copied before it is cleared.
    unsafe {
        let mut writer: WebPMemoryWriter = std::mem::zeroed();
        WebPMemoryWriterInit(&raw mut writer);
        picture.writer = Some(WebPMemoryWrite);
        picture.custom_ptr = (&raw mut writer).cast();
        let is_made = import(&raw mut picture, pixels.data.as_ptr(), stride) != 0
            && WebPEncode(&raw const config, &raw mut picture) != 0;
        let file = is_made.then(|| std::slice::from_raw_parts(writer.mem, writer.size).to_vec());
        WebPMemoryWriterClear(&raw mut writer);
        WebPPictureFree(&raw mut picture);
        file
    }
}

/// Another build can look for the same file.
fn write_whole(target: &Path, bytes: &[u8]) -> io::Result<()> {
    let part = target.with_extension(format!("{}.part", std::process::id()));
    fs::write(&part, bytes)?;
    fs::rename(&part, target)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Flat parts, edges, noise and a soft slope, because the encoder has a short way for some of those.
    fn drawing(width: u32, height: u32, has_alpha: bool) -> Pixels {
        let mut seed = 7_u32;
        let pixel = |(x, y): (u32, u32)| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            let part = match (x / 24 + y / 24) % 4 {
                0 => [240; 3],
                1 => [(x * 3 % 256) as u8, (y * 2 % 256) as u8, 90],
                2 => [(seed >> 27) as u8 + 100; 3],
                _ if (x / 3 + y / 5) % 2 == 0 => [20; 3],
                _ => [200; 3],
            };
            let alpha = if has_alpha && x < width / 2 { 128 } else { u8::MAX };
            [part[0], part[1], part[2], alpha]
        };
        Pixels {
            width,
            height,
            data: (0..height)
                .flat_map(|y| (0..width).map(move |x| (x, y)))
                .flat_map(pixel)
                .collect(),
            has_alpha,
        }
    }

    #[test]
    fn webp_files_look_like_the_picture() {
        for (width, height) in [(1, 1), (15, 17), (16, 16), (240, 161), (331, 200)] {
            for has_alpha in [false, true] {
                let pixels = drawing(width, height, has_alpha);
                let file = webp(&pixels, 80.0).unwrap();
                let path = std::env::temp_dir().join(format!("pancakemd-webp-{}.webp", std::process::id()));
                fs::write(&path, file).unwrap();
                let read = decode_webp(&path).unwrap().pixels;
                fs::remove_file(&path).unwrap();
                assert_eq!((read.width, read.height), (width, height));
                let squares: f64 = std::iter::zip(&pixels.data, &read.data)
                    .map(|(&a, &b)| (f64::from(a) - f64::from(b)).powi(2))
                    .sum();
                let error = squares / pixels.data.len() as f64;
                assert!(error < 120.0, "{width} by {height}: {error}");
            }
        }
    }
}
