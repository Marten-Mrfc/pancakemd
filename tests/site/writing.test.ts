import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check } from "../../packages/pancakemd/src/commands/check";
import { type TestSite, page, testSite } from "../support/site";

const site = (writing: object, files: Record<string, string>) =>
	testSite({ "pancakemd.config.json": JSON.stringify({ languages: ["en", "nl"], writing }), ...files });

async function found(made: TestSite, fix = false): Promise<string[]> {
	const problems = await check(made.root, { quiet: true, writing: true, fix });
	return problems.filter(({ code }) => code.startsWith("writing/")).map(({ code, file, line, column }) => `${code.slice(8)} ${file} ${line}:${column}`).sort();
}

const WORDS = { utilize: "use", github: "GitHub", simply: "" };

test("words to avoid are found in text, and not in code, links or names of components", async () => {
	const made = site({ words: WORDS }, {
		"content/index.md": page(
			[
				"Utilize the lamp on github. It simply works.",
				"",
				"`utilize` [GitHub](https://github.com/utilize) <span title=\"utilize\">fine</span> github.com reutilize :icon[github] :cmd[utilize]",
				"",
				"```sh",
				"utilize",
				"```",
				"",
				":::note[You utilize it]{id=simply}",
				"Done.",
				":::",
			].join("\n"),
		),
		"content/nl/index.md": page("Zet het op Github."),
	});
	expect(await found(made)).toEqual(["word index.md 5:1", "word index.md 5:21", "word index.md 5:32", "word index.md 13:13", "word nl/index.md 5:12"].sort());
	expect(await found(made, true)).toEqual(["word index.md 5:28"]);
	expect(await made.read("content/index.md")).toContain("Use the lamp on GitHub. It simply works.\n\n`utilize` [GitHub](https://github.com/utilize)");
	expect(await made.read("content/index.md")).toContain(":::note[You use it]{id=simply}");
});

test("a repair leaves a line alone when the word also stands in its code", async () => {
	const made = site({ words: WORDS }, { "content/index.md": page("Run `utilize` to utilize it.") });
	expect(await found(made, true)).toEqual(["word index.md 5:18"]);
});

test("a long sentence is found where it starts, over more than one line", async () => {
	const long = Array.from({ length: 11 }, (_, i) => `word${i}`).join(" ");
	const made = site({ sentence: 10 }, { "content/index.md": page(`Short one. Then ${long.slice(0, 30)}\n${long.slice(30)} ends.\n\n- ${long}\n- Fine.\n\n| ${long} |\n|---|\n| a |`) });
	expect(await found(made)).toEqual(["long-sentence index.md 5:12", "long-sentence index.md 8:3"]);
	made.write("pancakemd.config.json", '{ "writing": { "sentence": false } }');
	expect(await found(made)).toEqual([]);
});

test("a word that stands there twice is found, also over the end of a line", async () => {
	const made = site({}, { "content/index.md": page("Put it on the\nthe table. I know that that is fine, and 10 10 too.") });
	expect(await found(made)).toEqual(["twice index.md 5:11"]);
});

test("all checks at once, and code without docs only when the config names the code", async () => {
	const files = {
		"content/index.md": "---\ntitle: Lamps\nsearches: chandelier\n---\n\nThe the lamp is on.\n",
		"src/index.ts": "export const openLamp = 1;\n",
	};
	const codes = async (config: object) => (await check(testSite({ "pancakemd.config.json": JSON.stringify(config), ...files }).root, { quiet: true, all: true })).map(({ code }) => code).sort();
	expect(await codes({})).toEqual(["search/not-found", "writing/twice"]);
	expect(await codes({ covers: "src/index.ts" })).toEqual(["code/undocumented", "search/not-found", "writing/twice"]);
});

test("all checks at once go on without git, and only a question about dates needs it", async () => {
	const inside = testSite({ "content/index.md": page("The the lamp is on.") });
	const root = mkdtempSync(join(tmpdir(), "pancakemd-no-git-"));
	try {
		cpSync(join(inside.root, "content"), join(root, "content"), { recursive: true });
		expect((await check(root, { quiet: true, all: true })).map(({ code }) => code)).toEqual(["writing/twice"]);
		await expect(check(root, { quiet: true, outdated: true })).rejects.toThrow("not in a git repository");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("examples of JSON and YAML that no program can read", async () => {
	const made = testSite({
		"content/index.md": [
			"---\ntitle: Lamps\n---\n",
			'```json\n{\n  "on": true\n  "room": "hall"\n}\n```\n',
			'```json\n{ "on": true, ... "room" }\n```\n',
			'```json ins={2} del={1}\n"a": 1\n"a": 2\n```\n',
			"- In a list:\n\n  ```yaml\n  lamps:\n  \t- hall\n  ```\n",
			'````md\n```json\n{ "a" }\n```\n````\n',
		].join("\n"),
	});
	const problems = await check(made.root, { quiet: true });
	expect(problems.map(({ code, line }) => `${code} ${line}`)).toEqual(["code/syntax 7", "code/syntax 25"]);
});
