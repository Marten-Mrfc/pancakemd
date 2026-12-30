import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Diagnostic, errorDiagnostic } from "./diagnostics";
import { installJsxPlugin } from "./jsx-plugin";
import type { WorkerConfig } from "./config";
import { openPageWriter } from "./native";
import type { Profile, Profiler } from "./profile";
import { HASHED, hashedName } from "./publish/names";
import { defaultRegistry, loadRegistry, usedDefaults } from "./registry";
import { type RenderEdition, Renderer } from "./renderer";
import type { Page } from "./types";
import { type Editions, editionLinks } from "./versions/links";

declare const self: Worker;

/** The page that the reader looks at, and the files of the default components that it uses. */
export interface StandbyPage {
	edition: number;
	json: string;
	components: string[];
}

export interface Written {
	/** The picture for shared links, by path in the published folder. */
	card?: string;
	/** Undefined when only the next build can tell what is wrong. */
	warnings?: Diagnostic[];
}

export type WorkerRequest =
	| { type: "prepare"; config: WorkerConfig; editions: (string | undefined)[]; links: Editions; page: StandbyPage }
	| { type: "init"; config: WorkerConfig; editions?: (string | undefined)[]; links: Editions; profile?: boolean }
	| { type: "edition"; index: number; edition: string }
	| { type: "links"; links: Editions }
	| { type: "render"; id: number; edition: number; pages: string[]; write?: boolean };

export type WorkerResponse =
	| { type: "ready"; millis: number; problems: Diagnostic[] }
	| { type: "error"; id?: number; problem: Diagnostic }
	| { type: "rendered"; id: number; html: string[]; renderMillis: number; problems: Diagnostic[]; cards: Map<string, string>; written: Written[]; lists: Map<string, string>; components: string[]; profile?: Profile };

installJsxPlugin();

let profiler: Profiler | undefined;
const renderers: (Renderer | undefined)[] = [];
let links = editionLinks({ versions: [], list: [] });
/** Whether there is work waiting, which stops the preparation. */
let isNeeded = false;
let start: ((index: number, edition: RenderEdition) => void) | undefined;
interface Prepared {
	edition: RenderEdition;
	/** Has only the default components. */
	renderer?: Renderer;
}

/** What this worker got before it was needed. */
const prepared: Prepared[] = [];
let root = "";
/** Whole lists of large sidebars that were made since the last answer. In a build they are written already, so only their names. */
const lists = new Map<string, string>();

function reply(message: WorkerResponse): void {
	self.postMessage(message);
}

/** Most sites have no diagrams, so the code that draws them waits for a page that does. */
async function loadDiagrams(pages: string[]): Promise<void> {
	if (pages.some((json) => json.includes('"name":"Diagram"'))) {
		await (await import("./diagram-engine")).prepareDiagrams(root);
	}
}

const parse = (json: string) => JSON.parse(json) as RenderEdition;
/** Lets waiting messages in first. */
const isStillEarly = async () => {
	await new Promise((resolve) => setImmediate(resolve));
	return !isNeeded;
};
/** Dev serves the list of a large sidebar from memory. */
const keepList = (config: WorkerConfig) => (html: string) => {
	const name = hashedName("sidebar", ".html", html);
	lists.set(name, html);
	return `${config.base}${name}`;
};
const linksOf = (index: number) => (route: string) => links(index, route);

async function prepare({ config, editions, page }: Extract<WorkerRequest, { type: "prepare" }>): Promise<void> {
	for (const [index, json] of editions.entries()) {
		if (json) {
			prepared[index] = { edition: parse(json) };
		}
	}
	const shown = prepared[page.edition];
	if (!shown) {
		return;
	}
	root = config.root;
	try {
		await loadDiagrams([page.json]);
		const registry = await defaultRegistry(config, page.components, isStillEarly);
		if (!(await isStillEarly())) {
			return;
		}
		const renderer = new Renderer(registry, shown.edition, linksOf(page.edition), { publish: keepList(config), isLoose: config.isLoose });
		renderer.renderPage(JSON.parse(page.json) as Page);
		shown.renderer = renderer;
	} catch {
		// The page itself shows what is wrong.
	}
}

async function init({ config, editions, profile }: Extract<WorkerRequest, { type: "init" }>): Promise<void> {
	const started = performance.now();
	root = config.root;
	const loaded = await loadRegistry(config);
	profiler = profile ? new (await import("./profile")).Profiler() : undefined;
	const registry = profiler?.watch(loaded) ?? loaded;
	const known: (Prepared | undefined)[] = editions ? editions.map((json) => (json ? { edition: parse(json) } : undefined)) : prepared;
	const publish = (html: string) => {
		const name = hashedName("sidebar", ".html", html);
		mkdirSync(join(config.out, HASHED), { recursive: true });
		writeFileSync(join(config.out, name), html);
		lists.set(name, "");
		return `${config.base}${name}`;
	};
	const add = (index: number, edition: RenderEdition, before?: Renderer) => {
		const extra = edition.writer ? { writer: openPageWriter(edition.writer.id), publish } : { publish: keepList(config) };
		renderers[index] = new Renderer(registry, edition, linksOf(index), { ...extra, before, isLoose: config.isLoose });
	};
	start = add;
	for (const [index, item] of known.entries()) {
		if (item) {
			add(index, item.edition, item.renderer);
		}
	}
	reply({ type: "ready", millis: performance.now() - started, problems: registry.problems });
	if (known.length === 0) {
		isNeeded = false;
		await defaultRegistry(config, [], isStillEarly);
	}
}

async function render({ id, edition, pages, write }: Extract<WorkerRequest, { type: "render" }>): Promise<void> {
	const renderer = renderers[edition];
	if (!renderer) {
		throw new Error("worker used before init");
	}
	await loadDiagrams(pages);
	const started = performance.now();
	const html: string[] = [];
	const written: Written[] = [];
	for (const json of pages) {
		const page = JSON.parse(json) as Page;
		if (write) {
			profiler ? profiler.page(page.source, () => renderer.writePage(page)) : renderer.writePage(page);
			written.push({ card: renderer.cardPath(page), warnings: renderer.newWarnings() });
			continue;
		}
		html.push(renderer.renderPage(page));
	}
	const renderMillis = performance.now() - started;
	const components = [...usedDefaults];
	reply({ type: "rendered", id, html, renderMillis, problems: renderer.takeProblems(), cards: renderer.takeCards(), written, lists, components, profile: profiler?.result });
	lists.clear();
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
	const message = event.data;
	try {
		if (message.type === "prepare") {
			links = editionLinks(message.links);
			await prepare(message);
			return;
		}
		if (message.type === "init") {
			isNeeded = true;
			links = editionLinks(message.links);
			await init(message);
			return;
		}
		if (message.type === "edition") {
			isNeeded = true;
			const edition = parse(message.edition);
			prepared[message.index] = { edition };
			start?.(message.index, edition);
			return;
		}
		if (message.type === "links") {
			links = editionLinks(message.links);
			return;
		}
		await render(message);
	} catch (error) {
		const id = message.type === "render" ? message.id : undefined;
		reply({ type: "error", id, problem: errorDiagnostic(error, "render/failed") });
	}
};
