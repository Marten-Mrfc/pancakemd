//! How to turn a photo. Cameras save the picture as the sensor saw it, and write down how they were held.

use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

const ORIENTATION: u16 = 0x0112;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Turn {
    /// Width and height change places.
    pub is_sideways: bool,
    from_right: bool,
    from_bottom: bool,
}

impl Turn {
    fn new(orientation: u16) -> Option<Self> {
        let (from_right, from_bottom) = match orientation {
            1 | 5 => (false, false),
            2 | 8 => (true, false),
            3 | 7 => (true, true),
            4 | 6 => (false, true),
            _ => return None,
        };
        Some(Turn {
            is_sideways: orientation > 4,
            from_right,
            from_bottom,
        })
    }

    #[must_use]
    pub fn size(self, width: u32, height: u32) -> (u32, u32) {
        if self.is_sideways {
            (height, width)
        } else {
            (width, height)
        }
    }

    /// Where a pixel of the turned picture is in the file, which has this width and height.
    #[must_use]
    pub fn source(self, x: u32, y: u32, width: u32, height: u32) -> (u32, u32) {
        let (x, y) = if self.is_sideways { (y, x) } else { (x, y) };
        (
            if self.from_right { width - 1 - x } else { x },
            if self.from_bottom { height - 1 - y } else { y },
        )
    }
}

/// Reads it from the EXIF data of a photo, which is a small TIFF file.
#[must_use]
pub fn turn(exif: &[u8]) -> Option<Turn> {
    let is_little = match exif.get(..2)? {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };
    let short = |at: usize| {
        let bytes = exif.get(at..at + 2)?.try_into().ok()?;
        Some(if is_little {
            u16::from_le_bytes(bytes)
        } else {
            u16::from_be_bytes(bytes)
        })
    };
    let long = |at: usize| {
        let bytes = exif.get(at..at + 4)?.try_into().ok()?;
        Some(if is_little {
            u32::from_le_bytes(bytes)
        } else {
            u32::from_be_bytes(bytes)
        })
    };
    let list = usize::try_from(long(4)?).ok()?;
    let entries = (0..usize::from(short(list)?)).map(|i| list + 2 + i * 12);
    let entry = entries
        .take_while(|at| at + 12 <= exif.len())
        .find(|at| short(*at) == Some(ORIENTATION))?;
    Turn::new(short(entry + 8)?)
}

/// The same for a JPEG file. Reads only what stands before the picture.
#[must_use]
pub fn turn_of(file: &Path) -> Option<Turn> {
    let mut reader = BufReader::new(File::open(file).ok()?);
    let mut start = [0; 2];
    reader.read_exact(&mut start).ok()?;
    if start != [0xff, 0xd8] {
        return None;
    }
    loop {
        let mut head = [0; 4];
        reader.read_exact(&mut head).ok()?;
        let [0xff, kind, high, low] = head else {
            return None;
        };
        let length = u16::from_be_bytes([high, low]).checked_sub(2)?;
        if kind == 0xda || kind == 0xd9 {
            return None;
        }
        if kind != 0xe1 {
            reader.seek_relative(i64::from(length)).ok()?;
            continue;
        }
        let mut data = vec![0; usize::from(length)];
        reader.read_exact(&mut data).ok()?;
        if let Some(exif) = data.strip_prefix(b"Exif\0\0") {
            return turn(exif);
        }
    }
}
