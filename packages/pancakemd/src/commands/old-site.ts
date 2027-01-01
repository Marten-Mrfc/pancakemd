import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ResolvedConfig } from "../config";
import type { LoadedEdition } from "../editions";
import { PUBLIC } from "../publish/names";
import { rootFiles } from "../publish/root-files";
import { nearest } from "../suggest";
import type { Diagnostic, Page } from "../types";

const TIMEOUT = 15_000;
/** A sitemap can be a list of other ones. */
const MOST_FILES = 100;

/** The addresses of a site as it was: from its own sitemap on the web, or from a file with a sitemap or an address on each line. */
export async function readOldSite(from: string): Promise<string[]> {
	if (!/^https?:\/\//.test(from)) {
		if (!existsSync(from)) {
			throw new Error(`There is no file ${from}. Give the address of the old site, or a file with its sitemap or an address on each line`);
		}
		return paths(readFileSync(from, "utf8"), "");
	}
	const start = new URL(from);
	const isFile = /\.(xml|txt)$/.test(start.pathname);
	const folder = isFile ? "" : start.pathname.replace(/\/*$/, "/");
	const robots = isFile ? undefined : await get(new URL("/robots.txt", start).href);
	const named = [...(robots ?? "").matchAll(/^\s*sitemap:\s*(\S+)/gim)].map(([, url = ""]) => url);
	const usual = ["sitemap.xml", "sitemap-index.xml", "sitemap_index.xml"].map((name) => new URL(`${folder}${name}`, start).href);
	const queue = isFile ? [start.href] : [...named, ...usual];
	const found = new Set<string>();
	const seen = new Set<string>();
	while (queue.length > 0 && seen.size < MOST_FILES) {
		const url = queue.shift() ?? "";
		if (seen.has(url) || (found.size > 0 && usual.includes(url))) {
			continue;
		}
		seen.add(url);
		const text = await get(url);
		if (text === undefined || /^\s*<!doctype html/i.test(text)) {
			continue;
		}
		if (/<sitemapindex\b/.test(text)) {
			queue.unshift(...locations(text));
		} else {
			paths(text, folder).forEach((path) => found.add(path));
		}
	}
	if (found.size === 0) {
		throw new Error(`There is no sitemap at ${from}. Save a list of its addresses in a file, one on each line, and give that file`);
	}
	return [...found];
}

async function get(url: string): Promise<string | undefined> {
	const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: { "user-agent": "pancakemd-link-check" } }).catch((error: Error) => {
		throw new Error(`${url} could not be read: ${error.message}`);
	});
	return response.ok ? response.text() : undefined;
}

function locations(text: string): string[] {
	return [...text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/g)].map(([, url = ""]) => url.replaceAll("&amp;", "&"));
}

/** The paths in a sitemap or list, without the folder that the old site was in. */
function paths(text: string, folder: string): string[] {
	const all = /<loc>/.test(text) ? locations(text) : text.split(/\r?\n/).map((line) => line.split(/[,;\t]/)[0]?.trim().replace(/^"|"$/g, "") ?? "");
	return all.flatMap((address) => {
		const path = /^https?:\/\//.test(address) ? URL.parse(address)?.pathname : address.startsWith("/") ? address.replace(/[?#].*$/, "") : undefined;
		if (path === undefined || (folder && !`${path}/`.startsWith(folder))) {
			return [];
		}
		return [decode(folder ? `/${path.slice(folder.length)}` : path)];
	});
}

function decode(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

/** Addresses of the old site that lead nowhere on this one. */
export function lostAddresses(old: string[], config: ResolvedConfig, editions: LoadedEdition[]): Diagnostic[] {
	const routes = new Map(editions.flatMap(({ engine, path }) => engine.routes().map((route): [string, () => string | undefined] => [`${path ? `/${path}` : ""}${route}`, () => (JSON.parse(engine.page(route) ?? "{}") as Partial<Page>).source])));
	const moved = new Set(rootFiles(config, editions).host.redirects.map(({ from }) => from));
	const assets = new Set(editions.flatMap(({ engine }) => engine.assets().map((file) => `/${file.startsWith(PUBLIC) ? file.slice(PUBLIC.length).replace(/^\//, "") : file}`)));
	const patterns = hostPatterns(config);
	const versions = config.versions.map(({ path }) => path).filter(Boolean);
	const wasThere = new Set(old.map(asPage));
	const base = config.base === "/" ? "" : config.base.slice(0, -1);
	const problems: Diagnostic[] = [];
	const html: string[] = [];

	for (const written of new Set(old)) {
		const path = base && `${written}/`.startsWith(`${base}/`) ? written.slice(base.length) || "/" : written;
		const page = asPage(path);
		const isHtml = /\.html?$/.test(path) && !/(^|\/)index\.html?$/.test(path);
		if (isHtml ? moved.has(path) : routes.has(page) || moved.has(page) || assets.has(path)) {
			continue;
		}
		if (versions.some((version) => path.startsWith(`/${version}/`)) || patterns.some((pattern) => pattern.test(path)) || existsSync(join(config.content, PUBLIC, path))) {
			continue;
		}
		if (isHtml && (routes.has(page) || moved.has(page))) {
			html.push(path);
			continue;
		}
		const now = likely(page, [...routes.keys()].filter((route) => !wasThere.has(route)));
		problems.push({
			level: "warning",
			code: "route/lost",
			message: `${path} was on the old site, and leads nowhere now`,
			file: now && routes.get(now)?.(),
			hint: now ? `If this page took its place, add redirectFrom: ${path}` : "Add redirectFrom with this address to the page that took its place",
		});
	}
	if (html.length > 0) {
		const others = html.length > 1 ? ` and ${html.length - 1} more` : "";
		problems.unshift({ level: "warning", code: "route/html", message: `${html[0]}${others} ended in .html on the old site, and lead${html.length > 1 ? "" : "s"} nowhere now`, file: config.file, hint: "Add redirectHtml: true to the config" });
	}
	return problems;
}

function asPage(path: string): string {
	return `${path.replace(/(^|\/)index\.html?$|\.html?$/, "$1").replace(/\/+$/, "")}/`;
}

/** The new page with the same name in another folder, or with nearly the same address. */
function likely(page: string, routes: string[]): string | undefined {
	const name = (route: string) => route.split("/").at(-2);
	const same = routes.filter((route) => name(route) === name(page));
	return same.length === 1 ? same[0] : nearest(page, routes);
}

/** Rules of the writer for the host, such as `/v1/* /:splat`. */
function hostPatterns(config: ResolvedConfig): RegExp[] {
	const file = join(config.content, PUBLIC, "_redirects");
	if (!existsSync(file)) {
		return [];
	}
	return readFileSync(file, "utf8").split("\n").flatMap((line) => {
		const [from = ""] = line.trim().split(/\s+/);
		const path = from.replace(/^https?:\/\/[^/]+/, "");
		return path.startsWith("/") ? [new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*").replace(/:\w+/g, "[^/]+").replace(/\/$/, "")}/?$`)] : [];
	});
}
