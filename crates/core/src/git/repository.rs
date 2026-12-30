//! Looks up in the files of git what would take a process to ask.

use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};

pub struct Repository {
    /// The folder with the checked out files.
    top: PathBuf,
    /// Where the current branch is written down.
    own: PathBuf,
    /// What all checkouts of the repository share.
    shared: PathBuf,
}

impl Repository {
    /// The repository that a folder is in. Nothing when the environment points git elsewhere.
    pub fn of(dir: &Path) -> Option<Self> {
        if ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE"]
            .iter()
            .any(|name| std::env::var_os(name).is_some())
        {
            return None;
        }
        let dir = dir.canonicalize().ok()?;
        let top = dir.ancestors().find(|dir| dir.join(".git").exists())?.to_path_buf();
        let place = top.join(".git");
        let own = match fs::read_to_string(&place) {
            Ok(text) => top.join(text.strip_prefix("gitdir:")?.trim()),
            Err(_) => place,
        };
        let shared =
            fs::read_to_string(own.join("commondir")).map_or_else(|_| own.clone(), |path| own.join(path.trim()));
        Some(Repository { top, own, shared })
    }

    /// The commit that is checked out.
    pub fn head(&self) -> Option<String> {
        let head = fs::read_to_string(self.own.join("HEAD")).ok()?;
        let Some(name) = head.trim().strip_prefix("ref:") else {
            return commit(&head);
        };
        let name = name.trim();
        if let Ok(text) = fs::read_to_string(self.shared.join(name)) {
            return commit(&text);
        }
        let packed = fs::read_to_string(self.shared.join("packed-refs")).ok()?;
        packed
            .lines()
            .find_map(|line| commit(line.strip_suffix(name)?.strip_suffix(' ')?))
    }

    /// Changes when the same commits tell something else: when older ones are fetched, or people get another name.
    pub fn view(&self) -> u64 {
        let mut hasher = DefaultHasher::new();
        fs::read(self.shared.join("shallow")).ok().hash(&mut hasher);
        fs::read(self.top.join(".mailmap")).ok().hash(&mut hasher);
        hasher.finish()
    }
}

/// A full number of a commit.
pub fn commit(text: &str) -> Option<String> {
    let text = text.trim();
    let is_number = matches!(text.len(), 40 | 64) && text.bytes().all(|byte| byte.is_ascii_hexdigit());
    is_number.then(|| text.to_string())
}
