//! Keeps pages in the output folder between builds.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use napi::bindgen_prelude::AsyncTask;
use napi::{Env, Error, Result, Task};
use napi_derive::napi;
use pancakemd_core::export::ExportOptions;
use pancakemd_core::{held, page_cache};
use rayon::ThreadPoolBuilder;

use crate::{Engine, REMOVING_THREADS, Shared, export_options, read, writer};

type SharedCache = Arc<Mutex<page_cache::PageCache>>;

fn lock(cache: &SharedCache) -> MutexGuard<'_, page_cache::PageCache> {
    cache.lock().unwrap_or_else(PoisonError::into_inner)
}

#[napi]
pub struct PageCache {
    inner: SharedCache,
}

#[napi]
impl PageCache {
    /// Without a file for the list of pages, every build starts with an empty folder.
    #[napi(constructor)]
    pub fn new(out: String, file: Option<String>) -> Self {
        let cache = page_cache::PageCache::new(PathBuf::from(out), file.map(PathBuf::from));
        PageCache {
            inner: Arc::new(Mutex::new(cache)),
        }
    }

    /// Empties the folder, apart from pages that may stay. Gives how many those are.
    #[napi]
    pub fn sweep(&self) -> AsyncTask<Sweep> {
        AsyncTask::new(Sweep(self.inner.clone()))
    }

    /// The places of the pages to make again.
    #[napi]
    pub fn changed(&self, engine: &Engine, folder: String, seed: String) -> AsyncTask<Changed> {
        AsyncTask::new(Changed {
            cache: self.inner.clone(),
            engine: engine.inner.clone(),
            folder,
            seed,
        })
    }

    /// The pages in these places as JSON, for a page writer.
    /// On this thread alone: the others may be writing files or drawing, and the render workers would wait for those.
    #[napi]
    pub fn pages(&self, engine: &Engine, folder: String, places: Vec<u32>, writer: u32) -> Result<Vec<String>> {
        let engine = read(&engine.inner);
        let places = places.into_iter().map(|place| place as usize).collect();
        engine
            .pages_at(places)
            .map(|(place, page)| {
                let (json, texts) = held::page_json(page).map_err(|e| Error::from_reason(e.to_string()))?;
                lock(&self.inner).give(&folder, place, page, &json, &texts);
                writer::hold(writer, place, json, texts)
            })
            .collect()
    }

    /// The warnings of the pages that do not have to be made again, as JSON for each page that has any.
    #[napi]
    pub fn warnings(&self, folder: String) -> Vec<String> {
        lock(&self.inner).warnings(&folder)
    }

    /// Lets a finished page stay next time.
    #[napi]
    pub fn keep(&self, folder: String, place: u32, card: Option<String>, warnings: Option<String>) {
        lock(&self.inner).keep(&folder, place as usize, page_cache::About { card, warnings });
    }

    #[napi]
    pub fn keep_list(&self, folder: String, path: String) {
        lock(&self.inner).keep_list(&folder, path);
    }

    /// Whether this file of the last build can stay. If not, its place is free for a new one.
    #[napi]
    pub fn claim(&self, path: String, key: String) -> bool {
        lock(&self.inner).claim(&path, &key)
    }

    /// Writes the search index and the other files that the engine makes from all pages. Gives how many there are.
    #[napi]
    pub fn write_export(
        &self,
        engine: &Engine,
        folder: String,
        options_json: String,
    ) -> Result<AsyncTask<WriteExport>> {
        Ok(AsyncTask::new(WriteExport {
            cache: self.inner.clone(),
            engine: engine.inner.clone(),
            folder,
            options: export_options(&options_json)?,
        }))
    }

    /// Removes old pages and writes the list, once all files are there.
    #[napi]
    pub fn finish(&self) -> AsyncTask<Finish> {
        AsyncTask::new(Finish(self.inner.clone()))
    }
}

pub struct Sweep(SharedCache);

#[napi]
impl Task for Sweep {
    type Output = usize;
    type JsValue = u32;

    fn compute(&mut self) -> Result<usize> {
        let pool = ThreadPoolBuilder::new().num_threads(REMOVING_THREADS).build();
        let pool = pool.map_err(|e| Error::from_reason(e.to_string()))?;
        let swept = pool.install(|| lock(&self.0).sweep());
        swept.map_err(|e| Error::from_reason(format!("cannot empty the output folder: {e}")))
    }

    fn resolve(&mut self, _env: Env, count: usize) -> Result<u32> {
        Ok(u32::try_from(count).unwrap_or(u32::MAX))
    }
}

pub struct Changed {
    cache: SharedCache,
    engine: Shared,
    folder: String,
    seed: String,
}

#[napi]
impl Task for Changed {
    type Output = Vec<usize>;
    type JsValue = Vec<u32>;

    fn compute(&mut self) -> Result<Vec<usize>> {
        Ok(lock(&self.cache).changed(&self.folder, &self.seed, &read(&self.engine).pages()))
    }

    fn resolve(&mut self, _env: Env, places: Vec<usize>) -> Result<Vec<u32>> {
        Ok(places
            .into_iter()
            .filter_map(|place| u32::try_from(place).ok())
            .collect())
    }
}

pub struct WriteExport {
    cache: SharedCache,
    engine: Shared,
    folder: String,
    options: ExportOptions,
}

#[napi]
impl Task for WriteExport {
    type Output = usize;
    type JsValue = u32;

    fn compute(&mut self) -> Result<usize> {
        let files = read(&self.engine).export(&self.options);
        let written = page_cache::write(&self.cache, &self.folder, &files);
        written.map_err(|e| Error::from_reason(format!("cannot write output: {e}")))?;
        Ok(files.len())
    }

    fn resolve(&mut self, _env: Env, count: usize) -> Result<u32> {
        Ok(u32::try_from(count).unwrap_or(u32::MAX))
    }
}

pub struct Finish(SharedCache);

#[napi]
impl Task for Finish {
    type Output = ();
    type JsValue = ();

    fn compute(&mut self) -> Result<()> {
        lock(&self.0)
            .finish()
            .map_err(|e| Error::from_reason(format!("cannot remove an old page: {e}")))
    }

    fn resolve(&mut self, _env: Env, _output: ()) -> Result<()> {
        Ok(())
    }
}
