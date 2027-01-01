import { expect, test } from "bun:test";
import { check } from "../../packages/pancakemd/src/commands/check";
import { type TestSite, page, testSite } from "../support/site";

async function missing(made: TestSite): Promise<string[]> {
	const problems = await check(made.root, { quiet: true, coverage: true });
	return problems.filter(({ code }) => code === "code/undocumented").map(({ message, file = "", line, column }) => `${message.split(" ").at(-1)} ${file.split("/").at(-1)} ${line}:${column}`);
}

const site = (covers: unknown, content: string, files: Record<string, string>) =>
	testSite({ "pancakemd.config.json": JSON.stringify({ covers }), "content/index.md": page(content), ...files });

const LIBRARY = {
	"src/index.ts": 'export { openLamp, type Lamp, Options, hidden as visible, build } from "./lamp";\nexport * from "./more.js";\nexport * as tools from "./more.js";\nexport { z } from "zod";\n',
	"src/lamp.ts": "export function openLamp() {}\nexport interface Options {}\n/** @internal */\nexport const hidden = 1;\nexport const build = 2;\nexport interface Lamp {}",
	"src/more.ts": "export class Porch {}\n// internal\nexport const secret = 1;\nexport default function main() {}\nexport async function fadeAll() {}\nconst own = 1;",
};

test("names that a module exports and no page has are found where they stand", async () => {
	const made = site("src/index.ts", "Call `openLamp()`. We build lamps with fadeAll and z.", LIBRARY);
	expect(await missing(made)).toEqual(["build index.ts 1:59", "z index.ts 4:10", "Porch more.ts 1:14", "tools index.ts 3:13"]);
	made.write("content/index.md", page("## build\n\n```ts\nopenLamp(); fadeAll(); tools.x; z\n```\n\n`Porch`"));
	expect(await missing(made)).toEqual([]);
});

test("types count when the config asks for them", async () => {
	const made = site([{ files: "src/lamp.ts", types: true }], "`openLamp` and `build`", LIBRARY);
	expect(await missing(made)).toEqual(["Options lamp.ts 2:18", "Lamp lamp.ts 6:18"]);
});

test("other languages are read by what is public in them, or by a pattern", async () => {
	const made = site(["lib/**/*.py", "lib/main.go", { files: "lib/*.php", match: "^function (\\w+)" }], "`fade_lamp`", {
		"lib/deep/a.py": "def fade_lamp():\n    def inner(): pass\n\ndef _own(): pass\n\nclass Porch: pass",
		"lib/main.go": "func Open() {}\nfunc closeIt() {}",
		"lib/b.php": "<?php\nfunction dim() {}",
	});
	expect(await missing(made)).toEqual(["Porch a.py 6:7", "Open main.go 1:6", "dim b.php 2:10"]);
});

test("without code to cover it says what to do", async () => {
	const made = testSite({ "content/index.md": page("Text.") });
	expect(check(made.root, { quiet: true, coverage: true })).rejects.toThrow('Add covers: "../src/index.ts"');
});

test("examples that use a name the package does not export are found, also through a namespace", async () => {
	const example = [
		"```ts",
		'import { openLamp, openLmp, type Options } from "lamps";',
		"import {",
		"  Porch,",
		"  Gone, // [!code --]",
		"  Away,",
		'} from "lamps";',
		'import { anything } from "zod";',
		"```",
		"",
		"```tsx",
		'import * as l from "lamps";',
		"l.openLamp(); l.tools.any; x.l.nope; // l.nope",
		"l.shut();",
		"```",
		"",
		"```sh",
		'import { nope } from "lamps"',
		"```",
	].join("\n");
	const made = site("src/index.ts", example, { ...LIBRARY, "package.json": '{ "name": "lamps", "exports": { ".": "./dist/index.js" } }', "content/migration-v2.md": page(example, "Moving") });
	const gone = async () => (await check(made.root, { quiet: true, coverage: true })).filter(({ code }) => code === "code/unknown-import").map(({ message, line, column, hint }) => `${line}:${column} ${message}. ${hint}`);
	expect(await gone()).toEqual([
		"6:20 lamps does not export openLmp. Did you mean openLamp?",
		"10:3 lamps does not export Away. It may have gone, or have another name now",
		"18:3 lamps does not export shut. It may have gone, or have another name now",
	]);
	made.write("src/index.ts", `${LIBRARY["src/index.ts"]}export * from "elsewhere";\n`);
	expect(await gone()).toEqual([]);
});
