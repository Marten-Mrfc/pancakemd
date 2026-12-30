/// What a code block looks like: which icon it gets and whether it behaves as a terminal.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Family {
    Code,
    Data,
    Terminal,
    Markup,
    Style,
    Text,
}

impl Family {
    pub fn name(self) -> &'static str {
        match self {
            Family::Code => "code",
            Family::Data => "data",
            Family::Terminal => "terminal",
            Family::Markup => "markup",
            Family::Style => "style",
            Family::Text => "text",
        }
    }
}

/// The name readers know a language by, and its family.
pub fn describe(lang: &str) -> (String, Family) {
    use Family::*;
    let (name, family) = match lang.to_ascii_lowercase().as_str() {
        "" | "text" | "txt" | "plain" | "plaintext" | "ansi" => ("", Text),
        "ts" | "typescript" | "mts" | "cts" => ("TypeScript", Code),
        "js" | "javascript" | "mjs" | "cjs" => ("JavaScript", Code),
        "tsx" => ("TSX", Code),
        "jsx" => ("JSX", Code),
        "rs" | "rust" => ("Rust", Code),
        "py" | "python" | "ipython" | "ipython3" | "pycon" => ("Python", Code),
        "kt" | "kts" | "kotlin" => ("Kotlin", Code),
        "java" => ("Java", Code),
        "go" | "golang" => ("Go", Code),
        "rb" | "ruby" => ("Ruby", Code),
        "cs" | "csharp" | "c#" => ("C#", Code),
        "cpp" | "c++" => ("C++", Code),
        "fs" | "fsharp" | "f#" => ("F#", Code),
        "php" => ("PHP", Code),
        "ex" | "elixir" => ("Elixir", Code),
        "sql" => ("SQL", Code),
        "graphql" | "gql" => ("GraphQL", Code),
        "wasm" => ("WebAssembly", Code),
        "docker" | "dockerfile" => ("Dockerfile", Code),
        "make" | "makefile" => ("Makefile", Code),
        "objective-c" | "objc" => ("Objective-C", Code),
        "json" => ("JSON", Data),
        "jsonc" | "json5" => ("JSON", Data),
        "yaml" | "yml" => ("YAML", Data),
        "toml" => ("TOML", Data),
        "ini" | "properties" | "conf" => ("Config", Data),
        "csv" => ("CSV", Data),
        "env" | "dotenv" => (".env", Data),
        "html" => ("HTML", Markup),
        "xml" => ("XML", Markup),
        "svg" => ("SVG", Markup),
        "vue" => ("Vue", Markup),
        "svelte" => ("Svelte", Markup),
        "astro" => ("Astro", Markup),
        "md" | "markdown" => ("Markdown", Text),
        "mdx" => ("MDX", Text),
        "tex" | "latex" => ("LaTeX", Text),
        "css" => ("CSS", Style),
        "scss" => ("SCSS", Style),
        "sass" => ("Sass", Style),
        "less" => ("Less", Style),
        "diff" => ("Diff", Code),
        "log" => ("Log", Text),
        "sh" | "bash" | "zsh" | "shell" | "shellscript" | "fish" => ("Shell", Terminal),
        "console" | "shellsession" | "shell-session" | "terminal" => ("Terminal", Terminal),
        "dotnetcli" | "azurecli" | "azurecli-interactive" => ("Terminal", Terminal),
        "powershell" | "ps1" | "pwsh" | "ps" => ("PowerShell", Terminal),
        "bat" | "batch" | "cmd" => ("Command Prompt", Terminal),
        other => return (capitalise(other), Code),
    };
    (name.to_string(), family)
}

/// The grammar that colours a language we know under another name.
pub fn grammar(lang: &str) -> &str {
    match lang {
        "" | "text" | "txt" | "plaintext" | "ansi" => "plain",
        "console"
        | "shellsession"
        | "shell-session"
        | "terminal"
        | "dotnetcli"
        | "azurecli"
        | "azurecli-interactive" => "bash",
        "pwsh" => "powershell",
        "env" => "dotenv",
        "svg" => "xml",
        "conf" => "ini",
        "mts" | "cts" => "ts",
        "jinja2" | "j2" => "jinja",
        "golang" => "go",
        "cshtml" | "razor" => "html",
        "xaml" | "axaml" | "csproj" => "xml",
        "markdoc" => "markdown",
        "ipython" | "ipython3" => "python",
        other => other,
    }
}

/// Whether TypeScript can tell what the names in the code are.
pub fn has_types(lang: &str) -> bool {
    matches!(
        lang.to_ascii_lowercase().as_str(),
        "ts" | "typescript" | "mts" | "cts" | "tsx" | "js" | "javascript" | "mjs" | "cjs" | "jsx"
    )
}

/// The language of a file, from its name.
pub fn from_file(name: &str) -> Option<&str> {
    let file = name.rsplit(['/', '\\']).next()?;
    if file == "Dockerfile" {
        return Some("docker");
    }
    let (_, extension) = file.rsplit_once('.')?;
    crate::highlight::knows(grammar(extension)).then_some(extension)
}

fn capitalise(name: &str) -> String {
    let mut chars = name.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}
