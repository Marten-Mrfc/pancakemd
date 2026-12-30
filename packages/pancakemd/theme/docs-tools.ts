import { outline, sectionOf } from "./docs-sections";
import type { Results } from "./search-engine";

/** The documentation of one site, as an assistant uses it: through `pancakemd mcp`, or through WebMCP in the page itself. */
export interface Docs {
	title: string;
	search(query: string): Promise<Results>;
	/** The Markdown of a page, or undefined when there is no such page. */
	read(path: string): Promise<string | undefined>;
}

/** Pages in one answer. A question in a full sentence often has words that the best page lacks, so pages with most of them count too. */
export const ANSWER_PAGES = 6;
const FILLER = new Set("can could did do does get make me my please should use using want we which who why would".split(" "));

/** From this many characters on, a page is given in parts, because assistants cut off long answers. */
const LONG = 40_000;

export type Arguments = Record<string, string | undefined>;

export interface Tool {
	name: string;
	title: string;
	description: string;
	inputSchema: { type: "object"; properties: Record<string, { type: "string"; description: string }>; required: string[] };
	annotations: { readOnlyHint: true };
	run(docs: Docs, given: Arguments): Promise<string>;
}

export class ToolError extends Error {}

export function toolsFor(title: string): Tool[] {
	return [
		{
			name: "search_docs",
			title: `Search ${title}`,
			description: `Search the documentation of ${title}. Returns the best pages with the matching sections and their paths. A few keywords work best.`,
			inputSchema: {
				type: "object",
				properties: { query: { type: "string", description: "Words to look for, such as an option name or a task" } },
				required: ["query"],
			},
			annotations: { readOnlyHint: true },
			run: search,
		},
		{
			name: "read_page",
			title: `Read a page of ${title}`,
			description: `Read one page of the documentation of ${title} as Markdown, or one section of it. Take the path from search_docs.`,
			inputSchema: {
				type: "object",
				properties: {
					path: { type: "string", description: "Path of the page, such as /guide/start/" },
					section: { type: "string", description: "Heading of one section, to read only that part" },
				},
				required: ["path"],
			},
			annotations: { readOnlyHint: true },
			run: read,
		},
	];
}

async function search(docs: Docs, { query = "" }: Arguments): Promise<string> {
	const { pages, corrected, suggestions } = await docs.search(query);
	if (pages.length === 0) {
		const hint = suggestions.length > 0 ? ` Words that are in it: ${suggestions.join(", ")}.` : " Try other words for the same thing.";
		return `Nothing in the documentation matches "${query}".${hint}`;
	}
	const notes = corrected.map(({ typed, used }) => `"${typed}" is not in the documentation, so this is for "${used}".`);
	const found = pages.map(({ title, trail, url, hits }) => {
		const lines = hits.map(({ heading, excerpt }) => `- ${heading ? `${heading}: ` : ""}${excerpt.map(([text]) => text).join("").replace(/\s+/g, " ").trim()}`);
		return [`## ${[...trail, title].join(" > ")}`, `Path: /${url}`, ...lines].join("\n");
	});
	return [...notes, ...found].join("\n\n");
}

async function read(docs: Docs, { path = "", section }: Arguments): Promise<string> {
	const text = await docs.read(path);
	if (text === undefined) {
		throw new ToolError(`There is no page at ${path}. ${await closeTo(docs, path)}`);
	}
	const [, anchor] = path.split("#");
	const part = sectionOf(text, section ?? decodeURIComponent(anchor ?? ""));
	if (part !== undefined) {
		return part;
	}
	if (section !== undefined) {
		throw new ToolError(`${path} has no section "${section}". Its sections are:\n${outline(text)}`);
	}
	if (text.length <= LONG) {
		return text;
	}
	const start = text.slice(0, text.lastIndexOf("\n", LONG / 4));
	return `${start}\n\n[This page is long, so this is only its start. Read the rest by section:]\n${outline(text).slice(0, LONG / 2)}\n`;
}

/** The pages that match the last word of an address that does not exist. */
async function closeTo(docs: Docs, path: string): Promise<string> {
	const words = path.split(/[?#]/)[0]?.replace(/\.\w+\/?$/, "").split("/").filter(Boolean).at(-1)?.replace(/[-_]/g, " ");
	const { pages } = words ? await docs.search(words) : { pages: [] };
	if (pages.length === 0) {
		return "Find the path with search_docs.";
	}
	return `Pages that may be it:\n${pages.slice(0, 3).map(({ title, url }) => `- ${title}: /${url}`).join("\n")}`;
}

/** The query without the words of a question that say nothing about its subject. */
export function withoutFiller(query: string): string {
	const words = query.trim().split(/\s+/);
	const kept = words.filter((word) => !FILLER.has(word.toLowerCase().replace(/\W+$/, "")));
	return (kept.length > 0 ? kept : words).join(" ");
}

/** Where the Markdown of a page can be: `/guide/start/`, `guide/start.md` and a full address all work. */
export function copiesOf(path: string, base: string): string[] {
	const [address = ""] = path.trim().replace(/^https?:\/\/[^/]+/, "").split(/[?#]/);
	const inside = `${address}/`.startsWith(base) ? address.slice(base.length) : address;
	const name = inside.replace(/^\/+|\/+$/g, "").replace(/(^|\/)index\.(md|html)$/, "").replace(/\.md$/, "");
	return name ? [`${name}.md`, `${name}/index.md`] : ["index.md"];
}
