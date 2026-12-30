import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { type Source, type Theme, Tokenizer, base } from "./vscode";

/**
 * Compiles the grammars that colour code, and reads the colours of the built-in editor themes. Run this after a change
 * to `code/theme.json`, a grammar, the grammar compiler or the versions below.
 */
const VERSIONS = {
	"tm-grammars": "1.34.6",
	"tm-themes": "1.12.13",
	"vscode-textmate": "9.4.1",
	"vscode-oniguruma": "2.0.1",
};

/** Grammars whose licence asks for more than ours. PancakeMD has its own for these, or reads them as a language close by. */
const LEFT_OUT = ["ada", "ahk2", "gnuplot", "nginx", "org", "racket", "v"];
const OWN = ["ada", "gnuplot", "nginx", "org", "v"];
const READ_AS: Record<string, string[]> = { ahk: ["ahk2"], scheme: ["racket"] };

/** Short names in the tests: plain text, comment, punctuation, keyword, string, constant, function and so on. */
const LETTERS = "-cpksnftyae";
/** Nothing, bold, italic, both. */
const FONTS = ["", "b", "i", "bi"];

interface Info {
	name: string;
	scopeName: string;
	aliases?: string[];
	injectTo?: string[];
	license?: string;
}

/** What each colour of `code/theme.json` stands for, and code in which all of them occur. */
interface Samples {
	roles: string[];
	code: [lang: string, code: string][];
}

const root = join(import.meta.dir, "..");
const folder = join(root, "target/grammars", Object.values(VERSIONS).join("-"));
const packages = join(folder, "node_modules");
const highlight = join(root, "crates/highlight");
const code = join(root, "crates/core/src/code");

if (!existsSync(packages)) {
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, "package.json"), '{ "name": "grammars", "private": true }\n');
	const names = Object.entries(VERSIONS).map(([name, version]) => `${name}@${version}`);
	await run(["bun", "add", "--exact", "--ignore-scripts", ...names], folder);
}
const { grammars, injections } = (await import(join(packages, "tm-grammars"))) as { grammars: Info[]; injections: Info[] };
const known = new Set(grammars.map(({ name }) => name));
const infos = [...grammars, ...injections.filter(({ name }) => !known.has(name))].filter(({ name }) => !LEFT_OUT.includes(name));
for (const { name, license } of infos) {
	if (/GPL|GNU/.test(license ?? "")) {
		throw new Error(`The grammar for ${name} has the licence ${license}`);
	}
}
const sources: Source[] = infos.map((info) => ({
	names: known.has(info.name) ? [info.name, ...(info.aliases ?? []), ...(READ_AS[info.name] ?? [])] : [],
	scope: info.scopeName,
	injectTo: info.injectTo ?? [],
	grammar: read(join(packages, "tm-grammars/grammars", `${info.name}.json`)),
}));
for (const name of OWN) {
	const grammar = read<{ scopeName: string }>(join(highlight, "grammars", `${name}.json`));
	sources.push({ names: [name], scope: grammar.scopeName, injectTo: [], grammar });
}
const input = join(folder, "grammars.json");
writeFileSync(input, JSON.stringify(sources));

const themeFile = join(code, "theme.json");
const cargo = ["cargo", "run", "--release", "-q", "-p", "pancakemd-highlight", "--features", "compile", "--bin", "compile-grammars", "--"];
const tokenizer = await Tokenizer.load(packages, sources);
await Promise.all([
	run([...cargo, input, themeFile, join(highlight, "grammars.bin")], root),
	writeExpected().then(writeThemes),
]);
writeNotice();

function read<T = unknown>(path: string): T {
	return JSON.parse(readFileSync(path, "utf8")) as T;
}

async function run(command: string[], cwd: string): Promise<void> {
	const code = await Bun.spawn(command, { cwd, stdout: "inherit", stderr: "inherit" }).exited;
	if (code !== 0) {
		process.exit(code);
	}
}

/** The number that stands for a role in `theme.json`: colour 1 is plain text. */
function roleOf(color: string): number {
	return Number.parseInt(color.slice(1), 16) - 1;
}

/** Writes how VS Code colours the blocks in the tests: for each line the length and the role of every piece. */
async function writeExpected(): Promise<void> {
	const file = join(highlight, "tests/blocks.jsonl");
	const blocks = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line) as { lang: string; code: string });
	tokenizer.use(read<Theme>(themeFile));
	const lines = blocks.map(async ({ lang, code }) => {
		const pieces = await tokenizer.colors(code, lang);
		const shown = pieces.map((line) => line.map(([length, color, font]) => `${length}${LETTERS[roleOf(color)]}${FONTS[font]}`).join(" "));
		return JSON.stringify({ lang, code, colors: shown });
	});
	writeFileSync(file, `${(await Promise.all(lines)).join("\n")}\n`);
}

/** Writes which colour each built-in theme gives to each role, and the scopes by which a reader's own theme is asked. */
async function writeThemes(): Promise<void> {
	const { roles, code: samples } = read<Samples>(join(code, "samples.json"));
	tokenizer.use(read<Theme>(themeFile));
	const places: { role: number; lang: number; line: number; at: number }[] = [];
	const scopes = new Map<string, number>();
	for (const [i, [lang, text]] of samples.entries()) {
		const around = await tokenizer.scopes(text, lang);
		for (const [line, pieces] of (await tokenizer.colors(text, lang)).entries()) {
			let at = 0;
			for (const [length, color] of pieces) {
				const role = roleOf(color);
				for (const end = at + length; at < end; at++) {
					if (text.split("\n")[line]?.[at]?.trim()) {
						places.push({ role, lang: i, line, at });
						const key = `${role} ${around[line]?.[at]}`;
						scopes.set(key, (scopes.get(key) ?? 0) + 1);
					}
				}
			}
		}
	}
	const { themes } = (await import(join(packages, "tm-themes"))) as { themes: { name: string }[] };
	const colors: Record<string, string[]> = {};
	for (const { name } of themes) {
		const theme = read<Theme>(join(packages, "tm-themes/themes", `${name}.json`));
		tokenizer.use(theme);
		const shown = await Promise.all(samples.map(([lang, text]) => tokenizer.colors(text, lang)));
		const votes = roles.map(() => new Map<string, number>());
		const { foreground, background } = base(theme);
		votes[0]?.set(foreground.toLowerCase(), 1000);
		for (const { role, lang, line, at } of places) {
			let end = 0;
			const color = shown[lang]?.[line]?.find(([length]) => (end += length) > at)?.[1] ?? "";
			votes[role]?.set(color, (votes[role].get(color) ?? 0) + 1);
		}
		const most = votes.map((votes) => [...votes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? "");
		colors[name] = [background.toLowerCase(), ...most];
	}
	const lines = [
		'"themes": {',
		Object.entries(colors).map(([name, list]) => `\t"${name}": "${list.join(" ")}"`).join(",\n"),
		"},",
		'"scopes": [',
		[...scopes].map(([scope, count]) => `\t"${count} ${scope}"`).join(",\n"),
		"]",
	];
	writeFileSync(join(code, "themes.json"), `{\n${lines.join("\n")}\n}\n`);
	console.log(`${themes.length} themes, ${scopes.size} scopes`);
}

/** Writes the licences of the grammars, each text once. */
function writeNotice(): void {
	const notice = readFileSync(join(packages, "tm-grammars/NOTICE"), "utf8").replaceAll("\r\n", "\n");
	const used = new Set(infos.map(({ name }) => `${name}.json`));
	const texts = new Map<string, string[]>();
	for (const part of notice.split(/^={20,}$/m).slice(1)) {
		const [head = "", ...body] = part.split(/^-{20,}$/m);
		const files = (/^Files:\s*(.*)$/m.exec(head)?.[1] ?? "").split(/,\s*/).filter((file) => used.has(file));
		if (files.length > 0) {
			const source = /^License:\s*(.*)$/m.exec(head)?.[1] ?? "";
			const text = body.join("").trim();
			const names = files.map((file) => file.replace(".json", "")).join(", ");
			texts.set(text, [...(texts.get(text) ?? []), `${names}: ${source}`]);
		}
	}
	const listed = [...texts].map(([text, files]) => `${files.map((file) => `- ${file}`).join("\n")}\n\n\`\`\`text\n${text}\n\`\`\``);
	const intro = readFileSync(join(highlight, "grammars/NOTICE.head.md"), "utf8").trim();
	const own = readFileSync(join(packages, "tm-grammars/LICENSE"), "utf8").trim();
	const all = [intro, `\`\`\`text\n${own}\n\`\`\``, "## Licences of the grammars", ...listed];
	writeFileSync(join(highlight, "NOTICE.md"), `${all.join("\n\n")}\n`);
}
