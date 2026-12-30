//! Pages whose file name ends in a language, such as `README.ja.md` beside `README.md`, and the direction of a text.

use std::path::Path;

use crate::route;

/// Codes with the name of the language in that language.
const NAMES: [(&str, &str); 59] = [
    ("ar", "العربية"),
    ("az", "Azərbaycanca"),
    ("be", "Беларуская"),
    ("bg", "Български"),
    ("bn", "বাংলা"),
    ("bs", "Bosanski"),
    ("ca", "Català"),
    ("cn", "简体中文"),
    ("cs", "Čeština"),
    ("da", "Dansk"),
    ("de", "Deutsch"),
    ("el", "Ελληνικά"),
    ("en", "English"),
    ("es", "Español"),
    ("et", "Eesti"),
    ("eu", "Euskara"),
    ("fa", "فارسی"),
    ("fi", "Suomi"),
    ("fil", "Filipino"),
    ("fr", "Français"),
    ("gl", "Galego"),
    ("he", "עברית"),
    ("hi", "हिन्दी"),
    ("hr", "Hrvatski"),
    ("hu", "Magyar"),
    ("hy", "Հայերեն"),
    ("id", "Bahasa Indonesia"),
    ("it", "Italiano"),
    ("ja", "日本語"),
    ("jp", "日本語"),
    ("ka", "ქართული"),
    ("km", "ខ្មែរ"),
    ("kn", "ಕನ್ನಡ"),
    ("ko", "한국어"),
    ("lt", "Lietuvių"),
    ("lv", "Latviešu"),
    ("ml", "മലയാളം"),
    ("mr", "मराठी"),
    ("nb", "Norsk bokmål"),
    ("ne", "नेपाली"),
    ("nl", "Nederlands"),
    ("no", "Norsk"),
    ("np", "नेपाली"),
    ("pl", "Polski"),
    ("pt", "Português"),
    ("ro", "Română"),
    ("ru", "Русский"),
    ("si", "සිංහල"),
    ("sk", "Slovenčina"),
    ("sl", "Slovenščina"),
    ("sr", "Српски"),
    ("sv", "Svenska"),
    ("ta", "தமிழ்"),
    ("te", "తెలుగు"),
    ("th", "ไทย"),
    ("tr", "Türkçe"),
    ("uk", "Українська"),
    ("ur", "اردو"),
    ("vi", "Tiếng Việt"),
];
/// Languages that people write in more than one way.
const REGIONS: [(&str, &str); 7] = [
    ("pt-br", "Português (Brasil)"),
    ("pt-pt", "Português (Portugal)"),
    ("zh", "中文"),
    ("zh-cn", "简体中文"),
    ("zh-hans", "简体中文"),
    ("zh-hant", "繁體中文"),
    ("zh-tw", "繁體中文"),
];
/// Languages that a translated page is nearly always in too.
const OFTEN: [&str; 4] = ["en", "es", "fr", "de"];
/// Country codes that people write for a language.
const COUNTRIES: [(&str, &str); 3] = [("cn", "zh-CN"), ("jp", "ja"), ("np", "ne")];

#[derive(Debug, PartialEq, Eq)]
pub struct Translation<'a> {
    /// The name of the file without the language.
    pub stem: &'a str,
    pub code: String,
    pub name: &'static str,
}

/// The language at the end of a file name. Only when the same page is there in another language too, because
/// `what-is-it.md` is not Italian.
pub fn of<'a>(dir: &Path, source: &'a str) -> Option<Translation<'a>> {
    let file = source.rsplit('/').next()?;
    let whole = route::stem(file);
    let (stem, written) = split(whole)?;
    let written = written.replace('_', "-");
    let lower = written.to_ascii_lowercase();
    let base = lower.split('-').next()?;
    let known =
        |list: &[(&str, &'static str)], key: &str| list.iter().find(|(code, _)| *code == key).map(|found| found.1);
    let name = known(&REGIONS, &lower).or_else(|| known(&NAMES, base))?;
    let folder = dir.join(route::parent_dir(source));
    let extension = &file[whole.len()..];
    let has = |name: String| name != file && folder.join(name).exists();
    let is_translated = has(format!("{stem}{extension}"))
        || ["-", ".", "_"]
            .iter()
            .any(|mark| OFTEN.iter().any(|code| has(format!("{stem}{mark}{code}{extension}"))));
    is_translated.then(|| Translation {
        stem,
        code: known(&COUNTRIES, &lower).map_or(written, str::to_string),
        name,
    })
}

/// The name of a language in that language, for a code such as `de` or `zh-Hans`.
pub fn name_of(code: &str) -> Option<&'static str> {
    let lower = code.to_ascii_lowercase().replace('_', "-");
    let base = lower.split('-').next().filter(|base| lower.len() <= base.len() + 5)?;
    let find =
        |list: &[(&str, &'static str)], key: &str| list.iter().find(|(code, _)| *code == key).map(|(_, name)| *name);
    find(&REGIONS, &lower).or_else(|| find(&NAMES, base))
}

/// Splits `CONTRIBUTING-pt_BR` before the language.
fn split(name: &str) -> Option<(&str, &str)> {
    let is_mark = |c: char| matches!(c, '-' | '.' | '_');
    let at = name.rfind(is_mark)?;
    let last = &name[at + 1..];
    let is_region = last.len() == 4 || last.len() == 2;
    let before = &name[..at];
    let longer = before.rfind(is_mark).filter(|_| is_region).and_then(|start| {
        let base = &before[start + 1..];
        let has_region = base == "zh" || (base.len() == 2 && last.chars().all(|c| c.is_ascii_uppercase()));
        has_region.then(|| (&name[..start], &name[start + 1..]))
    });
    longer.or_else(|| (at > 0 && (2..=3).contains(&last.len())).then_some((before, last)))
}

/// Whether a text is mostly in Arabic, Hebrew or another script that runs from right to left. Names and code between
/// it are often in Latin letters, so a third is enough.
pub fn runs_from_right(text: &str) -> bool {
    let right = text.bytes().filter(|byte| (0xD7..=0xDF).contains(byte)).count();
    if right < 10 {
        return false;
    }
    let left = text
        .bytes()
        .filter(|byte| byte.is_ascii_alphabetic() || (0xC3..0xD7).contains(byte) || *byte >= 0xE0);
    right * 2 > left.count()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn languages_in_file_names() {
        let dir = std::env::temp_dir().join(format!("pancakemd-translation-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("books")).unwrap();
        for file in ["README.md", "GUIDE.md", "what-is-it.md", "books/list-en.md"] {
            std::fs::write(dir.join(file), "").unwrap();
        }
        let found = |source: &str| of(&dir, source).map(|t| format!("{} {} {}", t.stem, t.code, t.name));
        assert_eq!(found("README.ja.md").as_deref(), Some("README ja 日本語"));
        assert_eq!(found("README_CN.md").as_deref(), Some("README zh-CN 简体中文"));
        assert_eq!(
            found("GUIDE-pt_BR.md").as_deref(),
            Some("GUIDE pt-BR Português (Brasil)")
        );
        assert_eq!(found("README.zh-Hant.md").as_deref(), Some("README zh-Hant 繁體中文"));
        assert_eq!(found("books/list-fa_IR.md").as_deref(), Some("list fa-IR فارسی"));
        assert_eq!(found("what-is-it.md"), None);
        assert_eq!(found("README.md"), None);
        assert_eq!(found("README-api.md"), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn direction_of_a_text() {
        assert!(runs_from_right("שלום עולם, זה מדריך ל-PancakeMD"));
        assert!(runs_from_right("هذا نص عربي مع Python و JavaScript"));
        assert!(!runs_from_right(
            "The word שלום means peace in Hebrew, and it is a greeting."
        ));
        assert!(!runs_from_right("Привет, мир. Это руководство."));
    }
}
