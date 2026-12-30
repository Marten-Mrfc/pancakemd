import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lockWithout } from "../../packages/pancakemd/src/lock-file";

let root = "";
afterEach(() => rmSync(root, { recursive: true, force: true }));

const item = (libc?: string) => ({ version: "1.0.0", cpu: ["x64"], ...(libc ? { libc: [libc] } : {}), optional: true, os: ["linux"] });
const lock = (glibc?: string, musl?: string) => ({
	name: "docs",
	lockfileVersion: 3,
	packages: {
		"": { dependencies: { pancakemd: "^1.0.0" } },
		"node_modules/@pancakemd/linux-x64-gnu": item(glibc),
		"node_modules/@pancakemd/linux-x64-musl": item(musl),
		"node_modules/@pancakemd/win32-x64-msvc": { version: "1.0.0", cpu: ["x64"], os: ["win32"] },
		"node_modules/pancakemd/node_modules/@oven/bun-linux-aarch64-musl": item(musl),
	},
});

function project(text: string): string {
	root = mkdtempSync(join(tmpdir(), "pancakemd-lock-"));
	writeFileSync(join(root, "package-lock.json"), text);
	return join(root, "package-lock.json");
}

test("a lock file of npm 10 gets the C library of each package, as npm 11 writes it", () => {
	const file = project(`${JSON.stringify(lock(), null, 2)}\n`);
	mkdirSync(join(root, "docs"));
	lockWithout(join(root, "docs"))?.repair();
	expect(readFileSync(file, "utf8")).toBe(`${JSON.stringify(lock("glibc", "musl"), null, 2)}\n`);
	expect(lockWithout(root)).toBeUndefined();
});

test("tabs and the line ends of Windows stay", () => {
	const text = (value: object) => JSON.stringify(value, null, "\t").replaceAll("\n", "\r\n");
	const file = project(text(lock()));
	lockWithout(root)?.repair();
	expect(readFileSync(file, "utf8")).toBe(text(lock("glibc", "musl")));
});

test("other lock files are left alone", () => {
	for (const text of [JSON.stringify({ packages: { "node_modules/lamp": {} } }), "<<<<<<< node_modules/@pancakemd/linux-x64-gnu", "", '{ "lockfileVersion": 1 }']) {
		project(text);
		expect(lockWithout(root)).toBeUndefined();
		rmSync(root, { recursive: true });
	}
	root = mkdtempSync(join(tmpdir(), "pancakemd-lock-"));
	mkdirSync(join(root, ".git"));
	expect(lockWithout(root)).toBeUndefined();
});
