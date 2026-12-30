import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type PageParts, createPageWriter, openPageWriter } from "../../packages/pancakemd/src/native";

const PARTS: PageParts = {
	files: [{ triggers: ["pc-tabs"], tag: "<script tabs>", style: "<style tabs>" }],
	styles: "<style all>",
	link: "<link>",
	sidebar: "<!--sidebar-->",
};
const folder = () => mkdtempSync(join(tmpdir(), "pancakemd-writer-"));

test("a page gets its files and sidebar, and is on the disk after finish", async () => {
	const out = folder();
	const writer = createPageWriter(out, PARTS);
	const html = '<head><link></head><p class="pc-tabs">é<!--sidebar-->';
	const sidebar = [Buffer.from("<nav>"), Buffer.from("…</nav>")];
	const finished = '<!doctype html><head><style all><style tabs><script tabs></head><p class="pc-tabs">é<nav>…</nav>';
	openPageWriter(writer.id).write("a/b/index.html", html, sidebar);
	await writer.finish();
	expect(readFileSync(join(out, "a/b/index.html"), "utf8")).toBe(finished);
	expect(writer.text(html, sidebar)).toBe(finished);
	expect(() => openPageWriter(writer.id)).toThrow("closed");
});

test("a page that cannot be written fails the build, and the others are written", async () => {
	const out = folder();
	writeFileSync(join(out, "taken"), "");
	const writer = createPageWriter(out, PARTS);
	writer.write("taken/index.html", "a", []);
	for (let i = 0; i < 100; i++) {
		writer.write(`${i}/index.html`, "b", []);
	}
	await expect(writer.finish()).rejects.toThrow("taken");
	expect(existsSync(join(out, "99/index.html"))).toBe(true);
});

test("a text for every page is kept once for all threads, and brings its files", async () => {
	const writer = createPageWriter(folder(), PARTS);
	const mark = writer.share('<b class="pc-tabs">⌘</b>');
	expect(openPageWriter(writer.id).share('<b class="pc-tabs">⌘</b>')).toBe(mark);
	expect(writer.share("<i>")).not.toBe(mark);
	expect(writer.fill(`<p>${mark}`)).toBe('<p><b class="pc-tabs">⌘</b>');
	expect(writer.text(`<head></head>${mark}`, [])).toBe('<!doctype html><head><script tabs><style all><style tabs></head><b class="pc-tabs">⌘</b>');
	await writer.finish();
});
