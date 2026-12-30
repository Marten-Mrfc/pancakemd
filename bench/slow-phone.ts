import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createSecureServer } from "node:http2";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";
import type { Browser, BrowserContextOptions, Page } from "@playwright/test";

const PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const NETWORK = { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 94_000 };
const SLOWER = 6;
const TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".css": "text/css",
	".js": "text/javascript",
	".json": "application/json",
	".svg": "image/svg+xml",
	".webp": "image/webp",
	".png": "image/png",
	".md": "text/markdown",
};
const COMPRESSED = new Set([".html", ".css", ".js", ".json", ".svg", ".md"]);

export interface Load {
	/** Milliseconds until the first text is there. */
	paint: number;
	/** Milliseconds until the largest part of the first screen is there. */
	largest: number;
	/** Milliseconds until every script has run. */
	ready: number;
	/** Milliseconds in which a tap would have to wait. */
	blocked: number;
	shift: number;
	requests: number;
	kilobytes: number;
	elements: number;
}

/** A host as readers meet it: HTTP/2, compressed, and as on GitHub Pages every file stays in the cache for ten minutes. */
export async function serve(folder: string): Promise<{ url: string; close(): void }> {
	const temp = mkdtempSync(join(tmpdir(), "pancakemd-reader-"));
	const [key, cert] = [join(temp, "key.pem"), join(temp, "cert.pem")];
	const made = Bun.spawnSync(
		["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2"].concat(
			["-subj", "/CN=localhost", "-keyout", key, "-out", cert],
		),
	);
	if (made.exitCode !== 0) {
		throw new Error(`openssl could not make a certificate:\n${made.stderr}`);
	}
	const files = new Map<string, { content: Buffer; tag: string }>();
	const server = createSecureServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
		const path = normalize(decodeURIComponent((request.url ?? "/").split("?")[0] ?? "/"));
		const asked = join(folder, path.endsWith("/") ? `${path}index.html` : path);
		const file = extname(asked) ? asked : `${asked}.html`;
		const extension = extname(file);
		let known = files.get(file);
		if (!known) {
			if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
				response.writeHead(404).end();
				return;
			}
			const content = COMPRESSED.has(extension) ? gzipSync(readFileSync(file)) : readFileSync(file);
			known = { content, tag: `"${Bun.hash(content).toString(36)}"` };
			files.set(file, known);
		}
		const caching = { "cache-control": "max-age=600", etag: known.tag };
		if (request.headers["if-none-match"] === known.tag) {
			response.writeHead(304, caching).end();
			return;
		}
		response.writeHead(200, {
			"content-type": TYPES[extension] ?? "application/octet-stream",
			...caching,
			...(COMPRESSED.has(extension) ? { "content-encoding": "gzip" } : {}),
		});
		response.end(known.content);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	rmSync(temp, { recursive: true });
	const address = server.address();
	return { url: `https://localhost:${typeof address === "object" ? address?.port : ""}`, close: () => server.close() };
}

export async function slowPage(browser: Browser, device: BrowserContextOptions = PHONE): Promise<Page> {
	const context = await browser.newContext({ ...device, ignoreHTTPSErrors: true });
	const page = await context.newPage();
	const session = await context.newCDPSession(page);
	await session.send("Network.enable");
	await session.send("Network.emulateNetworkConditions", NETWORK);
	await session.send("Emulation.setCPUThrottlingRate", { rate: SLOWER });
	return page;
}

function observe(): void {
	const seen = { paint: 0, largest: 0, blocked: 0, shift: 0 };
	Object.assign(window, { seen });
	const on = (type: string, add: (entry: PerformanceEntry & { value?: number }) => void) =>
		new PerformanceObserver((list) => list.getEntries().forEach(add)).observe({ type, buffered: true });
	on("paint", ({ name, startTime }) => name === "first-contentful-paint" && (seen.paint = startTime));
	on("largest-contentful-paint", ({ startTime }) => (seen.largest = startTime));
	on("longtask", ({ duration }) => (seen.blocked += duration - 50));
	on("layout-shift", ({ value = 0 }) => (seen.shift += value));
}

export async function load(browser: Browser, url: string): Promise<Load> {
	const page = await slowPage(browser);
	await page.addInitScript(observe);
	const response = await page.goto(url, { waitUntil: "networkidle" });
	if (!response?.ok()) {
		throw new Error(`${new URL(url).pathname} is not in the build folder`);
	}
	const result = await page.evaluate(() => {
		const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
		const files = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
		const bytes = [navigation, ...files].reduce((sum, entry) => sum + (entry?.transferSize ?? 0), 0);
		return {
			...(window as unknown as { seen: Pick<Load, "paint" | "largest" | "blocked" | "shift"> }).seen,
			ready: navigation?.domContentLoadedEventEnd ?? 0,
			requests: files.length + 1,
			kilobytes: bytes / 1000,
			elements: document.querySelectorAll("*").length,
		};
	});
	await page.context().close();
	return result;
}
