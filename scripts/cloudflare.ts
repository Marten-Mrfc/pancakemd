#!/usr/bin/env bun
/**
 * Two things Cloudflare needs in a built site.
 *
 * It forwards `/page` to `/page/` for the time being (307), so every page gets a lasting redirect (301).
 * A rule there gives who asks for Markdown `/page.md` in place of `/page/`, so the copy of a folder's own page gets that name too.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LIMIT = 2000;
const out = process.argv[2] ?? "docs/dist";
const file = join(out, "_redirects");
const own = existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
const pages = [...new Bun.Glob("*/**/index.html").scanSync(out)]
	.map((page) => `/${page.replaceAll("\\", "/").slice(0, -"/index.html".length)}`)
	.sort();
const lines = [...own, ...pages.map((page) => `${encodeURI(page)} ${encodeURI(page)}/ 301`)];
if (lines.length > LIMIT) {
	throw new Error(`${lines.length} redirects, and Cloudflare reads ${LIMIT}`);
}
writeFileSync(file, `${lines.join("\n")}\n`);
console.log(`${pages.length} pages in ${file}`);
for (const page of pages) {
	const copy = join(out, `${page}.md`);
	const own = join(out, page, "index.md");
	if (existsSync(own) && !existsSync(copy)) {
		copyFileSync(own, copy);
	}
}
