import { addressOf, browserDocs, currentMarkdown, siteBase } from "./browser-docs";
import { type Arguments, ToolError, toolsFor } from "./docs-tools";

type Schema = Record<string, unknown>;

/** Something an AI agent in the browser can do on this site. */
export interface PageTool {
	/** Letters, digits and `_`, `-` or `.`, such as "check_status". The name of a default tool replaces that tool. */
	name: string;
	/** For the reader, when the browser says what an agent does. */
	title?: string;
	/** What it does and when to use it. */
	description: string;
	/** JSON Schema of what it takes. */
	inputSchema?: Schema;
	/** JSON Schema of what it gives. By default a text. */
	outputSchema?: Schema;
	/** `"none"` only reads, `"modifies"` can be undone, and `"consequential"` cannot, so the browser asks the reader first. */
	effect?: "none" | "modifies" | "consequential";
	/** The answer has text of other people, such as comments. */
	untrusted?: boolean;
	run(input: Record<string, unknown>, options: { signal?: AbortSignal }): unknown;
}

type Execute = (input: object, options?: { signal?: AbortSignal }) => Promise<unknown>;

/** The draft of 23 December 2026, which Chrome plans to ship. */
interface ToolManager {
	registerTool(tool: {
		name: string;
		execute: Execute;
		signal: AbortSignal;
		naturalLanguageProperties: {
			title?: string;
			description: string;
			inputSchema: Schema;
			outputSchema: Schema;
			annotations: { effectHint: string; outputTrustHint: string; audienceHint: string };
		};
	}): Promise<void>;
}

/** Chrome 149 to 165, in the origin trial. */
interface ModelContext {
	registerTool(
		tool: {
			name: string;
			title?: string;
			description: string;
			inputSchema: Schema;
			outputSchema: Schema;
			annotations: { readOnlyHint: boolean; consequentialHint: boolean; untrustedContentHint: boolean };
			execute: Execute;
		},
		options: { signal: AbortSignal },
	): Promise<void> | undefined;
}

const NO_INPUT: Schema = { type: "object", properties: {} };
const TEXT: Schema = { type: "string" };
/** The agent gets its answer before the page goes away. */
const LEAVE_AFTER = 50;

export async function registerTools(own: PageTool[], signal: AbortSignal): Promise<void> {
	const parts = new Set(document.documentElement.dataset.pcWebmcp?.split(" "));
	const names = new Set(own.map(({ name }) => name));
	const tools = [...own, ...defaultTools(parts).filter(({ name }) => !names.has(name))];
	const results = await Promise.allSettled(tools.map((tool) => register(tool, signal)));
	for (const [i, result] of results.entries()) {
		if (result.status === "rejected" && !signal.aborted) {
			console.warn(`[pancakemd] the browser did not accept the tool ${tools[i]?.name}:`, result.reason);
		}
	}
}

async function register(tool: PageTool, signal: AbortSignal): Promise<void> {
	const { name, title, description, inputSchema = NO_INPUT, outputSchema = TEXT, effect = "modifies", untrusted = false } = tool;
	const execute: Execute = async (input, options) => tool.run((input ?? {}) as Record<string, unknown>, { signal: options?.signal });
	const { toolManager } = window as { toolManager?: ToolManager };
	if (toolManager) {
		const annotations = { effectHint: effect, outputTrustHint: untrusted ? "untrusted" : "trusted", audienceHint: "user" };
		await toolManager.registerTool({ name, execute, signal, naturalLanguageProperties: { title, description, inputSchema, outputSchema, annotations } });
		return;
	}
	const annotations = { readOnlyHint: effect === "none", consequentialHint: effect === "consequential", untrustedContentHint: untrusted };
	await (document as { modelContext?: ModelContext }).modelContext?.registerTool({ name, title, description, inputSchema, outputSchema, annotations, execute }, { signal });
}

/** The tools of `pancakemd mcp`, and those that only make sense in a page. `parts` says what this site has published. */
function defaultTools(parts: Set<string>): PageTool[] {
	const docs = browserDocs();
	const [search, read] = toolsFor(docs.title);
	const tools: PageTool[] = [];
	if (search && parts.has("search")) {
		tools.push({ ...search, effect: "none", run: (input) => search.run(docs, input as Arguments) });
	}
	if (read && parts.has("read")) {
		const { properties } = read.inputSchema;
		tools.push(
			{
				...read,
				description: `Read a page of the documentation of ${docs.title} as Markdown, or one section of it. Without a path, reads the page that is open.`,
				inputSchema: { type: "object", properties },
				effect: "none",
				run: async (input) => {
					const { path, section } = input as Arguments;
					return path ? read.run(docs, { path, section }) : read.run({ ...docs, read: currentPage }, { path: location.pathname, section });
				},
			},
			{
				name: "list_pages",
				title: `List the pages of ${docs.title}`,
				description: `List all pages of the documentation of ${docs.title}, with a line about each. Use it for an overview, and search_docs to find something.`,
				effect: "none",
				run: listPages,
			},
		);
	}
	tools.push({
		name: "open_page",
		title: `Open a page of ${docs.title}`,
		description: `Show the reader another page of the documentation of ${docs.title}, in this tab.`,
		inputSchema: {
			type: "object",
			properties: { path: { type: "string", description: "Path of the page, such as /guide/start/ or /guide/start/#install" } },
			required: ["path"],
		},
		effect: "modifies",
		run: ({ path }) => openPage(String(path ?? "")),
	});
	return tools;
}

async function currentPage(): Promise<string> {
	const text = await currentMarkdown();
	if (text === undefined) {
		throw new ToolError("The page that is open has no text for assistants.");
	}
	return text;
}

async function listPages(): Promise<string> {
	const response = await fetch(`${siteBase()}llms.txt`);
	if (!response.ok) {
		throw new ToolError("The list of pages could not be read. Use search_docs.");
	}
	return response.text();
}

async function openPage(path: string): Promise<string> {
	const address = addressOf(path);
	const response = await fetch(address, { method: "HEAD" });
	if (!response.ok) {
		throw new ToolError(`There is no page at ${path}. Find the path with search_docs.`);
	}
	setTimeout(() => location.assign(address), LEAVE_AFTER);
	return `Opening ${new URL(address).pathname}`;
}
