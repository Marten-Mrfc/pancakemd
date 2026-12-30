import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPageCache } from "../../packages/pancakemd/src/native";

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "pancakemd-remove-"));
	mkdirSync(join(dir, "kept"));
	writeFileSync(join(dir, "kept/file"), "");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const empty = (out: string) => createPageCache(out).sweep();

test("removes nested folders, and links without what they point to", async () => {
	const out = join(dir, "out");
	mkdirSync(join(out, "a/b"), { recursive: true });
	writeFileSync(join(out, "a/b/page.html"), "");
	symlinkSync(join(dir, "kept"), join(out, "a/link"));
	await empty(out);
	expect(readdirSync(out)).toEqual([]);
	expect(existsSync(join(dir, "kept/file"))).toBe(true);
});

test("removes an output folder that is a link, not its target", async () => {
	const link = join(dir, "out");
	symlinkSync(join(dir, "kept"), link);
	await empty(link);
	expect(existsSync(link)).toBe(false);
	expect(existsSync(join(dir, "kept/file"))).toBe(true);
});

test("a missing folder is fine", async () => {
	expect(await empty(join(dir, "missing"))).toBe(0);
});
