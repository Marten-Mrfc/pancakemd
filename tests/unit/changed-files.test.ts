import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChangedFiles } from "../../packages/pancakemd/src/dev/changed-files";

const folder = mkdtempSync(join(tmpdir(), "pancakemd-changed-"));
const write = (file: string, text = "text") => writeFileSync(join(folder, file), text);
const batches: string[][] = [];
const changed = new ChangedFiles(folder, (files) => batches.push(files.sort()));

afterAll(() => {
	changed.stop();
	rmSync(folder, { recursive: true });
});

async function after(millis: number): Promise<string[][]> {
	await Bun.sleep(millis);
	return batches.splice(0);
}

test("files that change together are one change", async () => {
	for (const file of ["one.md", "two.md", "three.md"]) {
		write(file);
		changed.add(file);
		changed.add(file);
	}
	expect(await after(60)).toEqual([["one.md", "three.md", "two.md"]]);
});

test("a rename is one change", async () => {
	write("old.md");
	renameSync(join(folder, "old.md"), join(folder, "new.md"));
	changed.add("old.md");
	changed.add("new.md");
	expect(await after(60)).toEqual([["new.md", "old.md"]]);
});

test("a file that an editor takes away or empties for a moment is not seen as gone", async () => {
	write("page.md", "");
	changed.add("page.md");
	await Bun.sleep(10);
	expect(batches).toEqual([]);
	write("page.md", "new");
	changed.add("page.md");
	expect(await after(60)).toEqual([["page.md"]]);
});

test("a deleted file is noticed after that moment", async () => {
	changed.add("gone.md");
	expect(await after(80)).toEqual([["gone.md"]]);
});

test("changes that keep coming do not wait for the last one", async () => {
	write("busy.md");
	const until = performance.now() + 600;
	while (performance.now() < until) {
		changed.add("busy.md");
		await Promise.resolve();
	}
	expect(batches.length).toBeGreaterThan(0);
	await after(60);
});
