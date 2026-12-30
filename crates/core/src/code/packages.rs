pub const MANAGERS: [&str; 4] = ["npm", "pnpm", "yarn", "bun"];

/// Writes npm commands for another package manager. Lines that are not npm commands stay the same.
pub fn translate(code: &str, manager: &str) -> String {
    let lines = code.lines().map(|line| {
        let (prompt, command) = match line.strip_prefix("$ ") {
            Some(command) => ("$ ", command),
            None => ("", line),
        };
        let parts: Vec<String> = command.split(" && ").map(|part| convert(part, manager)).collect();
        format!("{prompt}{}\n", parts.join(" && "))
    });
    lines.collect()
}

fn convert(command: &str, manager: &str) -> String {
    let words: Vec<&str> = command.split_whitespace().collect();
    let converted = match words.as_slice() {
        _ if manager == "npm" => None,
        ["npx", rest @ ..] => Some(execute(rest, manager)),
        ["npm", "exec" | "x", rest @ ..] => Some(execute(rest, manager)),
        ["npm", "install" | "i" | "add", rest @ ..] => Some(install(rest, manager)),
        ["npm", "ci", rest @ ..] => Some(join(
            match manager {
                "yarn" => "yarn install --immutable",
                "bun" => "bun install --frozen-lockfile",
                _ => "pnpm install --frozen-lockfile",
            },
            rest,
        )),
        ["npm", "uninstall" | "remove" | "rm" | "un", rest @ ..] => {
            let global = rest.iter().any(|w| is_global(w));
            let start = match (manager, global) {
                ("yarn", true) => "yarn global remove".to_string(),
                (_, true) => format!("{manager} remove -g"),
                _ => format!("{manager} remove"),
            };
            Some(join(&start, &without(rest, |w| is_global(w) || is_save(w))))
        }
        ["npm", "update" | "up", rest @ ..] => Some(match (manager, rest.is_empty()) {
            ("yarn", true) => "yarn up \"*\"".into(),
            ("yarn", false) => join("yarn up", rest),
            _ => join(&format!("{manager} update"), rest),
        }),
        ["npm", "run" | "run-script", rest @ ..] => {
            let start = if manager == "yarn" {
                "yarn".into()
            } else {
                format!("{manager} run")
            };
            Some(join(&start, &without_separator(rest)))
        }
        ["npm", script @ ("start" | "test" | "stop"), rest @ ..] => {
            let start = if manager == "bun" {
                "bun run".to_string()
            } else {
                manager.to_string()
            };
            Some(join(&format!("{start} {script}"), &without_separator(rest)))
        }
        ["npm", "init"] => Some(format!("{manager} init")),
        ["npm", "init", "-y" | "--yes"] => Some(if manager == "pnpm" {
            "pnpm init".into()
        } else {
            format!("{manager} init -y")
        }),
        ["npm", "create" | "init", name, rest @ ..] => {
            let name = if manager == "yarn" {
                name.trim_end_matches("@latest")
            } else {
                name
            };
            Some(join(&format!("{manager} create {name}"), &without_separator(rest)))
        }
        _ => None,
    };
    converted.unwrap_or_else(|| command.to_string())
}

fn install(rest: &[&str], manager: &str) -> String {
    let names = rest.iter().any(|w| !w.starts_with('-'));
    if !names {
        return join(&format!("{manager} install"), rest);
    }
    let global = rest.iter().any(|w| is_global(w));
    let start = match (manager, global) {
        ("yarn", true) => "yarn global add".to_string(),
        (_, true) => format!("{manager} add -g"),
        _ => format!("{manager} add"),
    };
    let kept: Vec<&str> = without(rest, |w| is_global(w) || is_save(w))
        .into_iter()
        .map(|word| match word {
            "--save-dev" => "-D",
            "--save-exact" => "-E",
            "--save-optional" => "-O",
            other => other,
        })
        .collect();
    join(&start, &kept)
}

fn execute(rest: &[&str], manager: &str) -> String {
    let start = match manager {
        "bun" => "bunx",
        "yarn" => "yarn dlx",
        _ => "pnpm dlx",
    };
    let first = rest.iter().take_while(|w| matches!(**w, "-y" | "--yes" | "--")).count();
    join(start, &rest[first..])
}

fn is_global(word: &str) -> bool {
    matches!(word, "-g" | "--global")
}

fn is_save(word: &str) -> bool {
    matches!(word, "-S" | "--save" | "-P" | "--save-prod")
}

fn without<'a>(words: &[&'a str], drop: impl Fn(&str) -> bool) -> Vec<&'a str> {
    words.iter().copied().filter(|w| !drop(w)).collect()
}

/// npm needs `--` before arguments for the script; the others pass them on by themselves.
fn without_separator<'a>(words: &[&'a str]) -> Vec<&'a str> {
    let at = words.iter().position(|w| *w == "--");
    words
        .iter()
        .enumerate()
        .filter(|(i, _)| Some(*i) != at)
        .map(|(_, w)| *w)
        .collect()
}

fn join(start: &str, words: &[&str]) -> String {
    let mut out = start.to_string();
    for word in words {
        out.push(' ');
        out.push_str(word);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn translates_npm_commands() {
        let cases = [
            ("npm install", ["pnpm install", "yarn install", "bun install"]),
            (
                "npm i -D a b@1",
                ["pnpm add -D a b@1", "yarn add -D a b@1", "bun add -D a b@1"],
            ),
            (
                "npm install --save-dev a",
                ["pnpm add -D a", "yarn add -D a", "bun add -D a"],
            ),
            ("npm i -g a", ["pnpm add -g a", "yarn global add a", "bun add -g a"]),
            (
                "npm run dev -- --port 1",
                ["pnpm run dev --port 1", "yarn dev --port 1", "bun run dev --port 1"],
            ),
            ("npm test", ["pnpm test", "yarn test", "bun run test"]),
            ("npx -y a init", ["pnpm dlx a init", "yarn dlx a init", "bunx a init"]),
            (
                "npm create vite@latest app -- --template x",
                [
                    "pnpm create vite@latest app --template x",
                    "yarn create vite app --template x",
                    "bun create vite@latest app --template x",
                ],
            ),
            ("npm rm a", ["pnpm remove a", "yarn remove a", "bun remove a"]),
            (
                "cd x && npm i",
                ["cd x && pnpm install", "cd x && yarn install", "cd x && bun install"],
            ),
            ("npm whoami", ["npm whoami", "npm whoami", "npm whoami"]),
        ];
        for (command, expected) in cases {
            assert_eq!(translate(command, "npm"), format!("{command}\n"));
            for (manager, wanted) in MANAGERS[1..].iter().zip(expected) {
                assert_eq!(translate(command, manager), format!("{wanted}\n"), "{command}");
            }
        }
        assert_eq!(
            translate("$ npm ci\n\n# note\n", "bun"),
            "$ bun install --frozen-lockfile\n\n# note\n"
        );
    }
}
