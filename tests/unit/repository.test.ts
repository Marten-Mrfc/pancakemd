import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { editPattern, webAddress } from "../../packages/pancakemd/src/repository";

test("reads every form of a remote, without its credentials", () => {
	for (const remote of [
		"git@github.com:acme/docs.git",
		"https://github.com/acme/docs",
		"https://user:token@github.com/acme/docs.git",
		"ssh://git@github.com:22/acme/docs.git",
	]) {
		expect(webAddress(remote)).toBe("https://github.com/acme/docs");
	}
	expect(webAddress("../local/repo")).toBeUndefined();
	expect(webAddress(undefined)).toBeUndefined();
});

test("builds the edit address from the remote, the default branch and the folder", () => {
	const root = mkdtempSync(join(tmpdir(), "pancakemd-git-"));
	const content = join(root, "site/content");
	mkdirSync(content, { recursive: true });
	mkdirSync(join(root, ".git/refs/remotes/origin"), { recursive: true });
	writeFileSync(join(root, ".git/refs/remotes/origin/HEAD"), "ref: refs/remotes/origin/trunk\n");
	const remote = (url: string) => writeFileSync(join(root, ".git/config"), `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url}\n`);
	remote("git@github.com:acme/docs.git");
	expect(editPattern(content)).toBe("https://github.com/acme/docs/edit/trunk/site/content/{path}");
	remote("https://gitlab.acme.dev/a/b/docs.git");
	expect(editPattern(content)).toBe("https://gitlab.acme.dev/a/b/docs/-/edit/trunk/site/content/{path}");
	remote("https://git.unknown.dev/a/docs.git");
	expect(editPattern(content)).toBeUndefined();
	rmSync(root, { recursive: true });
});
