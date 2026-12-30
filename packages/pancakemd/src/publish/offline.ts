import { readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { PRINT_ROUTE } from "./print";

/** The service worker, at the root of the site so that it covers every page. */
export const WORKER_FILE = "sw.js";

/** What pages load. Text for programs, feeds, films and pictures for shared links stay online. */
const PAGE_FILES = /(^|\/)search\/words\.txt$|\.(html|css|js|json|svg|png|jpe?g|gif|webp|avif|ico|woff2?)$/;
const ONLINE_ONLY = new RegExp(`^(social/|\\.|${WORKER_FILE}$)|(^|/)${PRINT_ROUTE.slice(1)}index\\.html$`);

interface WorkerScope {
	caches: CacheStorage;
	clients: { claim(): Promise<void> };
	skipWaiting(): Promise<void>;
	addEventListener(type: string, listener: (event: WorkerEvent) => void): void;
}

interface WorkerEvent {
	request: Request;
	waitUntil(work: Promise<unknown>): void;
	respondWith(answer: Promise<Response>): void;
}

/** Writes a service worker that keeps every page in the browser of the reader. */
export async function writeOffline(out: string, base: string): Promise<void> {
	const paths = readdirSync(out, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name).slice(out.length + 1).replaceAll(sep, "/"))
		.filter((path) => PAGE_FILES.test(path) && !ONLINE_ONLY.test(path))
		.sort();
	const files: Record<string, string> = {};
	for (const path of paths) {
		const content = await Bun.file(join(out, path)).bytes();
		files[encodeURI(base + path.replace(/(^|\/)index\.html$/, "$1"))] = Bun.hash(content).toString(36);
	}
	await Bun.write(join(out, WORKER_FILE), `(${worker})(self, ${JSON.stringify(base)}, ${JSON.stringify(files)});\n`);
}

/**
 * Runs in the browser, so it can use nothing from outside. The network always comes first and the copy is for when there
 * is none, so nobody reads an old page. Each copy has the hash of its content in its key: after a build, only what
 * changed is loaded again.
 */
function worker(scope: WorkerScope, base: string, files: Record<string, string>) {
	const name = `pancakemd ${base}`;
	const keyOf = (path: string) => `${path}?${files[path]}`;

	const fill = async () => {
		const cache = await scope.caches.open(name);
		const kept = new Set((await cache.keys()).map(({ url }) => url.slice(new URL(url).origin.length)));
		const missing = Object.keys(files).filter((path) => !kept.has(keyOf(path)));
		const next = async (): Promise<void> => {
			const path = missing.pop();
			if (!path) {
				return;
			}
			const response = await fetch(path, { cache: "no-cache" }).catch(() => undefined);
			if (response?.ok && !response.redirected) {
				await cache.put(keyOf(path), response);
			}
			return next();
		};
		await Promise.all(Array.from({ length: 6 }, next));
	};

	const clean = async () => {
		const cache = await scope.caches.open(name);
		const wanted = new Set(Object.keys(files).map(keyOf));
		for (const request of await cache.keys()) {
			if (!wanted.has(request.url.slice(new URL(request.url).origin.length))) {
				await cache.delete(request);
			}
		}
	};

	const answer = async (request: Request, path: string) => {
		try {
			return await fetch(request);
		} catch (error) {
			const copy = await (await scope.caches.open(name)).match(keyOf(path));
			if (copy) {
				return copy;
			}
			throw error;
		}
	};

	scope.addEventListener("install", (event) => event.waitUntil(fill().then(() => scope.skipWaiting())));
	scope.addEventListener("activate", (event) => event.waitUntil(clean().then(() => scope.clients.claim())));
	scope.addEventListener("fetch", (event) => {
		const { origin, pathname } = new URL(event.request.url);
		const path = pathname.replace(/\/index\.html$/, "/");
		const known = path in files ? path : `${path}/`;
		if (event.request.method === "GET" && origin === location.origin && known in files) {
			event.respondWith(answer(event.request, known));
		}
	});
}
