import type { Dialect } from "./types";

/** Tools that make other heading ids than PancakeMD does. Docusaurus and Starlight make the same. */
const SLUGS: Partial<Record<Dialect, { slug: (text: string) => string; again: string }>> = {
	vitepress: { slug: vitepressSlug, again: "-" },
	mkdocs: { slug: pythonSlug, again: "_" },
};

/** Writes the old id behind a heading that would get another one, so links from other sites keep working. */
export function keepAnchors(text: string, dialect: Dialect, restore: (text: string) => string): string {
	const old = SLUGS[dialect];
	if (!old) {
		return text;
	}
	const seen = new Set<string>();
	const seenNow = new Set<string>();
	return text.replace(/^( {0,3}#{1,6}[ \t]+)(\S.*?)[ \t]*$/gm, (line, marks: string, heading: string) => {
		const own = /\{#([^}\s]+)\}$/.exec(heading)?.[1];
		if (own) {
			seen.add(own);
			seenNow.add(own);
			return line;
		}
		const plain = plainText(heading, restore);
		const id = unique(old.slug(plain), old.again, seen);
		const now = unique(pancakemdSlug(plain), "-", seenNow);
		return id === "" || id === now ? line : `${marks}${heading} {#${id}}`;
	});
}

export function pancakemdSlug(text: string): string {
	return text.trim().toLowerCase().replaceAll(/[^\p{L}\p{N} _-]/gu, "").replaceAll(" ", "-");
}

function plainText(heading: string, restore: (text: string) => string): string {
	return heading
		.replace(/<[^>\n]+>/g, "")
		.replace(/:[a-z]+\[[^\]\n]*\](?:\{[^}\n]*\})?/g, "")
		.replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, "")
		.replace(/\[([^\]\n]*)\](?:\([^)\n]*\)|\[[^\]\n]*\])/g, "$1")
		.replace(/\*+|~~/g, "")
		.replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "")
		.replace(/\\([^\w\s])/g, "$1")
		.replace(/\uE100\d+\uE101/g, (code) => restore(code).replace(/^`+ ?| ?`+$/g, ""))
		.replaceAll("&amp;", "&")
		.trim();
}

function unique(id: string, separator: string, seen: Set<string>): string {
	let free = id;
	for (let n = 1; seen.has(free); n++) {
		free = `${id}${separator}${n}`;
	}
	seen.add(free);
	return free;
}

function vitepressSlug(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/[\u0300-\u036F]/g, "")
		.replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.replace(/^(\d)/, "_$1")
		.toLowerCase();
}

function pythonSlug(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/[^\w\s-]/g, "")
		.trim()
		.toLowerCase()
		.replace(/[-\s]+/g, "-");
}
