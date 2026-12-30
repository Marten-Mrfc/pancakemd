import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ResolvedConfig } from "../config";
import type { Diagnostic } from "../types";

export interface ExternalLink {
	url: string;
	/** Pages that have it. */
	pages: string[];
}

/** "gone" is certain, "unsure" means that the website did not give a useful answer to a program. */
type Outcome = { state: "ok" | "gone" | "unsure"; reason?: string };

const TOTAL_AT_ONCE = 16;
const PER_HOST_AT_ONCE = 2;
const TIMEOUT = 15_000;
const REMEMBER = 24 * 60 * 60 * 1000;
/** Names that are reserved for examples and never have a website. */
const NOT_REAL = /(^|\.)(example\.(com|org|net)|example|test|invalid|localhost)$|^\d+\.\d+\.\d+\.\d+$|^\[/;

export async function checkExternalLinks(
	links: Map<string, ExternalLink>,
	config: ResolvedConfig,
	onProgress: (done: number) => void,
): Promise<{ problems: Diagnostic[]; unsure: number }> {
	const cacheFile = join(config.root, "node_modules/.cache/pancakemd/links.json");
	const known: Record<string, number> = await Bun.file(cacheFile).json().catch(() => ({}));
	const now = Date.now();
	const isFresh = (url: string) => now - (known[url] ?? 0) < REMEMBER;
	const byHost = Map.groupBy([...links.values()], ({ url }) => URL.parse(url)?.hostname ?? "");
	const queues = [...byHost].flatMap(([host, list]) => split(list, PER_HOST_AT_ONCE).map((part) => ({ host, list: part })));
	const problems: Diagnostic[] = [];
	let unsure = 0;
	let done = 0;

	const work = async () => {
		for (let queue = queues.shift(); queue; queue = queues.shift()) {
			for (const link of queue.list) {
				const outcome = NOT_REAL.test(queue.host) || isFresh(link.url) ? { state: "ok" as const } : await visit(link.url);
				if (outcome.state === "ok" && !NOT_REAL.test(queue.host) && !isFresh(link.url)) {
					known[link.url] = now;
				}
				if (outcome.state === "gone") {
					problems.push(...link.pages.map((page) => brokenLink(link.url, page, outcome)));
				}
				unsure += outcome.state === "unsure" ? 1 : 0;
				onProgress(++done);
			}
		}
	};
	await Promise.all(Array.from({ length: TOTAL_AT_ONCE }, work));
	const fresh = Object.fromEntries(Object.entries(known).filter(([url]) => isFresh(url)));
	mkdirSync(dirname(cacheFile), { recursive: true });
	await Bun.write(cacheFile, JSON.stringify(fresh));
	return { problems, unsure };
}

function brokenLink(url: string, file: string, { reason }: Outcome): Diagnostic {
	return { level: "warning", code: "link/external", message: `${url} ${reason}`, file, near: url };
}

async function visit(url: string): Promise<Outcome> {
	const first = await request(url, "HEAD");
	return first.state === "ok" ? first : request(url, "GET");
}

async function request(url: string, method: string): Promise<Outcome> {
	try {
		const response = await fetch(url, {
			method,
			redirect: "follow",
			signal: AbortSignal.timeout(TIMEOUT),
			headers: { "user-agent": "pancakemd-link-check", accept: "text/html,*/*" },
		});
		await response.body?.cancel();
		if (response.ok) {
			return { state: "ok" };
		}
		const isGone = response.status === 404 || response.status === 410;
		return { state: isGone ? "gone" : "unsure", reason: `answers ${response.status}` };
	} catch (error) {
		const code = (error as { code?: string }).code ?? "";
		return /ENOTFOUND|DNS|FailedToOpenSocket/i.test(code) ? { state: "gone", reason: "has no website behind it" } : { state: "unsure" };
	}
}

function split<T>(list: T[], parts: number): T[][] {
	return Array.from({ length: Math.min(parts, list.length) }, (_, i) => list.filter((_item, j) => j % parts === i));
}
