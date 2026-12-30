import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LookedAt, follower } from "../../packages/pancakemd/src/dev/follow";

const stops: (() => void)[] = [];

afterEach(() => stops.splice(0).forEach((stop) => stop()));

function folder(): string {
	const dir = mkdtempSync(join(tmpdir(), "pancakemd-follow-"));
	mkdirSync(join(dir, "guide"));
	mkdirSync(join(dir, "node_modules"));
	writeFileSync(join(dir, "index.md"), "One");
	writeFileSync(join(dir, "guide/start.md"), "Start");
	stops.push(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}

function looking(dir: string, recursive = true) {
	const seen: string[] = [];
	const files = new LookedAt(dir, recursive, (path, event) => seen.push(`${event} ${path}`), Date.now() + 1000);
	stops.push(() => files.stop());
	const after = async (work: () => void) => {
		await Bun.sleep(100);
		seen.length = 0;
		work();
		await Bun.sleep(400);
		return seen.sort();
	};
	return { files, after };
}

test("finds what came, changed, moved and went without help of the system", async () => {
	const dir = folder();
	const { after } = looking(dir);
	expect(await after(() => writeFileSync(join(dir, "index.md"), "Another"))).toEqual(["change index.md"]);
	expect(await after(() => writeFileSync(join(dir, "guide/two.md"), "Two"))).toEqual(["rename guide/two.md"]);
	expect(await after(() => renameSync(join(dir, "guide"), join(dir, "manual")))).toEqual([
		"rename guide",
		"rename guide/start.md",
		"rename guide/two.md",
		"rename manual",
		"rename manual/start.md",
		"rename manual/two.md",
	]);
	expect(await after(() => writeFileSync(join(dir, "node_modules/x.md"), "Package"))).toEqual([]);
});

test("a change that the system told about comes once, and a flat look stays in its folder", async () => {
	const dir = folder();
	const { files, after } = looking(dir, false);
	const change = () => {
		writeFileSync(join(dir, "index.md"), "Told");
		writeFileSync(join(dir, "guide/start.md"), "Deep");
		files.told("index.md");
	};
	expect(await after(change)).toEqual([]);
});

test("a change from before the first look is found", async () => {
	const dir = folder();
	const since = Date.now() - 20;
	writeFileSync(join(dir, "index.md"), "Early");
	const seen: string[] = [];
	const files = new LookedAt(dir, false, (path) => seen.push(path), since);
	stops.push(() => files.stop());
	await Bun.sleep(100);
	expect(seen).toContain("index.md");
});

test("a folder that does not exist is an error, and one that does is followed", async () => {
	const dir = folder();
	const follow = follower(false, () => {});
	expect(() => follow(join(dir, "missing"), false, () => {})).toThrow("ENOENT");
	const seen: string[] = [];
	stops.push(follow(dir, true, (path) => seen.push(path)));
	writeFileSync(join(dir, "guide/start.md"), "Edited");
	await Bun.sleep(100);
	// macOS also tells what happened just before.
	expect(seen).toContain("guide/start.md");
});
