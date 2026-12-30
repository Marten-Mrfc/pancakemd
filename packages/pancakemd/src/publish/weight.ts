import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { bar, color, heading, plural, terminalWidth } from "../log";

/** Bytes a browser downloads for one page. Text is counted compressed. */
export interface PageWeight {
	/** Address of the page, such as "/guide/start/". */
	route: string;
	html: number;
	css: number;
	js: number;
	images: number;
	total: number;
}

const KB = 1000;
const SHOWN = 10;
/** Width of a picture in the text column on a large screen, in pixels. */
const COLUMN = 688;
const STYLES = /<style\b[^>]*>([\s\S]*?)<\/style>/g;
const TAGS = /<(link|script|img|source)\b[^>]*>/g;
const IMPORTS = /(?:\bfrom|\bimport)\s*["'](\.[^"']+\.js)["']/g;

/** Weighs every page of a build, the heaviest first. Files of other websites are not counted. */
export function weighPages(out: string, base: string): PageWeight[] {
	const sizes = new Map<string, number>();
	const sizeOf = (path: string, compress: boolean): number => {
		let size = sizes.get(path);
		if (size === undefined) {
			const file = join(out, path);
			size = !existsSync(file) ? 0 : compress ? Bun.gzipSync(readFileSync(file)).length : statSync(file).size;
			sizes.set(path, size);
		}
		return size;
	};
	const sum = (paths: Iterable<string>, compress: boolean) => [...paths].reduce((total, path) => total + sizeOf(path, compress), 0);

	const pages = [...new Bun.Glob("**/*.html").scanSync(out)].map((name) => {
		const file = name.replaceAll("\\", "/");
		const html = readFileSync(join(out, file), "utf8");
		const local = (url: string) => localPath(url, file, base);
		const styles = new Set<string>();
		const scripts = new Set<string>();
		const pictures = new Set<string>();
		for (const [tag, name] of html.matchAll(TAGS)) {
			const path = local(attribute(tag, name === "link" ? "href" : "src") ?? "");
			if (name === "link" && path && /\brel="?stylesheet/.test(tag)) {
				styles.add(path);
			} else if (name === "script" && path) {
				addScript(out, path, scripts);
			} else if (name === "img" || (name === "source" && attribute(tag, "srcset"))) {
				const picture = local(fitting(attribute(tag, "srcset")) ?? "") ?? path;
				if (picture) {
					pictures.add(picture);
				}
			}
		}
		const whole = Bun.gzipSync(html).length;
		const inline = whole - Bun.gzipSync(html.replace(STYLES, "")).length;
		const parts = { html: whole - inline, css: sum(styles, true) + inline, js: sum(scripts, true), images: sum(pictures, false) };
		const route = `/${file.replace(/(^|\/)index\.html$/, "$1")}`;
		return { route, ...parts, total: parts.html + parts.css + parts.js + parts.images };
	});
	return pages.sort((a, b) => b.total - a.total || a.route.localeCompare(b.route));
}

/** A script with everything it imports at once. What it imports later is not part of the first load. */
function addScript(out: string, path: string, found: Set<string>): void {
	const file = join(out, path);
	if (found.has(path) || !existsSync(file)) {
		return;
	}
	found.add(path);
	for (const [, name = ""] of readFileSync(file, "utf8").matchAll(IMPORTS)) {
		addScript(out, posix.join(posix.dirname(path), name), found);
	}
}

function attribute(tag: string, name: string): string | undefined {
	return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

/** The picture of a `srcset` that a browser picks for the text column on a large screen. */
function fitting(srcset: string | undefined): string | undefined {
	const choices = (srcset ?? "")
		.split(/,\s+/)
		.map((choice) => choice.trim().split(/\s+/))
		.map(([url = "", width = ""]) => ({ url, width: Number.parseInt(width, 10) || 0 }))
		.sort((a, b) => a.width - b.width);
	return (choices.find(({ width }) => width >= COLUMN) ?? choices.at(-1))?.url || undefined;
}

/** Path of a file in the output folder, or undefined for a file of another website. */
function localPath(url: string, page: string, base: string): string | undefined {
	const path = url.replace(/[?#].*$/, "");
	if (!path || /^[a-z]+:|^\/\//i.test(path)) {
		return undefined;
	}
	if (path.startsWith("/")) {
		return path.startsWith(base) ? decodeURI(path.slice(base.length)) : undefined;
	}
	return decodeURI(posix.join(posix.dirname(page), path));
}

const BAR_WIDTH = 16;

export function printWeights(pages: PageWeight[], limit?: number): void {
	const over = limit === undefined ? [] : overLimit(pages, limit);
	const shown = pages.slice(0, Math.max(SHOWN, Math.min(over.length, 50)));
	const width = Math.max(...shown.map(({ route }) => route.length), 4);
	const cell = (bytes: number) => (bytes / KB).toFixed(1).padStart(8);
	const heaviest = Math.max(...shown.map(({ total }) => total));
	const barWidth = Math.max(4, Math.min(BAR_WIDTH, terminalWidth() - width - 47));
	heading("Heaviest pages", "in kB, as a browser downloads them on a large screen");
	console.log(color.dim(`    ${"page".padEnd(width)}${["html", "css", "js", "images", "total"].map((name) => name.padStart(8)).join("")}`));
	for (const { route, html, css, js, images, total } of shown) {
		const isOver = limit !== undefined && total > limit * KB;
		const paint = isOver ? color.red : color.accent;
		const parts = color.dim([html, css, js, images].map(cell).join(""));
		console.log(`    ${route.padEnd(width)}${parts}${isOver ? color.red(cell(total)) : color.bold(cell(total))}  ${paint(bar(total / heaviest, barWidth))}`);
	}
	const middle = pages[Math.floor(pages.length / 2)];
	console.log(color.dim(`\n    Half of the ${plural(pages.length, "page")} weigh less than ${((middle?.total ?? 0) / KB).toFixed(1)} kB\n`));
}

export function overLimit(pages: PageWeight[], limit: number): PageWeight[] {
	return pages.filter(({ total }) => total > limit * KB);
}
