import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { overLimit, weighPages } from "../../packages/pancakemd/src/publish/weight";

const out = mkdtempSync(join(tmpdir(), "pancakemd-weight-"));
afterAll(() => rmSync(out, { recursive: true, force: true }));

function write(file: string, content: string): number {
	mkdirSync(dirname(join(out, file)), { recursive: true });
	writeFileSync(join(out, file), content);
	return Bun.gzipSync(content).length;
}

test("a page weighs what a browser downloads for it", () => {
	const css = write("a/style.css", "body { color: red }");
	const entry = write("a/js/client.js", 'import{a}from"./shared.js";import("./later.js");a()');
	const shared = write("a/js/shared.js", 'import"./client.js";export const a=()=>1');
	write("a/js/later.js", "later()".repeat(500));
	write("img/small.webp", "s".repeat(480));
	write("img/middle.webp", "m".repeat(960));
	write("img/large.webp", "l".repeat(1440));
	write("guide/own pic.png", "p".repeat(100));
	const html = write(
		"guide/index.html",
		`<link rel="stylesheet" href="/docs/a/style.css"><link rel="icon" href="/docs/img/large.webp">
		<script type="module" src="/docs/a/js/client.js"></script><script src="https://stats.example/x.js"></script>
		<img src="/docs/img/large.webp" srcset="/docs/img/small.webp 480w, /docs/img/middle.webp 960w, /docs/img/large.webp 1440w">
		<img src="own%20pic.png"><img src="own%20pic.png"><img src="data:image/png;base64,AAAA"><img src="/docs/gone.png">`,
	);
	write("index.html", "<p>Light");
	const styled = write("styled/index.html", `<style data-pc-css="style">${"a{color:red}b{top:1px}".repeat(9)}</style><p>Text`);

	const [heavy, middle, light] = weighPages(out, "/docs/");
	expect(middle?.total).toBe(styled);
	expect(middle?.css).toBeGreaterThan(20);
	expect(heavy).toEqual({ route: "/guide/", html, css, js: entry + shared, images: 1060, total: html + css + entry + shared + 1060 });
	expect(light?.route).toBe("/");
	expect(overLimit([heavy, light].flatMap((page) => page ?? []), 1).map(({ route }) => route)).toEqual(["/guide/"]);
});
