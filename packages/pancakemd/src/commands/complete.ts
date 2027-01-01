import { readdirSync } from "node:fs";
import { join } from "node:path";
import { PACKAGE } from "../package-dir";
import { ABOUT, KINDS, SERVICES_ABOUT } from "./sections";

interface Known {
	summary: string;
	options: Record<string, { type: "string" | "boolean"; description: string }>;
}

/** What someone can type next, with what it is. */
export type Suggestion = [word: string, about: string];

const EXAMPLES = join(PACKAGE, "examples");

/** Words after a command or an option. Reading them takes a moment, so only the ones that are asked for are. */
const VALUES: Record<string, () => Suggestion[]> = {
	"new --example": () => readdirSync(EXAMPLES, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => [name, "Example site"]),
	add: () => [["page", "One new page"], ["language", "Your site in another language"], ...Object.entries(ABOUT), ...Object.entries(SERVICES_ABOUT)],
	"add --kind": () => Object.entries(KINDS),
	eject: () => {
		const names = readdirSync(join(PACKAGE, "theme")).flatMap((file) => /^([A-Z]\w*)\.(tsx|css|client\.ts)$/.exec(file)?.[1] ?? []);
		return [...new Set(names)].sort().map((name) => [name, "Component"]);
	},
	completion: () => Object.keys(SCRIPTS).map((name) => [name, "Shell"]),
};

/** `words` is what stands after `pancakemd`, with the one that is being typed at the end. No answer means a file or folder. */
export function suggestions(words: string[], commands: Record<string, Known>, everywhere: Known["options"]): Suggestion[] {
	const typed = words.at(-1) ?? "";
	const name = words.length > 1 ? (words[0] as string) : "";
	const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
	const starts = (list: Suggestion[]) => list.filter(([word]) => word.toLowerCase().startsWith(typed.toLowerCase()));
	const before = words.at(-2) ?? "";
	if (command && before.startsWith("--") && command.options[before.slice(2)]?.type === "string") {
		return starts(VALUES[`${name} ${before}`]?.() ?? []);
	}
	if (typed.startsWith("-")) {
		const used = new Set(words.slice(0, -1));
		const options = { ...(command ?? commands.dev)?.options, ...everywhere };
		return starts(Object.entries(options).filter(([option]) => !used.has(`--${option}`)).map(([option, { description }]) => [`--${option}`, description]));
	}
	return starts(words.length < 2 ? Object.entries(commands).map(([word, { summary }]) => [word, summary]) : (VALUES[name]?.() ?? []));
}

/** The last word gets a colon in front, because some shells leave out an empty one. */
const SCRIPTS: Record<string, string> = {
	powershell: `Register-ArgumentCompleter -Native -CommandName pancakemd -ScriptBlock {
	param($word, $ast, $cursor)
	$words = @($ast.CommandElements | Select-Object -Skip 1 | Where-Object { $_.Extent.EndOffset -lt $cursor } | ForEach-Object { $_.ToString() })
	pancakemd complete -- @words ":$word" | ForEach-Object {
		$name, $about = $_ -split "\`t", 2
		[System.Management.Automation.CompletionResult]::new($name, $name, 'ParameterValue', $about)
	}
}
`,
	bash: `_pancakemd() {
	local word="\${COMP_WORDS[COMP_CWORD]}"
	local IFS=$'\\n'
	COMPREPLY=($(pancakemd complete -- "\${COMP_WORDS[@]:1:COMP_CWORD-1}" ":$word" 2>/dev/null | cut -f1))
}
complete -o default -F _pancakemd pancakemd
`,
	zsh: `(( $+functions[compdef] )) || { autoload -Uz compinit && compinit }
_pancakemd() {
	local -a found
	found=("\${(@f)$(pancakemd complete -- "\${(@)words[2,CURRENT-1]}" ":$PREFIX" 2>/dev/null)}")
	found=("\${(@)found:#}")
	if (( $#found )); then
		found=("\${(@)found//:/\\\\:}")
		found=("\${(@)found/$'\\t'/:}")
		_describe pancakemd found
	else
		_files
	fi
}
compdef _pancakemd pancakemd
`,
	fish: `function __pancakemd
	set -l words (commandline -opc)
	set -l word (commandline -ct)
	set -l found (pancakemd complete -- $words[2..-1] ":$word" 2>/dev/null)
	if test (count $found) -gt 0
		printf '%s\\n' $found
	else
		__fish_complete_path $word
	end
end
complete -c pancakemd -f -a '(__pancakemd)'
`,
};

export const SHELLS = Object.keys(SCRIPTS);

export function completionScript(shell: string): string | undefined {
	return SCRIPTS[shell];
}
