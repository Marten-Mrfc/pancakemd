import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type ResolvedConfig, workerConfig } from "./config";
import { type Diagnostic, ProblemError, uniqueDiagnostics } from "./diagnostics";
import { CODE, isCompiled } from "./package-dir";
import type { Profile } from "./profile";
import type { Editions } from "./versions/links";
import type { StandbyPage, WorkerRequest, WorkerResponse } from "./worker";

type Rendered = Extract<WorkerResponse, { type: "rendered" }>;

interface Pending {
	resolve: (value: Rendered) => void;
	reject: (error: Error) => void;
}

const WORKER = globalThis.pancakemdWorker ?? pathToFileURL(join(CODE, isCompiled ? "worker.js" : "worker.ts")).href;

const BATCH = 32;
/** With a second batch waiting, a worker goes on while this thread is busy. */
const BATCHES_AHEAD = 2;

interface PageSource {
	count: number;
	/** Pages as JSON, as from `slice`. */
	take: (from: number, to: number) => string[];
	/** Gets the pictures for shared links as soon as their pages are rendered. */
	onCards: (cards: Map<string, string>) => void;
	/** A page that comes out the same next time if nothing changes, with the path of its picture for shared links and its warnings. */
	onSettled: (place: number, card: string | undefined, warnings: Diagnostic[]) => void;
}

/** In the JSON of a page with a code block that shows types. */
const HAS_TYPES = '"hiddenCode":"';

interface Taken {
	json: string;
	place: number;
}

const hasTypes = (json: string) => json.includes(HAS_TYPES);

class RenderWorker {
	private worker = new Worker(WORKER);
	private pending = new Map<number, Pending>();
	private nextId = 0;
	private ready: Promise<Diagnostic[]>;
	private root = "";

	constructor() {
		this.ready = new Promise((resolve, reject) => {
			this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
				const message = event.data;
				if (message.type === "ready") {
					resolve(message.problems);
					return;
				}
				if (message.type === "error") {
					const error = new ProblemError([message.problem]);
					if (message.id === undefined) {
						reject(error);
						return;
					}
					this.pending.get(message.id)?.reject(error);
					this.pending.delete(message.id);
					return;
				}
				this.pending.get(message.id)?.resolve(message);
				this.pending.delete(message.id);
			};
		});
	}

	/** Loads the components. Resolves to the ones that could not be loaded. */
	init(config: ResolvedConfig, editions: (string | undefined)[] | undefined, links: Editions, profile?: boolean): Promise<Diagnostic[]> {
		this.root = config.root;
		this.send({ type: "init", config: workerConfig(config), editions, links, profile });
		return this.ready;
	}

	send(message: WorkerRequest): void {
		this.worker.postMessage(message);
	}

	async render(edition: number, pages: string[], write?: boolean): Promise<Rendered> {
		if (!pages.some(hasTypes)) {
			return this.request(edition, pages, write);
		}
		const { addTypes } = await import("./code-types");
		const typed = await addTypes(pages, this.root);
		const rendered = await this.request(edition, typed.pages, write);
		return { ...rendered, problems: [...typed.problems, ...rendered.problems] };
	}

	private async request(edition: number, pages: string[], write?: boolean): Promise<Rendered> {
		await this.ready;
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			this.send({ type: "render", id, edition, pages, write });
		});
	}

	terminate(): void {
		this.worker.terminate();
	}
}

export interface PoolResult {
	html: string[];
	renderMillis: number;
	problems: Diagnostic[];
	/** Pictures for shared links as SVG, by path in the published folder. */
	cards: Map<string, string>;
	/** Whole lists of large sidebars, by path in the published folder. Only in dev. */
	lists: Map<string, string>;
	/** Files of the default components that were used so far. */
	components: string[];
	/** One for each worker, with everything it rendered so far. */
	profiles: Profile[];
}

function together(results: Rendered[]): PoolResult {
	return {
		html: results.flatMap((r) => r.html),
		renderMillis: Math.max(...results.map((r) => r.renderMillis)),
		cards: new Map(results.flatMap((r) => [...r.cards])),
		lists: new Map(results.flatMap((r) => [...r.lists])),
		components: [...new Set(results.flatMap((r) => r.components))],
		problems: uniqueDiagnostics(results.flatMap((r) => r.problems)),
		profiles: results.flatMap((r) => r.profile ?? []),
	};
}

export class RenderPool {
	private rendering = new Set<Promise<unknown>>();

	private constructor(
		private workers: RenderWorker[],
		/** Components that could not be loaded. The default takes their place, if there is one. */
		readonly problems: Diagnostic[],
	) {}

	/** Without editions the workers can start while pages are still parsed. Call `setEdition` before rendering then. */
	static create(
		size: number,
		config: ResolvedConfig,
		editions: (string | undefined)[],
		links: Editions,
		profile?: boolean,
	): Promise<RenderPool> {
		return RenderPool.of(Array.from({ length: Math.max(1, size) }, () => new RenderWorker()), config, editions, links, profile);
	}

	/** Without editions the workers use the ones they were prepared with. */
	static async of(
		workers: RenderWorker[],
		config: ResolvedConfig,
		editions: (string | undefined)[] | undefined,
		links: Editions,
		profile?: boolean,
	): Promise<RenderPool> {
		const [problems = []] = await Promise.all(workers.map((worker) => worker.init(config, editions, links, profile)));
		return new RenderPool(workers, problems);
	}

	get size(): number {
		return this.workers.length;
	}

	/** Adds workers, which join as soon as they have loaded the components. Call it before `setLinks` and `setEdition`. */
	grow(size: number, config: ResolvedConfig, links: Editions, profile?: boolean): void {
		while (this.workers.length < size) {
			const worker = new RenderWorker();
			worker.init(config, undefined, links, profile).catch(() => {});
			this.workers.push(worker);
		}
	}

	setEdition(index: number, edition: string): void {
		for (const worker of this.workers) {
			worker.send({ type: "edition", index, edition });
		}
	}

	setLinks(links: Editions): void {
		for (const worker of this.workers) {
			worker.send({ type: "links", links });
		}
	}

	render(edition: number, pages: string[]): Promise<PoolResult> {
		const result = this.renderChunks(edition, pages);
		const settled = result.catch(() => {}).finally(() => this.rendering.delete(settled));
		this.rendering.add(settled);
		return result;
	}

	/** Writes pages through the page writer of the edition. Gives each worker a few at a time, so that they finish together and no page waits in memory for long. */
	async renderAll(edition: number, { count, take, onCards, onSettled }: PageSource): Promise<PoolResult> {
		/** Two for each batch, so that problems come in the order of the pages. */
		const results: Rendered[] = [];
		let next = 0;
		const write = async (worker: RenderWorker, pages: Taken[], at: number) => {
			const rendered = await worker.render(edition, pages.map(({ json }) => json), true);
			onCards(rendered.cards);
			results[at] = rendered;
			return rendered.written;
		};
		const feed = async (worker: RenderWorker) => {
			let typing: Promise<unknown> | undefined;
			while (next < count) {
				const from = next;
				const at = (from / BATCH) * 2;
				next += BATCH;
				const taken = take(from, next).map((json, i): Taken => ({ json, place: from + i }));
				const pages = taken.filter(({ json }) => !hasTypes(json));
				if (pages.length < taken.length) {
					// TypeScript takes a while, and the other pages do not wait for it.
					await typing;
					typing = write(worker, taken.filter(({ json }) => hasTypes(json)), at);
					typing.catch(() => {});
				}
				const written = await write(worker, pages, at + 1);
				for (const [i, { card, warnings }] of written.entries()) {
					if (warnings) {
						onSettled((pages[i] as Taken).place, card, warnings);
					}
				}
			}
			await typing;
		};
		await Promise.all(this.workers.flatMap((worker) => Array.from({ length: BATCHES_AHEAD }, () => feed(worker))));
		return together(Object.values(results));
	}

	private async renderChunks(edition: number, pages: string[]): Promise<PoolResult> {
		const chunks = this.workers.map((): string[] => []);
		pages.forEach((page, i) => chunks[i % chunks.length]?.push(page));
		return together(await Promise.all(this.workers.map((worker, i) => worker.render(edition, chunks[i] ?? []))));
	}

	/** Stops the workers once the renders they are busy with are done. */
	async retire(): Promise<void> {
		await Promise.all(this.rendering);
		this.terminate();
	}

	terminate(): void {
		for (const worker of this.workers) {
			worker.terminate();
		}
	}
}

/** What a page needs besides the user's components, and the page itself. */
export interface StandbySite {
	editions: (string | undefined)[];
	links: Editions;
	page: StandbyPage;
}

/**
 * Keeps a worker with the default components and the navigation, so that a component edit does not wait for those. It
 * renders a page once without the user's components, which it only reads when it gets to work.
 */
export class StandbyWorker {
	private worker: RenderWorker | undefined;
	private stopped = false;

	/** Whether it is worth calling `prepare`. */
	get isMissing(): boolean {
		return !this.stopped && !this.worker;
	}

	prepare(config: ResolvedConfig, site: StandbySite): void {
		if (this.isMissing) {
			this.worker = new RenderWorker();
			this.worker.send({ type: "prepare", config: workerConfig(config), ...site });
		}
	}

	setEdition(index: number, edition: string): void {
		this.worker?.send({ type: "edition", index, edition });
	}

	/** Needed when a default component or an icon changed. */
	discard(): void {
		this.worker?.terminate();
		this.worker = undefined;
	}

	/** A pool of one worker, which reads all of the user's component files again. */
	createPool(config: ResolvedConfig, editions: (string | undefined)[], links: Editions): Promise<RenderPool> {
		const prepared = this.worker;
		this.worker = undefined;
		return RenderPool.of([prepared ?? new RenderWorker()], config, prepared ? undefined : editions, links);
	}

	stop(): void {
		this.stopped = true;
		this.discard();
	}
}
