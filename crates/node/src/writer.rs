//! Finishes and writes the pages of a build beside the threads that render them.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Condvar, LazyLock, Mutex, MutexGuard, PoisonError};

use napi::bindgen_prelude::AsyncTask;
use napi::{Env, Error, Result, Task};
use napi_derive::napi;
use pancakemd_core::held::{self, Shared};
use pancakemd_core::page_file::{PageFiles, PageHtml, PageParts, write_pieces};
use rayon::{ThreadPool, ThreadPoolBuilder};

const THREADS: usize = 2;
/// With this many pages waiting, the thread that brings another one writes it itself.
const WAITING: usize = 32;

static WRITERS: Mutex<Option<HashMap<u32, Arc<Writer>>>> = Mutex::new(None);
static NEXT: AtomicU32 = AtomicU32::new(0);
static POOL: LazyLock<Option<ThreadPool>> = LazyLock::new(|| {
    let name = |i| format!("pancakemd-pages-{i}");
    ThreadPoolBuilder::new()
        .num_threads(THREADS)
        .thread_name(name)
        .build()
        .ok()
});

struct Writer {
    files: PageFiles,
    out: PathBuf,
    state: Mutex<State>,
    done: Condvar,
    /// Texts of the pages that the render workers have, by the number of the page.
    held: Mutex<HashMap<usize, Vec<String>>>,
    /// Texts that are the same on every page.
    shared: Mutex<Arc<Vec<Shared>>>,
}

#[derive(Default)]
struct State {
    waiting: usize,
    error: Option<String>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Writer {
    fn open(id: u32) -> Result<Arc<Self>> {
        let known = lock(&WRITERS).as_ref().and_then(|writers| writers.get(&id).cloned());
        known.ok_or_else(|| Error::from_reason("the page writer is closed"))
    }

    fn write(&self, path: &str, page: &PageHtml) {
        let file = self.out.join(path);
        let shared = lock(&self.shared).clone();
        let written = file
            .parent()
            .map_or(Ok(()), std::fs::create_dir_all)
            .and_then(|()| write_pieces(std::fs::File::create(&file)?, &self.files.pieces(page, &shared)));
        if let Err(error) = written {
            let message = format!("cannot write {}: {error}", file.display());
            lock(&self.state).error.get_or_insert(message);
        }
    }

    fn finished(&self) {
        let mut state = lock(&self.state);
        state.waiting -= 1;
        if state.waiting == 0 {
            self.done.notify_all();
        }
    }
}

/// Keeps the texts of a page that the render workers only pass on. They give the number in its JSON back.
pub fn hold(writer: u32, number: usize, json: String, texts: Vec<String>) -> Result<String> {
    let json = held::in_small_characters(json);
    if texts.is_empty() {
        return Ok(json);
    }
    lock(&Writer::open(writer)?.held).insert(number, texts);
    Ok(format!("{{\"held\":{number},{}", &json[1..]))
}

/// Adds styles, scripts and the sidebar to pages. The thread that starts a build makes one, and the ones that render
/// open the same one by its number.
#[napi]
pub struct PageWriter {
    id: u32,
    inner: Arc<Writer>,
}

#[napi]
impl PageWriter {
    #[napi(constructor)]
    pub fn new(out: String, parts_json: String) -> Result<Self> {
        let parts: PageParts =
            serde_json::from_str(&parts_json).map_err(|e| Error::from_reason(format!("invalid page parts: {e}")))?;
        let inner = Arc::new(Writer {
            files: PageFiles::new(parts),
            out: out.into(),
            state: Mutex::default(),
            done: Condvar::new(),
            held: Mutex::default(),
            shared: Mutex::default(),
        });
        let id = NEXT.fetch_add(1, Ordering::Relaxed);
        lock(&WRITERS).get_or_insert_default().insert(id, inner.clone());
        Ok(PageWriter { id, inner })
    }

    #[napi(factory)]
    pub fn open(id: u32) -> Result<Self> {
        let inner = Writer::open(id)?;
        Ok(PageWriter { id, inner })
    }

    #[napi(getter)]
    pub fn id(&self) -> u32 {
        self.id
    }

    /// Writes a page on another thread. Whether that worked is only known after `finish`.
    #[napi]
    pub fn write(&self, path: String, html: String, sidebar: Vec<&[u8]>, later: Option<String>, held: Option<u32>) {
        let page = self.page(html, &sidebar, later, held);
        let mut state = lock(&self.inner.state);
        state.waiting += 1;
        let is_busy = state.waiting > WAITING;
        drop(state);
        let writer = self.inner.clone();
        let work = move || {
            writer.write(&path, &page);
            writer.finished();
        };
        match POOL.as_ref().filter(|_| !is_busy) {
            Some(pool) => pool.spawn(work),
            None => work(),
        }
    }

    /// The finished page itself.
    #[napi]
    pub fn text(&self, html: String, sidebar: Vec<&[u8]>, later: Option<String>, held: Option<u32>) -> String {
        let page = self.page(html, &sidebar, later, held);
        let shared = lock(&self.inner.shared).clone();
        String::from_utf8_lossy(&self.inner.files.pieces(&page, &shared).concat()).into_owned()
    }

    /// Puts the texts that a page came without back in its place, for a component that reads them.
    #[napi]
    pub fn fill(&self, html: String, held: Option<u32>) -> String {
        let shared = lock(&self.inner.shared).clone();
        let known = lock(&self.inner.held);
        let held = held.and_then(|number| known.get(&(number as usize)));
        let mut out = Vec::with_capacity(html.len());
        held::fill(html.as_bytes(), held.map_or(&[], Vec::as_slice), &shared, |part| {
            out.extend_from_slice(part);
        });
        String::from_utf8_lossy(&out).into_owned()
    }

    /// Keeps a text that goes in every page, and gives what stands for it.
    #[napi]
    pub fn share(&self, html: String) -> String {
        let mut shared = lock(&self.inner.shared);
        let known = shared.iter().position(|shared| shared.text == html);
        let number = known.unwrap_or_else(|| {
            let text = self.inner.files.shared(html);
            Arc::make_mut(&mut shared).push(text);
            shared.len() - 1
        });
        format!("{0}s{number}{0}", held::MARK)
    }

    fn page(&self, html: String, sidebar: &[&[u8]], later: Option<String>, held: Option<u32>) -> PageHtml {
        PageHtml {
            html,
            sidebar: sidebar.concat(),
            later: later.unwrap_or_default(),
            held: held
                .and_then(|number| lock(&self.inner.held).remove(&(number as usize)))
                .unwrap_or_default(),
        }
    }

    /// Waits for every page. Other threads cannot open this one after it.
    #[napi]
    pub fn finish(&self) -> AsyncTask<Finish> {
        if let Some(writers) = lock(&WRITERS).as_mut() {
            writers.remove(&self.id);
        }
        AsyncTask::new(Finish(self.inner.clone()))
    }
}

pub struct Finish(Arc<Writer>);

#[napi]
impl Task for Finish {
    type Output = ();
    type JsValue = ();

    fn compute(&mut self) -> Result<()> {
        let mut state = lock(&self.0.state);
        while state.waiting > 0 {
            state = self.0.done.wait(state).unwrap_or_else(PoisonError::into_inner);
        }
        state
            .error
            .take()
            .map_or(Ok(()), |error| Err(Error::from_reason(error)))
    }

    fn resolve(&mut self, _env: Env, _output: ()) -> Result<()> {
        Ok(())
    }
}
