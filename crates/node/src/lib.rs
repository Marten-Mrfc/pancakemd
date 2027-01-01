mod page_cache;
mod writer;

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, PoisonError, RwLock, RwLockReadGuard, RwLockWriteGuard};

use mimalloc::MiMalloc;
use napi::bindgen_prelude::{AsyncTask, Buffer};
use napi::{Env, Error, Result, Task};
use napi_derive::napi;
use pancakemd_core::convert::{Picture, convert};
use pancakemd_core::export::{ExportOptions, Part};
use pancakemd_core::git::History;
use pancakemd_core::project::Project;
use pancakemd_core::{ApiOptions, Content, Fallback, Math};
use rayon::prelude::*;
use serde::Deserialize;

/// Pages are parsed on every core at once, where the system allocator makes the threads wait for each other.
#[global_allocator]
static ALLOCATOR: MiMalloc = MiMalloc;

const REMOVING_THREADS: usize = 8;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EngineOptions {
    content_dir: PathBuf,
    base: Option<String>,
    variables: Option<PathBuf>,
    highlight: Option<bool>,
    code_links: Option<BTreeMap<String, String>>,
    /// Commands for formulas. Formulas are off without it.
    math: Option<BTreeMap<String, String>>,
    typography: Option<String>,
    auto_terms: Option<bool>,
    git: Option<bool>,
    /// Where what git answers is kept.
    git_cache: Option<PathBuf>,
    history: Option<HistoryOptions>,
    fallback: Option<FallbackOptions>,
    exclude: Option<Vec<String>>,
    elsewhere: Option<Vec<String>>,
    images: Option<bool>,
    drafts: Option<bool>,
    fields: Option<Vec<String>>,
    #[serde(default)]
    api: ApiOptions,
    #[serde(default)]
    media_only: bool,
    project: Option<ProjectOptions>,
}

#[derive(Deserialize)]
struct ProjectOptions {
    root: PathBuf,
    place: String,
    web: Option<String>,
    name: Option<String>,
    loose: bool,
    front: Option<String>,
    cache: Option<PathBuf>,
}

#[derive(Deserialize)]
struct FallbackOptions {
    dir: PathBuf,
    base: String,
    language: String,
}

#[derive(Deserialize)]
struct HistoryOptions {
    dir: PathBuf,
    path: String,
    commit: String,
}

#[napi]
pub struct Engine {
    inner: Shared,
}

/// Other threads load the engine and write files from it.
type Shared = Arc<RwLock<pancakemd_core::Engine>>;

fn read(engine: &Shared) -> RwLockReadGuard<'_, pancakemd_core::Engine> {
    engine.read().unwrap_or_else(PoisonError::into_inner)
}

fn change(engine: &Shared) -> RwLockWriteGuard<'_, pancakemd_core::Engine> {
    engine.write().unwrap_or_else(PoisonError::into_inner)
}

pub struct Load(Shared);

#[napi]
impl Task for Load {
    type Output = String;
    type JsValue = String;

    fn compute(&mut self) -> Result<String> {
        to_json(&change(&self.0).load().map_err(Error::from_reason)?)
    }

    fn resolve(&mut self, _env: Env, stats: String) -> Result<String> {
        Ok(stats)
    }
}

/// Files that the engine made for a dev server.
#[napi]
pub struct ExportedFiles(HashMap<String, String>);

#[napi]
impl ExportedFiles {
    #[napi]
    pub fn get(&self, name: String) -> Option<&str> {
        self.0.get(&name).map(String::as_str)
    }

    /// Bun does not know how large these are, so it would keep many of them before it clears up.
    #[napi]
    pub fn close(&mut self) {
        let files = std::mem::take(&mut self.0);
        rayon::spawn(move || drop(files));
    }
}

/// The part of the export that has a file with this name. Nothing when no part has, which is so for a picture.
#[napi]
pub fn export_part(name: String) -> Option<String> {
    Some(Part::of(&name)?.name().to_string())
}

pub struct MakeExport {
    engine: Shared,
    part: Part,
    options: ExportOptions,
}

#[napi]
impl Task for MakeExport {
    type Output = HashMap<String, String>;
    type JsValue = ExportedFiles;

    fn compute(&mut self) -> Result<HashMap<String, String>> {
        let files = self.part.files(&read(&self.engine), std::mem::take(&mut self.options));
        Ok(files.into_iter().collect())
    }

    fn resolve(&mut self, _env: Env, files: HashMap<String, String>) -> Result<ExportedFiles> {
        Ok(ExportedFiles(files))
    }
}

fn export_options(json: &str) -> Result<ExportOptions> {
    serde_json::from_str(json).map_err(|e| Error::from_reason(format!("invalid export options: {e}")))
}

fn to_json<T: serde::Serialize>(value: &T) -> Result<String> {
    serde_json::to_string(value).map_err(|e| Error::from_reason(e.to_string()))
}

#[napi]
impl Engine {
    #[napi(constructor)]
    pub fn new(options_json: String) -> Result<Self> {
        let options: EngineOptions =
            serde_json::from_str(&options_json).map_err(|e| Error::from_reason(format!("invalid options: {e}")))?;
        let history = match options.history {
            Some(HistoryOptions { dir, path, commit }) => History {
                dir,
                path,
                commit: Some(commit),
                cache: options.git_cache,
            },
            None => History {
                cache: options.git_cache,
                ..History::of(&options.content_dir)
            },
        };
        let content = Content {
            dir: options.content_dir,
            fallback: options.fallback.map(|f| Fallback {
                dir: f.dir,
                base: f.base,
                language: f.language,
            }),
            exclude: options.exclude.unwrap_or_default(),
            media_only: options.media_only,
            project: options.project.map(|p| Project {
                root: p.root,
                place: p.place,
                web: p.web,
                name: p.name,
                is_loose: p.loose,
                front: p.front,
                cache: p.cache,
            }),
            ..Content::default()
        };
        let math = options
            .math
            .map(|macros| Math::new(&macros))
            .transpose()
            .map_err(Error::from_reason)?;
        let inner = pancakemd_core::Engine::new(pancakemd_core::Options {
            content,
            base: options.base.unwrap_or_else(|| "/".into()),
            variables: options.variables,
            highlight: options.highlight.unwrap_or(true),
            git: options.git.unwrap_or(true).then_some(history),
            code_links: options.code_links.unwrap_or_default(),
            math: math.map(Arc::new),
            quotes: options.typography.as_deref().map(pancakemd_core::Quotes::of),
            auto_terms: options.auto_terms.unwrap_or(true),
            images: options.images.unwrap_or(false),
            drafts: options.drafts.unwrap_or(false),
            fields: options.fields,
            api: options.api,
            elsewhere: options.elsewhere.unwrap_or_default(),
        });
        Ok(Engine {
            inner: Arc::new(RwLock::new(inner)),
        })
    }

    #[napi]
    pub fn load(&self) -> Result<String> {
        let stats = change(&self.inner).load().map_err(Error::from_reason)?;
        to_json(&stats)
    }

    /// The same without holding up the thread that asks for it.
    #[napi]
    pub fn load_aside(&self) -> AsyncTask<Load> {
        AsyncTask::new(Load(self.inner.clone()))
    }

    #[napi]
    pub fn page_files(&self) -> u32 {
        u32::try_from(read(&self.inner).page_files()).unwrap_or(u32::MAX)
    }

    #[napi]
    pub fn update(&self, sources: Vec<String>) -> Result<String> {
        to_json(&change(&self.inner).update(&sources))
    }

    #[napi]
    pub fn update_variables(&self) -> Result<String> {
        to_json(&change(&self.inner).update_variables().map_err(Error::from_reason)?)
    }

    #[napi]
    pub fn rename(&self, name: String) {
        change(&self.inner).rename(&name);
    }

    #[napi]
    pub fn outside_files(&self) -> Vec<String> {
        read(&self.inner)
            .outside_files()
            .into_iter()
            .map(str::to_string)
            .collect()
    }

    #[napi]
    pub fn used_files(&self, source: String) -> Vec<String> {
        read(&self.inner)
            .used_files(&source)
            .into_iter()
            .map(str::to_string)
            .collect()
    }

    #[napi]
    pub fn linked(&self, written: String, source: String, by_name: bool) -> Option<String> {
        read(&self.inner).linked(&written, &source, by_name)
    }

    #[napi]
    pub fn page_text(&self, source: String) -> Option<String> {
        read(&self.inner).text_of(&source)
    }

    #[napi]
    pub fn diagnostics(&self) -> Result<String> {
        to_json(&read(&self.inner).diagnostics())
    }

    #[napi]
    pub fn navigation(&self) -> Result<String> {
        to_json(&read(&self.inner).navigation())
    }

    #[napi]
    pub fn page(&self, route: String) -> Result<Option<String>> {
        read(&self.inner).page(&route).map(to_json).transpose()
    }

    #[napi]
    pub fn route_of(&self, source: String) -> Option<String> {
        read(&self.inner).route_of(&source).map(str::to_string)
    }

    #[napi]
    pub fn pages(&self) -> Result<Vec<String>> {
        read(&self.inner).pages().par_iter().map(to_json).collect()
    }

    /// The posts that the lists on pages have places in.
    #[napi]
    pub fn posts(&self) -> Result<String> {
        to_json(&read(&self.inner).posts())
    }

    /// Whether a page needs TypeScript, which takes a while to start.
    #[napi]
    pub fn shows_types(&self) -> bool {
        read(&self.inner).shows_types()
    }

    #[napi]
    pub fn routes(&self) -> Vec<String> {
        read(&self.inner).pages().iter().map(|p| p.route.clone()).collect()
    }

    /// Pages of a translation that show the original text.
    #[napi]
    pub fn untranslated(&self) -> Vec<String> {
        let engine = read(&self.inner);
        let pages = engine.pages();
        pages.iter().filter(|p| p.fallback).map(|p| p.route.clone()).collect()
    }

    /// Files of the original that pages of this translation use.
    #[napi]
    pub fn original_assets(&self) -> Vec<String> {
        read(&self.inner)
            .original_assets()
            .into_iter()
            .map(str::to_string)
            .collect()
    }

    #[napi]
    pub fn assets(&self) -> Vec<String> {
        read(&self.inner).assets().into_iter().map(str::to_string).collect()
    }

    #[napi]
    pub fn unused_assets(&self) -> Vec<String> {
        read(&self.inner)
            .unused_assets()
            .into_iter()
            .map(str::to_string)
            .collect()
    }

    #[napi]
    pub fn redirects(&self) -> Result<String> {
        to_json(&read(&self.inner).redirects())
    }

    #[napi]
    pub fn images(&self) -> Result<String> {
        to_json(&read(&self.inner).images())
    }

    #[napi]
    pub fn export(&self, options_json: String) -> Result<String> {
        to_json(&read(&self.inner).export(&export_options(&options_json)?))
    }

    /// The files that are made together with this one, on another thread.
    #[napi]
    pub fn export_with(&self, name: String, options_json: String) -> Result<AsyncTask<MakeExport>> {
        let part = Part::of(&name).ok_or_else(|| Error::from_reason(format!("nothing makes {name}")))?;
        Ok(AsyncTask::new(MakeExport {
            engine: self.inner.clone(),
            part,
            options: export_options(&options_json)?,
        }))
    }
}

#[derive(Deserialize)]
struct Card {
    svg: String,
    /// Where the picture stays for the next build.
    cached: PathBuf,
    target: PathBuf,
}

pub struct WriteCards {
    cards: Vec<Card>,
    fonts: Vec<PathBuf>,
}

#[napi]
impl Task for WriteCards {
    type Output = Vec<u32>;
    type JsValue = Vec<u32>;

    fn compute(&mut self) -> Result<Vec<u32>> {
        let left = self.cards.par_iter().zip(0..u32::MAX).filter_map(|(card, index)| {
            let written = write_card(card, &self.fonts);
            let written = written.map_err(|e| Error::from_reason(format!("{}: {e}", card.target.display())));
            written.map(|done| (!done).then_some(index)).transpose()
        });
        left.collect()
    }

    fn resolve(&mut self, _env: Env, left: Vec<u32>) -> Result<Vec<u32>> {
        Ok(left)
    }
}

fn write_card(card: &Card, fonts: &[PathBuf]) -> std::io::Result<bool> {
    let png = match std::fs::read(&card.cached) {
        Ok(png) => png,
        Err(_) => {
            let Some(png) = pancakemd_core::cards::draw(&card.svg, fonts) else {
                return Ok(false);
            };
            keep(&card.cached, &png)?;
            png
        }
    };
    if let Some(folder) = card.target.parent() {
        std::fs::create_dir_all(folder)?;
    }
    std::fs::write(&card.target, png)?;
    Ok(true)
}

/// Two languages can have the same picture, and the second one reads this file while the first writes it.
fn keep(cached: &Path, png: &[u8]) -> std::io::Result<()> {
    static COUNT: AtomicU32 = AtomicU32::new(0);
    let number = COUNT.fetch_add(1, Ordering::Relaxed);
    let part = cached.with_extension(format!("{}-{number}.part", std::process::id()));
    std::fs::write(&part, png)?;
    std::fs::rename(&part, cached).or_else(|error| {
        std::fs::remove_file(&part)?;
        if cached.exists() { Ok(()) } else { Err(error) }
    })
}

/// Writes the pictures for shared links. Gives the places in the list of those that this cannot draw.
#[napi]
pub fn write_cards(cards_json: String, fonts: Vec<String>) -> Result<AsyncTask<WriteCards>> {
    let cards = serde_json::from_str(&cards_json).map_err(|e| Error::from_reason(format!("invalid cards: {e}")))?;
    Ok(AsyncTask::new(WriteCards {
        cards,
        fonts: fonts.into_iter().map(PathBuf::from).collect(),
    }))
}

#[napi]
pub fn draw_card(svg: String, fonts: Vec<String>) -> Option<Buffer> {
    let fonts: Vec<PathBuf> = fonts.into_iter().map(PathBuf::from).collect();
    pancakemd_core::cards::draw(&svg, &fonts).map(Buffer::from)
}

/// The same for a drawing with anything in it, also with the fonts of this computer.
#[napi]
pub fn draw_any_card(svg: String, fonts: Vec<String>) -> Option<Buffer> {
    let fonts: Vec<PathBuf> = fonts.into_iter().map(PathBuf::from).collect();
    pancakemd_core::cards::draw_any(&svg, &fonts).map(Buffer::from)
}

/// The icon of a site as a square PNG. Gives nothing for a drawing that it cannot make for sure. With fonts it draws what
/// it can.
#[napi]
pub fn draw_icon(svg: String, size: u32, padding: u32, is_white: bool, fonts: Option<Vec<String>>) -> Option<Buffer> {
    let fonts: Option<Vec<PathBuf>> = fonts.map(|fonts| fonts.into_iter().map(PathBuf::from).collect());
    pancakemd_core::icon::draw(&svg, size, padding, is_white, fonts.as_deref()).map(Buffer::from)
}

/// The same from a PNG, JPEG or WebP file.
#[napi]
pub fn icon_from_picture(file: String, size: u32, padding: u32, is_white: bool) -> Option<Buffer> {
    pancakemd_core::icon::from_picture(std::path::Path::new(&file), size, padding, is_white).map(Buffer::from)
}

/// Pictures have threads of their own, or each other task would have to wait for whole pictures.
pub struct ConvertPictures(Vec<Picture>);

#[napi]
impl Task for ConvertPictures {
    type Output = Vec<bool>;
    type JsValue = Vec<bool>;

    fn compute(&mut self) -> Result<Vec<bool>> {
        let threads = rayon::ThreadPoolBuilder::new()
            .build()
            .map_err(|e| Error::from_reason(e.to_string()))?;
        Ok(threads.install(|| self.0.par_iter().map(convert).collect()))
    }

    fn resolve(&mut self, _env: Env, done: Vec<bool>) -> Result<Vec<bool>> {
        Ok(done)
    }
}

/// Makes WebP files, and tells for each picture whether that worked. Takes the JSON of a list of pictures.
#[napi]
pub fn convert_pictures(pictures: String) -> Result<AsyncTask<ConvertPictures>> {
    let pictures = serde_json::from_str(&pictures).map_err(|e| Error::from_reason(e.to_string()))?;
    Ok(AsyncTask::new(ConvertPictures(pictures)))
}

#[napi]
pub fn warm_up() {
    pancakemd_core::warm_up();
}

/// HTML of code with the classes for its colours.
#[napi]
pub fn coloured_code(code: String, lang: String) -> String {
    pancakemd_core::coloured_code(&code, &lang)
}

/// Colours of a built-in code theme, or of a VS Code theme given as JSON.
#[napi]
pub fn code_theme(name: String, json: Option<String>) -> Result<String> {
    let palette = pancakemd_core::code_theme(&name, json.as_deref()).map_err(Error::from_reason)?;
    to_json(&palette)
}

/// Writes down how often each part of the engine ran, for `scripts/fast-engine.ts`.
///
/// # Errors
/// When the file cannot be written.
#[cfg(pancakemd_record)]
#[napi]
pub fn write_record() -> Result<()> {
    unsafe extern "C" {
        fn __llvm_profile_write_file() -> std::ffi::c_int;
    }
    // SAFETY: it is part of the runtime that `-Cprofile-generate` links in, and takes nothing.
    match unsafe { __llvm_profile_write_file() } {
        0 => Ok(()),
        code => Err(Error::from_reason(format!("cannot write the record: {code}"))),
    }
}
