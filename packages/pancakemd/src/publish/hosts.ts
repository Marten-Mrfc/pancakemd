import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HASHED, IMAGES } from "./names";
import type { Redirect } from "./redirects";

/** Cloudflare reads at most 2000 plain redirects; pages with a meta refresh cover the rest. */
export const REDIRECT_LINES = 2000;

/** Parts of the search index. Search asks for them with the version of the index in the address, so an old one is never used. */
const SEARCH = ["p/*", "t/*", "words.txt"];

export interface HostOptions {
	base: string;
	redirects: Redirect[];
	markdown: boolean;
	/** False keeps every file out of search engines. */
	searchEngines?: boolean;
	/** Folders with a site of their own, one for each language and version. */
	folders?: string[];
	/** Folders whose own page has its Markdown in `index.md`, such as "" and "guide/". Read from the output. */
	indexes?: string[];
}

interface HeaderRule {
	path: string;
	/** The same path as a regular expression. */
	pattern: string;
	headers: Record<string, string>;
}

export function headerRules({ base, markdown, searchEngines = true, folders = [""] }: Omit<HostOptions, "redirects">): HeaderRule[] {
	const escaped = (path: string) => path.replace(/[.+()[\]]/g, "\\$&");
	const start = escaped(base);
	const lists = folders.flatMap((folder) => [`${folder}llms.txt`, `${folder}llms-full.txt`]);
	const text = (path: string, pattern: string, type: string): HeaderRule => ({
		path: `${base}${path}`,
		pattern: `${start}${pattern}`,
		headers: { "Content-Type": `${type}; charset=utf-8`, "X-Robots-Tag": "noindex" },
	});
	return [
		...[`${HASHED}/*`, `${IMAGES}/*`, ...folders.flatMap((folder) => SEARCH.map((part) => `${folder}search/${part}`))].map((path) => ({
			path: `${base}${path}`,
			pattern: `${start}${escaped(path).replace("*", ".*")}`,
			headers: { "Cache-Control": "public, max-age=31536000, immutable" },
		})),
		...(markdown ? [text("*.md", ".*\\.md", "text/markdown"), ...lists.map((path) => text(path, escaped(path), "text/plain"))] : []),
		...everywhere(base, markdown, searchEngines),
	];
}

/** Tells a client where the list of pages is before it reads any of a response, and a search engine to list nothing if that is asked. */
function everywhere(base: string, markdown: boolean, searchEngines: boolean): HeaderRule[] {
	const headers = {
		...(markdown ? { Link: `<${base}llms.txt>; rel="describedby"; type="text/plain"` } : {}),
		...(searchEngines ? {} : { "X-Robots-Tag": "noindex" }),
	};
	return Object.keys(headers).length > 0 ? [{ path: `${base}*`, pattern: `${base.replace(/[.+()[\]]/g, "\\$&")}.*`, headers }] : [];
}

/** Files that Cloudflare, Netlify and GitHub Pages look for in the published folder. */
export function hostFiles(options: HostOptions): Map<string, string> {
	const headers = headerRules(options).map(
		({ path, headers }) =>
			`${path}\n${Object.entries(headers)
				.map(([name, value]) => `  ${name}: ${value}\n`)
				.join("")}`,
	);
	const lines = options.redirects.flatMap(({ from, to }) => {
		const path = `${options.base}${from.slice(1)}`;
		return path.endsWith("/") ? [`${path} ${to} 301`, `${path.slice(0, -1)} ${to} 301`] : [`${path} ${to} 301`];
	});
	const files = new Map([
		["_headers", headers.join("\n")],
		[".nojekyll", ""],
	]);
	if (lines.length > 0) {
		files.set("_redirects", `${lines.slice(0, REDIRECT_LINES).join("\n")}\n`);
	}
	return files;
}

/** An agent that asks for Markdown at the address of a page gets the copy. Static files alone cannot do this. */
function markdownRoutes({ base, markdown, indexes = [] }: HostOptions, literal: (path: string) => string): object[] {
	if (!markdown) {
		return [];
	}
	const asked = { has: [{ type: "header", key: "accept", value: ".*text/markdown.*" }], headers: { Vary: "Accept" }, check: true };
	const folders = indexes.map(literal).join("|");
	return [
		...(folders ? [{ src: `^${literal(base)}(${folders})$`, dest: `${base}$1index.md`, ...asked }] : []),
		{ src: `^${literal(base)}(.+)/$`, dest: `${base}$1.md`, ...asked },
	];
}

/** Vercel's own output format, so that a project there needs no settings and no vercel.json. */
export function writeVercelOutput(root: string, out: string, options: HostOptions): void {
	const target = join(root, ".vercel/output");
	rmSync(target, { recursive: true, force: true });
	mkdirSync(target, { recursive: true });
	cpSync(out, join(target, "static", options.base), { recursive: true });
	const indexes = options.markdown ? [...new Bun.Glob("**/index.md").scanSync(out)].map((file) => file.replaceAll("\\", "/").slice(0, -"index.md".length)) : [];
	writeFileSync(join(target, "config.json"), JSON.stringify(vercelConfig({ ...options, indexes: indexes.sort() }), null, "\t"));
}

export function vercelConfig(options: HostOptions): object {
	const literal = (path: string) => path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const eitherWay = (path: string) => (encodeURI(path) === path ? literal(path) : `(?:${literal(path)}|${literal(encodeURI(path))})`);
	return {
		version: 3,
		routes: [
			...options.redirects.map(({ from, to }) => ({
				src: `^${eitherWay(`${options.base}${from.slice(1).replace(/\/$/, "")}`)}/?$`,
				status: 301,
				headers: { Location: to },
			})),
			...headerRules(options).map(({ pattern, headers }) => ({ src: `^${pattern}$`, headers, continue: true })),
			...markdownRoutes(options, literal),
			...(options.base === "/" ? [] : [{ src: "^/$", status: 302, headers: { Location: options.base } }]),
			{ src: "^(/(?:[^./]+/)*[^./]+)$", status: 308, headers: { Location: "$1/" } },
			{ handle: "filesystem" },
			{ handle: "error" },
			{ status: 404, src: "^.*$", dest: `${options.base}404.html` },
		],
	};
}
