import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";

/**
 * Serves packages from this computer, so that an install does not depend on how busy the internet is:
 * bun bench/compare/registry.ts <folder>. What it does not have yet comes from npm or PyPI once, and stays in <folder>.
 * Files in <folder>/own are packages that are not on npm. One port answers at once. The other acts as a home connection:
 * every answer comes 50 ms later, and all of them share 200 Mbit/s.
 */
export const FAST = 4631;
export const SLOW = 4632;
const LATENCY = 50;
const BYTES_PER_MS = 25_000;
const PIECE = 64 * 1024;
const NPM = "https://registry.npmjs.org";
const PYPI = "https://pypi.org";
const PYTHON_FILES = "https://files.pythonhosted.org";

const folder = process.argv[2] ?? ".";
const memory = new Map<string, Uint8Array<ArrayBuffer>>();

async function kept(key: string, url: string, headers: Record<string, string> = {}): Promise<Uint8Array<ArrayBuffer>> {
	const known = memory.get(key);
	if (known) {
		return known;
	}
	const file = join(folder, "kept", key);
	if (!existsSync(file)) {
		const response = await fetch(url, { headers });
		if (!response.ok) {
			throw new Error(`${response.status} for ${url}`);
		}
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, new Uint8Array(await response.arrayBuffer()));
	}
	const bytes = new Uint8Array(readFileSync(file));
	memory.set(key, bytes);
	return bytes;
}

interface Manifest {
	name: string;
	version: string;
}

/** The packages in <folder>/own, as npm would list them. */
function own(origin: string): Map<string, object> {
	const from = join(folder, "own");
	const lists = new Map<string, object>();
	for (const file of existsSync(from) ? readdirSync(from).filter((name) => name.endsWith(".tgz")) : []) {
		const bytes = readFileSync(join(from, file));
		const text = Bun.spawnSync(["tar", "xzOf", join(from, file), "package/package.json"]).stdout.toString();
		const manifest = JSON.parse(text) as Manifest;
		const integrity = `sha512-${new Bun.CryptoHasher("sha512").update(bytes).digest("base64")}`;
		const version = { ...manifest, dist: { tarball: `${origin}/own/${file}`, integrity } };
		lists.set(manifest.name, { name: manifest.name, "dist-tags": { latest: manifest.version }, versions: { [manifest.version]: version } });
		memory.set(`own/${file}`, new Uint8Array(bytes));
	}
	return lists;
}

const SHORT = "application/vnd.npm.install-v1+json";

async function answer(path: string, accept: string, origin: string, lists: Map<string, object>): Promise<Response> {
	const known = memory.get(path);
	if (known && path.startsWith("own/")) {
		return new Response(known);
	}
	if (path.startsWith("simple/")) {
		const page = await kept(`${path.replace(/\/$/, "")}.html`, `${PYPI}/${path}`);
		const text = new TextDecoder().decode(page).replaceAll(PYTHON_FILES, `${origin}/python`);
		return new Response(text, { headers: { "content-type": "text/html" } });
	}
	if (path.startsWith("python/")) {
		return new Response(await kept(path, `${PYTHON_FILES}/${path.slice("python/".length)}`));
	}
	if (path.includes("/-/")) {
		return new Response(await kept(`npm/${path}`, `${NPM}/${path}`));
	}
	const list = lists.get(path);
	if (list) {
		return Response.json(list);
	}
	// npm asks for the long list when it needs more, such as which C library a package is for.
	const type = accept.includes(SHORT) ? SHORT : "application/json";
	const text = await kept(`npm/${path}/${type === SHORT ? "short" : "long"}.json`, `${NPM}/${path.replace("/", "%2f")}`, { accept: type });
	return new Response(new TextDecoder().decode(text).replaceAll(NPM, origin), { headers: { "content-type": type } });
}

const compressed = new Map<string, Uint8Array<ArrayBuffer>>();

/** npm and PyPI send their lists compressed. Without that, a tool with many packages would look slower than it is. */
async function compress(key: string, response: Response): Promise<Response> {
	const type = response.headers.get("content-type") ?? "";
	if (!response.ok || !/json|html/.test(type)) {
		return response;
	}
	const known = compressed.get(key) ?? new Uint8Array(gzipSync(new Uint8Array(await response.arrayBuffer())));
	compressed.set(key, known);
	return new Response(known, { headers: { "content-type": type, "content-encoding": "gzip", vary: "accept, accept-encoding" } });
}

/** When the line is free again, in milliseconds. All answers wait for each other here. */
let free = 0;

async function slowly(response: Response): Promise<Response> {
	const bytes = new Uint8Array(await response.arrayBuffer());
	await Bun.sleep(LATENCY);
	let at = 0;
	const body = new ReadableStream<Uint8Array>({
		async pull(controller) {
			const piece = bytes.subarray(at, at + PIECE);
			at += PIECE;
			free = Math.max(free, performance.now()) + piece.length / BYTES_PER_MS;
			const wait = free - performance.now();
			// Timers are not finer than this.
			if (wait > 2) {
				await Bun.sleep(wait);
			}
			controller.enqueue(piece);
			if (at >= bytes.length) {
				controller.close();
			}
		},
	});
	return new Response(body, { headers: { ...Object.fromEntries(response.headers), "content-length": `${bytes.length}` } });
}

function serve(port: number, slow: boolean): void {
	const origin = `http://localhost:${port}`;
	const lists = own(origin);
	Bun.serve({
		port,
		hostname: "localhost",
		idleTimeout: 120,
		async fetch(request) {
			const path = decodeURIComponent(new URL(request.url).pathname.slice(1));
			const accept = request.headers.get("accept") ?? "";
			const plain = await answer(path, accept, origin, lists).catch((error: Error) => new Response(error.message, { status: 404 }));
			const gzip = request.headers.get("accept-encoding")?.includes("gzip");
			const response = gzip ? await compress(`${origin}/${path} ${accept.includes(SHORT)}`, plain) : plain;
			return slow && response.ok ? slowly(response) : response;
		},
	});
}

if (import.meta.main) {
	serve(FAST, false);
	serve(SLOW, true);
	console.log("ready");
}
