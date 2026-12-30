use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

const HEADER_BYTES: u64 = 64 * 1024;
const MAX_MOOV_BYTES: u64 = 16 * 1024 * 1024;

const EBML_MAGIC: [u8; 4] = [0x1A, 0x45, 0xDF, 0xA3];
const SEGMENT: u32 = 0x1853_8067;
const TRACKS: u32 = 0x1654_AE6B;
const TRACK_ENTRY: u32 = 0xAE;
const VIDEO: u32 = 0xE0;
const PIXEL_WIDTH: u32 = 0xB0;
const PIXEL_HEIGHT: u32 = 0xBA;

pub fn is_video(source: &str) -> bool {
    let lower = source.to_ascii_lowercase();
    [".mp4", ".m4v", ".mov", ".webm"].iter().any(|ext| lower.ends_with(ext))
}

/// Width and height of the first picture track, read from the header of an MP4, QuickTime or WebM file.
pub fn measure(path: &Path) -> Option<(u32, u32)> {
    let mut file = File::open(path).ok()?;
    let mut head = Vec::new();
    file.by_ref().take(HEADER_BYTES).read_to_end(&mut head).ok()?;
    if head.starts_with(&EBML_MAGIC) {
        return webm_size(&head);
    }
    mp4_size(&moov(&mut file)?)
}

fn moov(file: &mut File) -> Option<Vec<u8>> {
    let end = file.metadata().ok()?.len();
    let mut at = 0u64;
    while at.checked_add(8)? <= end {
        file.seek(SeekFrom::Start(at)).ok()?;
        let mut header = [0u8; 16];
        let read = file.by_ref().take(16).read(&mut header).ok()?;
        let (size, header_len) = box_size(&header[..read], end - at)?;
        if &header[4..8] == b"moov" {
            let mut body = Vec::new();
            file.seek(SeekFrom::Start(at + header_len)).ok()?;
            file.take((size - header_len).min(MAX_MOOV_BYTES))
                .read_to_end(&mut body)
                .ok()?;
            return Some(body);
        }
        at = at.checked_add(size)?;
    }
    None
}

fn box_size(header: &[u8], left: u64) -> Option<(u64, u64)> {
    let short = u64::from(u32_at(header, 0)?);
    let (size, header_len) = match short {
        0 => (left, 8),
        1 => (u64::from_be_bytes(header.get(8..16)?.try_into().ok()?), 16),
        _ => (short, 8),
    };
    (size >= header_len).then_some((size, header_len))
}

fn mp4_size(moov: &[u8]) -> Option<(u32, u32)> {
    boxes(moov)
        .filter(|(kind, _)| kind == b"trak")
        .flat_map(|(_, trak)| boxes(trak))
        .filter(|(kind, _)| kind == b"tkhd")
        .find_map(|(_, header)| track_size(header))
}

fn track_size(header: &[u8]) -> Option<(u32, u32)> {
    let matrix = if *header.first()? == 1 { 52 } else { 40 };
    let width = u32_at(header, matrix + 36)? >> 16;
    let height = u32_at(header, matrix + 40)? >> 16;
    let turned = u32_at(header, matrix)? == 0 && u32_at(header, matrix + 4)? != 0;
    match (width, height) {
        (0, _) | (_, 0) => None,
        size if turned => Some((size.1, size.0)),
        size => Some(size),
    }
}

fn boxes(data: &[u8]) -> impl Iterator<Item = (&[u8], &[u8])> {
    let mut at = 0usize;
    std::iter::from_fn(move || {
        let rest = data.get(at..)?;
        let kind = rest.get(4..8)?;
        let (size, header_len) = box_size(rest, rest.len() as u64)?;
        let size = usize::try_from(size).ok()?.min(rest.len());
        let body = rest.get(usize::try_from(header_len).ok()?..size)?;
        at += size;
        Some((kind, body))
    })
}

fn webm_size(head: &[u8]) -> Option<(u32, u32)> {
    let segment = elements(head).find(|(id, _)| *id == SEGMENT)?.1;
    let tracks = elements(segment).find(|(id, _)| *id == TRACKS)?.1;
    elements(tracks)
        .filter(|(id, _)| *id == TRACK_ENTRY)
        .flat_map(|(_, track)| elements(track))
        .filter(|(id, _)| *id == VIDEO)
        .find_map(|(_, video)| {
            let number = |wanted| {
                let bytes = elements(video).find(|(id, _)| *id == wanted)?.1;
                let value = bytes.iter().fold(0u64, |n, b| (n << 8) | u64::from(*b));
                u32::try_from(value).ok().filter(|n| *n > 0)
            };
            Some((number(PIXEL_WIDTH)?, number(PIXEL_HEIGHT)?))
        })
}

fn elements(data: &[u8]) -> impl Iterator<Item = (u32, &[u8])> {
    let mut at = 0usize;
    std::iter::from_fn(move || {
        let rest = data.get(at..)?;
        let id_len = rest.first()?.leading_zeros() as usize + 1;
        if id_len > 4 {
            return None;
        }
        let id = rest.get(..id_len)?.iter().fold(0u32, |n, b| (n << 8) | u32::from(*b));
        let first = *rest.get(id_len)?;
        let size_len = first.leading_zeros() as usize + 1;
        if size_len > 8 {
            return None;
        }
        let size_bytes = rest.get(id_len..id_len + size_len)?;
        let value = size_bytes.iter().fold(0u64, |n, b| (n << 8) | u64::from(*b));
        let size = value & ((1u64 << (7 * size_len)) - 1);
        let start = id_len + size_len;
        let body = &rest[start..];
        let length = usize::try_from(size).unwrap_or(usize::MAX).min(body.len());
        at += start + length;
        Some((id, &body[..length]))
    })
}

fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(data.get(at..at + 4)?.try_into().ok()?))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mp4_box(kind: &[u8; 4], body: &[u8]) -> Vec<u8> {
        let size = u32::try_from(body.len() + 8).unwrap();
        [&size.to_be_bytes(), kind.as_slice(), body].concat()
    }

    fn tkhd(a: u32, b: u32, width: u32, height: u32) -> Vec<u8> {
        let mut body = vec![0u8; 84];
        body[40..44].copy_from_slice(&a.to_be_bytes());
        body[44..48].copy_from_slice(&b.to_be_bytes());
        body[76..80].copy_from_slice(&(width << 16).to_be_bytes());
        body[80..84].copy_from_slice(&(height << 16).to_be_bytes());
        mp4_box(b"tkhd", &body)
    }

    #[test]
    fn mp4_skips_sound_tracks_and_turns_phone_videos() {
        let sound = mp4_box(b"trak", &tkhd(1 << 16, 0, 0, 0));
        let picture = mp4_box(b"trak", &tkhd(1 << 16, 0, 1280, 720));
        assert_eq!(mp4_size(&[sound, picture].concat()), Some((1280, 720)));
        let portrait = mp4_box(b"trak", &tkhd(0, 1 << 16, 1920, 1080));
        assert_eq!(mp4_size(&portrait), Some((1080, 1920)));
    }

    #[test]
    fn webm_reads_the_kitchen_sink_clip() {
        let content = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../examples/kitchen-sink/content");
        let size = measure(&content.join("images/dimmer.webm")).unwrap();
        assert!(size.0 > 0 && size.1 > 0);
        assert_eq!(measure(&content.join("images/lamp.png")), None);
        assert_eq!(measure(&content.join("images/none.mp4")), None);
    }

    #[test]
    fn broken_files_have_no_size() {
        assert_eq!(mp4_size(&[0, 0, 0, 2, b't', b'r', b'a', b'k']), None);
        assert_eq!(webm_size(&[0x1A, 0x45, 0xDF, 0xA3, 0xFF]), None);
        assert_eq!(webm_size(&[0x18, 0x53, 0x80, 0x67, 0x00]), None);
    }
}
