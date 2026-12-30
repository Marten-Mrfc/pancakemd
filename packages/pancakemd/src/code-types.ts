import * as fs from "node:fs";
import * as module from "node:module";
import * as path from "node:path";
import * as url from "node:url";
import type { Diagnostic } from "./diagnostics";
import { escape } from "./jsx-runtime";
import { LanguageServer, type Position } from "./language-server";
import { colouredCode } from "./native";
import type { Page } from "./types";

/** The first TypeScript that comes with a language server of its own. */
const OLDEST = 7;
const INSTALL = "Run npm install -D typescript@latest. Until then the code shows without types.";

const NAME = /[\p{ID_Start}$_#][\p{ID_Continue}$\u200c\u200d]*/gu;
const KEYWORDS = new Set(
	"abstract as async await break case catch class const continue debugger declare default delete do else enum export extends false finally for from function get if implements import in instanceof interface keyof let new null of private protected public readonly return satisfies set static super switch throw true try type typeof undefined var void while with yield".split(" "),
);
const LANGUAGES: Record<string, [id: string, extension: string]> = {
	tsx: ["typescriptreact", "tsx"],
	jsx: ["javascriptreact", "jsx"],
	js: ["javascript", "js"],
	javascript: ["javascript", "js"],
	mjs: ["javascript", "mjs"],
	cjs: ["javascript", "cjs"],
	mts: ["typescript", "mts"],
	cts: ["typescript", "cts"],
};

/** What `typescript/lib/getExePath.js` exports. */
interface Finder {
	default: (modules: object) => string;
}

interface CodeProps {
	hiddenCode: string;
	/** The file the code was taken from. */
	codeFile?: string;
	code: string;
	html: string;
	lang: string;
}

interface CodeSlot {
	props: CodeProps;
	line?: number;
	file?: string;
}

interface TypedName extends Position {
	length: number;
	/** The place of its card in `cards`. */
	card: number;
}

interface TypedCode {
	names: TypedName[];
	/** HTML of each different card. */
	cards: string[];
	mistakes: { line: number; message: string }[];
}

const NOTHING: TypedCode = { names: [], cards: [], mistakes: [] };
const known = new Map<string, Promise<TypedCode>>();
const servers = new Map<string, Promise<LanguageServer | string>>();
let files = 0;

/** Adds what TypeScript knows about the names in code blocks with `types` to the HTML of those blocks. */
export async function addTypes(pages: string[], root: string): Promise<{ pages: string[]; problems: Diagnostic[] }> {
	const problems: Diagnostic[] = [];
	const typed = pages.map(async (json) => {
		const page = JSON.parse(json) as Page;
		const slots = codeSlots(page);
		if (slots.length === 0) {
			return json;
		}
		const server = await serverFor(root);
		if (typeof server === "string") {
			problems.push({ level: "warning", code: "code/types", message: server, file: page.source, line: slots[0]?.line, hint: INSTALL });
			return json;
		}
		await Promise.all(
			slots.map(async ({ props, line, file }) => {
				const found = await typesOf(server, root, props);
				props.html = withTypes(props.html, found);
				const above = props.hiddenCode.split("\n").length - 1;
				for (const mistake of found.mistakes) {
					const at = line === undefined ? undefined : line + 1 + mistake.line;
					const message = `TypeScript finds a mistake in this code${mistake.line < above ? ", above the cut" : ""}: ${mistake.message}`;
					problems.push({ level: "warning", code: "code/types", message, file: file ?? page.source, line: at });
				}
			}),
		);
		if (server.isClosed) {
			const message = "TypeScript stopped while it read the code on this page, so some types are missing";
			problems.push({ level: "warning", code: "code/types", message, file: page.source, line: slots[0]?.line });
		}
		return JSON.stringify(page);
	});
	return { pages: await Promise.all(typed), problems };
}

function codeSlots(value: unknown): CodeSlot[] {
	if (typeof value !== "object" || value === null) {
		return [];
	}
	const props = (value as { props?: Partial<CodeProps> }).props;
	const own = typeof props?.hiddenCode === "string" && typeof props.html === "string" ? [value as CodeSlot] : [];
	return [...own, ...Object.values(value).flatMap(codeSlots)];
}

async function serverFor(root: string): Promise<LanguageServer | string> {
	const running = servers.get(root) ?? start(root);
	servers.set(root, running);
	const server = await running;
	if (server instanceof LanguageServer && server.isClosed && servers.get(root) === running) {
		servers.delete(root);
		known.clear();
		return serverFor(root);
	}
	return server;
}

/** Starts TypeScript for a site that needs it, before the first page asks. */
export function startTypes(root: string): void {
	void serverFor(root);
}

/** The server, or why there is none. */
async function start(root: string): Promise<LanguageServer | string> {
	const folder = typescriptFolder(root);
	if (!folder) {
		return "types in code need TypeScript, which is not installed";
	}
	const { version } = JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8")) as { version: string };
	if (Number.parseInt(version, 10) < OLDEST) {
		return `types in code need TypeScript ${OLDEST} or newer, and this site has ${version}`;
	}
	try {
		const { default: find } = (await import(url.pathToFileURL(path.join(folder, "lib/getExePath.js")).href)) as Finder;
		return new LanguageServer([find({ fs, module, path, url }), "--lsp", "--stdio"], root);
	} catch (error) {
		return `TypeScript does not start: ${error instanceof Error ? error.message : String(error)}`;
	}
}

function typescriptFolder(root: string): string | undefined {
	try {
		return path.dirname(Bun.resolveSync("typescript/package.json", path.join(root, "/")));
	} catch {
		return undefined;
	}
}

function typesOf(server: LanguageServer, root: string, props: CodeProps): Promise<TypedCode> {
	const key = JSON.stringify([root, props.codeFile, props.lang, props.hiddenCode, props.code]);
	const found = known.get(key) ?? ask(server, root, props);
	known.set(key, found);
	return found;
}

async function ask(server: LanguageServer, root: string, { hiddenCode, codeFile, code, lang }: CodeProps): Promise<TypedCode> {
	const [languageId, extension] = LANGUAGES[lang.toLowerCase()] ?? ["typescript", "ts"];
	const uri = url.pathToFileURL(path.join(codeFile ? path.dirname(codeFile) : root, `pancakemd-code-${++files}.${extension}`)).href;
	const above = hiddenCode.split("\n").length - 1;
	const places = code.split("\n").flatMap((text, line) =>
		Array.from(text.matchAll(NAME))
			.filter(([name]) => !KEYWORDS.has(name))
			.map((match) => ({ line, character: match.index, length: match[0].length })),
	);
	// Without an import or export, all blocks would share their names.
	const text = `${hiddenCode}${code}\nexport {};\n`;
	return server.withFile(uri, languageId, text, async () => {
		const [hovers, mistakes] = await Promise.all([
			server.hovers(uri, places.map(({ line, character }) => ({ line: line + above, character }))),
			// A file has its own checks, and a part of one is not complete.
			codeFile ? [] : server.mistakes(uri),
		]);
		const cards: string[] = [];
		const names = places.flatMap((place, i): TypedName[] => {
			const html = cardHtml(hovers[i] ?? "");
			if (!html) {
				return [];
			}
			if (!cards.includes(html)) {
				cards.push(html);
			}
			return [{ ...place, card: cards.indexOf(html) }];
		});
		return { names, cards, mistakes: mistakes.map(({ message, range }) => ({ message, line: range.start.line })) };
	}).catch(() => NOTHING);
}

const SIGNATURE = /^```\w*\n([\s\S]*?)\n```\n?/;
const SHOWN_TAGS = new Set(["returns", "throws", "default", "deprecated"]);
const ONLY_LINK = /^\[[^\]]*\]\([^)]*\)$/;
const TAG = /^\*@(\w+)\*(?: `([^`]+)`)?(?:\s*—\s*)?([\s\S]*)$/;

/** From the Markdown for an editor to the inside of a card: the type, what the author wrote about it, and the parameters. */
export function cardHtml(markdown: string): string {
	const signature = SIGNATURE.exec(markdown);
	const type = (signature?.[1] ?? "").replace(/^\(alias\) /, "").replace(/\nimport \w+$/, "");
	if (!signature || !type || type.startsWith("module ")) {
		return "";
	}
	const rest = type.replace(/^\((?:property|method|parameter|local \w+)\) /, "");
	const parts = markdown.slice(signature[0].length).split(/\n\n(?=\*@)|^(?=\*@)/);
	const tags = parts.map((part) => TAG.exec(part.trim()));
	const text = parts.filter((_, i) => !tags[i]).join("\n\n").trim();
	const about = tags.flatMap((tag) => {
		const [, kind = "", name = "", words = ""] = tag ?? [];
		const label = kind === "param" ? name : SHOWN_TAGS.has(kind) ? `@${kind}` : "";
		return label && (words.trim() || kind === "deprecated") ? [`<div><dt>${escape(label)}</dt><dd>${prose(words)}</dd></div>`] : [];
	});
	return [
		`<div class="pc-type-code">${colouredCode(rest, "ts")}</div>`,
		...text.split(/\n{2,}/).map((paragraph) => paragraph && !ONLY_LINK.test(paragraph) && `<p>${prose(paragraph)}</p>`),
		about.length > 0 && `<dl>${about.join("")}</dl>`,
	]
		.filter(Boolean)
		.join("");
}

/** Comments in code hold little Markdown: names between backticks, and links. */
function prose(markdown: string): string {
	return escape(markdown.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*/g, "").trim()).replace(/`([^`]+)`/g, "<code>$1</code>");
}

const LINE = '<span class="pc-line"';
const PART = /<[^>]*>|&(?:#\d+|\w+);|[^<&]+/g;

/** Wraps the names in the HTML of a code block, and puts the cards after it. */
export function withTypes(html: string, { names, cards }: TypedCode): string {
	if (names.length === 0) {
		return html;
	}
	const [start = "", ...lines] = html.split(LINE);
	const out = lines.map((line, i) => withNames(line, names.filter((name) => name.line === i)));
	return `${[start, ...out].join(LINE)}<div class="pc-types" hidden>${cards.map((card) => `<div>${card}</div>`).join("")}</div>`;
}

function withNames(line: string, names: TypedName[]): string {
	let at = 0;
	let next = 0;
	// What comes before the end of the line's own tag is not a part, because it has no "<".
	const open = line.indexOf(">") + 1;
	const out = line.slice(open).replace(PART, (part) => {
		if (part.startsWith("<")) {
			return part;
		}
		if (part.startsWith("&")) {
			at += 1;
			return part;
		}
		const start = at;
		at += part.length;
		let html = "";
		let done = 0;
		for (let name = names[next]; name && name.character < at; name = names[++next]) {
			const from = name.character - start;
			const to = from + name.length;
			if (from < done || to > part.length) {
				continue;
			}
			html += `${part.slice(done, from)}<span class="pc-type" data-type="${name.card}">${part.slice(from, to)}</span>`;
			done = to;
		}
		return html + part.slice(done);
	});
	return line.slice(0, open) + out;
}
