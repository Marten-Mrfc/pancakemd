import { expect, test } from "bun:test";
import { check } from "../../packages/pancakemd/src/commands/check";
import { type TestSite, page, testSite } from "../support/site";

function git(site: TestSite, args: string[], day = "2026-01-01"): void {
	const user = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];
	const date = `${day}T12:00:00Z`;
	const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
	const result = Bun.spawnSync(["git", ...user, ...args], { cwd: site.root, env });
	if (!result.success) {
		throw new Error(result.stderr.toString());
	}
}

function commit(site: TestSite, day: string): void {
	git(site, ["add", "-A"], day);
	git(site, ["commit", "-qm", "docs"], day);
}

async function found(site: TestSite, only?: string[]): Promise<string[]> {
	const problems = await check(site.root, { quiet: true, outdated: true, only });
	return problems.map(({ code, file, line }) => [code, file, line].filter(Boolean).join(" ")).sort();
}

const SHOWS_CODE = '```sh file="../samples/[run].sh"\n```';

function site(): TestSite {
	const made = testSite({
		".gitignore": "node_modules\ndist\n",
		"pancakemd.config.json": '{ "languages": ["en", "nl"], "lastUpdated": false }',
		"content/index.md": page(SHOWS_CODE),
		"content/plain.md": page("Nothing special.", "Plain"),
		"content/nl/index.md": page("Welkom."),
		"samples/[run].sh": "echo one",
	});
	git(made, ["init", "-q"]);
	commit(made, "2026-01-01");
	return made;
}

test("a page is behind when the code it shows changed later, until somebody reviewed it", async () => {
	const made = site();
	made.write("content/nl/plain.md", page("Niets.", "Gewoon"));
	commit(made, "2026-01-02");
	expect(await found(made)).toEqual([]);

	made.write("samples/[run].sh", "echo two");
	expect(await found(made)).toEqual(["page/code-changed index.md 5"]);
	commit(made, "2026-02-01");
	expect(await found(made)).toEqual(["page/code-changed index.md 5"]);
	expect(await found(made, ["plain.md"])).toEqual([]);

	made.write("content/index.md", `---\ntitle: Home\nreviewed: 2026-01-31\n---\n\n${SHOWS_CODE}\n`);
	commit(made, "2026-01-03");
	expect(await found(made)).toEqual(["page/code-changed index.md 6", "translation/outdated nl/index.md"]);
	made.write("content/index.md", `---\ntitle: Home\nreviewed: 2026-02-01\n---\n\n${SHOWS_CODE}\n`);
	commit(made, "2026-01-04");
	expect(await found(made)).toEqual(["translation/outdated nl/index.md"]);
});

test("a change in another part of the file says nothing about the page", async () => {
	const made = site();
	const types = (lamp: string, other: string) => `export interface Other {\n\tname: ${other};\n}\n\nexport interface Lamp {\n\ton: ${lamp};\n}\n\n// #region start\nopen(${lamp});\n// #endregion\n`;
	made.write("samples/types.ts", types("boolean", "string"));
	made.write("content/index.md", page('::options{from="../samples/types.ts#Lamp"}\n\n```ts file="../samples/types.ts#start"\n```'));
	made.write("content/nl/plain.md", page("Niets.", "Gewoon"));
	commit(made, "2026-01-02");
	made.write("content/nl/index.md", page("Welkom hier."));
	made.write("samples/types.ts", types("boolean", "number"));
	commit(made, "2026-01-05");
	expect(await found(made)).toEqual([]);
	made.write("samples/types.ts", types("string", "number"));
	expect(await found(made)).toEqual(["page/code-changed index.md"]);
});

test("a translation is behind or missing, and a review also takes the notice off the page", async () => {
	const made = site();
	made.write("content/index.md", page("Changed."));
	commit(made, "2026-03-01");
	expect(await found(made)).toEqual(["translation/missing plain.md", "translation/outdated nl/index.md"]);

	made.write("pancakemd.config.json", '{ "languages": ["en", "nl"] }');
	await made.build();
	expect(made.out("nl/index.html")).toContain("pc-notice");
	made.write("content/nl/index.md", "---\ntitle: Home\nreviewed: 2026-03-01\n---\n\nWelkom.\n");
	commit(made, "2026-02-01");
	expect(await found(made)).toEqual(["translation/missing plain.md"]);
	await made.build();
	expect(made.out("nl/index.html")).not.toContain("pc-notice");
});

test("without the option, or without git, nothing is compared", async () => {
	const made = site();
	expect(await check(made.root, { quiet: true })).toEqual([]);
	made.remove(".git");
	const inside = Bun.spawnSync(["git", "rev-parse", "--git-dir"], { cwd: made.root }).success;
	if (!inside) {
		await expect(found(made)).rejects.toThrow("not in a git repository");
	}
});
