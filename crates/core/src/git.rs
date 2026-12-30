//! Who changed each page and when. Git walks through every commit for that, which takes seconds in a repository with a
//! long history, so the answer is kept and only new commits are read.

mod repository;

use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::Command;

use repository::Repository;

pub type Log = HashMap<String, Edits>;

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Edits {
    pub last: i64,
    /// Names from the commits, the latest first.
    pub authors: Vec<String>,
}

/// The last edit of a file, and the last one by each person, in seconds.
#[derive(Debug, Clone, Default, PartialEq)]
struct Times {
    last: i64,
    authors: Vec<(String, i64)>,
}

/// The commits to read dates from.
#[derive(Debug, Clone)]
pub struct History {
    /// A folder in the repository.
    pub dir: PathBuf,
    /// The content folder, seen from `dir`.
    pub path: String,
    /// The newest commit that counts. Default: the one that is checked out.
    pub commit: Option<String>,
    /// The folder to keep the answer in.
    pub cache: Option<PathBuf>,
}

/// What a kept answer was read from. The first line of its file.
struct Source {
    file: PathBuf,
    commit: String,
    view: u64,
}

const FORMAT: &str = "1";

impl History {
    pub fn of(dir: &Path) -> Self {
        History {
            dir: dir.to_path_buf(),
            path: ".".into(),
            commit: None,
            cache: None,
        }
    }

    /// Who changed each file and when, by its path in the content folder.
    pub fn read(&self) -> Log {
        let source = self.source();
        let kept = source.as_ref().and_then(Source::kept);
        let times = match (&source, kept) {
            (Some(source), Some((commit, times))) if commit == source.commit => return named(times),
            (Some(source), Some((commit, times))) => self
                .since(&commit, &source.commit)
                .map(|newer| joined(newer, times))
                .or_else(|| self.log(&[&source.commit])),
            (Some(source), None) => self.log(&[&source.commit]),
            (None, _) => self.log(&[self.commit.as_deref().unwrap_or("HEAD")]),
        };
        let Some(times) = times else { return Log::new() };
        if let Some(source) = &source {
            source.keep(&times);
        }
        named(times)
    }

    fn source(&self) -> Option<Source> {
        let cache = self.cache.as_ref()?;
        let repository = Repository::of(&self.dir)?;
        let commit = match &self.commit {
            Some(commit) => repository::commit(commit)?,
            None => repository.head()?,
        };
        let mut hasher = DefaultHasher::new();
        (&self.dir, &self.path, &self.commit).hash(&mut hasher);
        Some(Source {
            file: cache.join(format!("git-{:016x}.txt", hasher.finish())),
            commit,
            view: repository.view(),
        })
    }

    fn log(&self, commits: &[&str]) -> Option<HashMap<String, Times>> {
        let output = Command::new("git")
            .arg("-C")
            .arg(&self.dir)
            .args([
                "-c",
                "core.quotePath=false",
                "log",
                "--no-merges",
                "--no-renames",
                "--no-show-signature",
                "--relative",
                "--name-only",
                "--left-right",
                "--format=%x00%m%ct%x09%aN",
            ])
            .args(commits)
            .args(["--", &self.path])
            .output()
            .ok()?;
        let prefix = match self.path.as_str() {
            "." => String::new(),
            path => format!("{path}/"),
        };
        output
            .status
            .success()
            .then(|| parse_log(&String::from_utf8_lossy(&output.stdout), &prefix))?
    }

    /// The commits that came after another one. Nothing when the history was rewritten, so that the other is not in it.
    fn since(&self, before: &str, now: &str) -> Option<HashMap<String, Times>> {
        self.log(&[&format!("{before}...{now}")])
    }
}

impl Source {
    fn first_line(&self) -> String {
        format!("{FORMAT} {:016x} ", self.view)
    }

    /// The commit of the last time, and what was found then.
    fn kept(&self) -> Option<(String, HashMap<String, Times>)> {
        let text = std::fs::read_to_string(&self.file).ok()?;
        let mut lines = text.lines();
        let commit = repository::commit(lines.next()?.strip_prefix(&self.first_line())?)?;
        let file = |line: &str| {
            let mut parts = line.split('\t');
            let (name, last) = (parts.next()?.to_string(), parts.next()?.parse().ok()?);
            let mut authors = Vec::new();
            while let Some(author) = parts.next() {
                authors.push((author.to_string(), parts.next()?.parse().ok()?));
            }
            Some((name, Times { last, authors }))
        };
        Some((commit, lines.map(file).collect::<Option<_>>()?))
    }

    /// Keeps the answer for the next time. Without it that takes longer, and nothing else.
    fn keep(&self, times: &HashMap<String, Times>) {
        let mut text = self.first_line() + &self.commit + "\n";
        let is_safe = |name: &str| !name.contains(['\t', '\n', '\r']);
        for (name, times) in times {
            if !is_safe(name) {
                return;
            }
            text.push_str(&format!("{name}\t{}", times.last));
            for (author, time) in &times.authors {
                text.push_str(&format!("\t{author}\t{time}"));
            }
            text.push('\n');
        }
        let new = self.file.with_extension(format!("{}.new", std::process::id()));
        let folder = self.file.parent().map(std::fs::create_dir_all);
        if folder.is_some_and(|made| made.is_ok()) && std::fs::write(&new, text).is_ok() {
            let _ = std::fs::rename(&new, &self.file);
        }
    }
}

fn named(times: HashMap<String, Times>) -> Log {
    let edits = |times: Times| Edits {
        last: times.last * 1000,
        authors: times.authors.into_iter().map(|(author, _)| author).collect(),
    };
    times.into_iter().map(|(file, times)| (file, edits(times))).collect()
}

/// Adds newer commits to older ones. A branch that was just merged can have commits from before the newest older one.
fn joined(newer: HashMap<String, Times>, older: HashMap<String, Times>) -> HashMap<String, Times> {
    let mut all = older;
    for (file, new) in newer {
        let times = all.entry(file).or_default();
        times.last = times.last.max(new.last);
        for (author, time) in std::mem::replace(&mut times.authors, new.authors) {
            match times.authors.iter_mut().find(|(known, _)| *known == author) {
                Some((_, last)) => *last = time.max(*last),
                None => times.authors.push((author, time)),
            }
        }
        times.authors.sort_by_key(|(_, time)| -time);
    }
    all
}

/// Reads what git prints. Nothing when it has commits that are only on the left side.
fn parse_log(log: &str, prefix: &str) -> Option<HashMap<String, Times>> {
    let mut history: HashMap<String, Times> = HashMap::new();
    let mut time = 0i64;
    let mut author = "";
    for line in log.lines() {
        if let Some(commit) = line.strip_prefix('\0') {
            let side = commit.get(..1)?;
            if side == "<" {
                return None;
            }
            let (stamp, name) = commit[1..].split_once('\t').unwrap_or((&commit[1..], ""));
            time = stamp.trim().parse::<i64>().unwrap_or(0);
            author = name.trim();
            continue;
        }
        let file = line.trim();
        let file = file.strip_prefix(prefix).unwrap_or(file);
        if file.is_empty() || time == 0 {
            continue;
        }
        let times = history.entry(file.to_string()).or_insert_with(|| Times {
            last: time,
            authors: Vec::new(),
        });
        if is_person(author) && !times.authors.iter().any(|(known, _)| known == author) {
            times.authors.push((author.to_string(), time));
        }
    }
    Some(history)
}

fn is_person(name: &str) -> bool {
    !name.is_empty() && !name.ends_with("[bot]")
}

pub fn iso_date(millis: i64) -> String {
    let days = millis.div_euclid(86_400_000);
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn newest_commit_wins() {
        let log = "\u{0}>200\tAda\n\ndocs/a.md\n\u{0}>150\tdeps[bot]\n\ndocs/a.md\n\u{0}>100\tGrace\n\ndocs/a.md\ndocs/b.md\n";
        let history = named(parse_log(log, "").unwrap());
        assert_eq!(history["docs/a.md"].last, 200_000);
        assert_eq!(history["docs/a.md"].authors, ["Ada", "Grace"]);
        assert_eq!(history["docs/b.md"].last, 100_000);
        assert_eq!(parse_log(&log.replace(">150", "<150"), ""), None);
    }

    fn git(dir: &Path, args: &[&str], time: i64, author: &str) -> String {
        let output = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["-c", "commit.gpgsign=false"])
            .args(args)
            .envs([
                ("GIT_AUTHOR_NAME", author),
                ("GIT_COMMITTER_NAME", author),
                ("GIT_AUTHOR_EMAIL", "a@b.c"),
                ("GIT_COMMITTER_EMAIL", "a@b.c"),
                ("GIT_COMMITTER_DATE", &format!("@{time} +0000")),
                ("GIT_AUTHOR_DATE", &format!("@{time} +0000")),
            ])
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{args:?}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8(output.stdout).unwrap().trim().to_string()
    }

    #[test]
    fn kept_answers_are_the_same_as_new_ones() {
        let root = std::env::temp_dir().join(format!("pancakemd-git-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let (dir, cache) = (root.join("repository"), root.join("cache"));
        std::fs::create_dir_all(dir.join("docs/é")).unwrap();
        git(&dir, &["init", "-q", "-b", "main"], 1000, "Ada");
        let history = |cache: Option<PathBuf>| History {
            cache,
            ..History::of(&dir.join("docs"))
        };
        let commit = |file: &str, time: i64, author: &str| {
            std::fs::write(dir.join(file), format!("{time} {author}")).unwrap();
            git(&dir, &["add", "."], time, author);
            git(&dir, &["commit", "-qm", "x"], time, author);
        };
        let check = |step: &str| {
            let new = history(None).read();
            assert_eq!(history(Some(cache.clone())).read(), new, "{step}");
            assert_eq!(history(Some(cache.clone())).read(), new, "{step}, again");
            new
        };
        commit("docs/a.md", 1000, "Ada");
        commit("docs/é/b c.md", 2000, "Grace");
        assert_eq!(check("first").len(), 2);
        commit("other.md", 2500, "Ada");
        commit("docs/a.md", 3000, "Grace");
        check("new commits");
        git(&dir, &["checkout", "-qb", "side"], 0, "Ada");
        commit("docs/a.md", 3500, "Linus");
        git(&dir, &["checkout", "-q", "main"], 0, "Ada");
        commit("docs/c.md", 4000, "Ada");
        check("beside a branch");
        git(&dir, &["merge", "-q", "side", "-m", "x"], 5000, "Ada");
        let merged = check("a merge of older commits");
        assert_eq!(merged["a.md"].authors, ["Linus", "Grace", "Ada"]);
        git(&dir, &["pack-refs", "--all"], 0, "Ada");
        check("packed names");
        git(&dir, &["reset", "-q", "--hard", "HEAD~1"], 0, "Ada");
        assert_eq!(check("the merge undone")["a.md"].last, 3_000_000);
        std::fs::write(dir.join(".mailmap"), "Grace Hopper <a@b.c> Grace <a@b.c>\n").unwrap();
        assert_eq!(check("another name")["a.md"].authors, ["Grace Hopper", "Ada"]);
        git(&dir, &["checkout", "-q", "--detach"], 0, "Ada");
        commit("docs/c.md", 6000, "Ada");
        check("no branch");
        git(&dir, &["worktree", "add", "-q", "../beside", "main"], 0, "Ada");
        let beside = |cache| History {
            cache,
            ..History::of(&root.join("beside/docs"))
        };
        assert_eq!(beside(Some(cache.clone())).read(), beside(None).read());
        assert_eq!(std::fs::read_dir(&cache).unwrap().count(), 2);
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn formats_dates() {
        assert_eq!(iso_date(0), "1970-01-01");
        assert_eq!(iso_date(1_766_275_200_000), "2025-12-21");
        assert_eq!(iso_date(951_782_400_000), "2000-02-29");
    }
}
