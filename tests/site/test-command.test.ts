import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { test as testDocs } from "../../packages/pancakemd/src/commands/test";
import { isSame, runBlocks, session } from "../../packages/pancakemd/src/commands/test-blocks";
import { page, testSite } from "../support/site";

const fence = (info: string, code: string) => `\`\`\`${info}\n${code}\n\`\`\`\n`;
const output = (text: string, info = "text") => `\n:::output\n${fence(info, text)}:::\n`;

describe("finding the blocks", () => {
	test("only those with run behind the language", () => {
		const source = [fence("js", "1"), fence("js run", "2"), fence('js title="run"', "3"), fence('sh title="a b" run', "4"), fence("js run=false", "5"), fence('py run="fails"', "6")].join("\n");
		const blocks = runBlocks(source);
		expect(blocks.map(({ code }) => code.join())).toEqual(["2", "4", "6"]);
		expect(blocks.map(({ fails }) => fails)).toEqual([false, false, true]);
		expect(blocks[1]?.title).toBe("a b");
		expect(runBlocks(fence('js run file="lamp.js"', "1"))[0]).toMatchObject({ title: "lamp.js", file: undefined });
	});

	test("an example of a block inside another one is text", () => {
		expect(runBlocks(`\`\`\`\`md\n${fence("js run", "1")}\`\`\`\`\n`)).toEqual([]);
	});

	test("the output below it, also in a list", () => {
		const [block] = runBlocks("1. Run\n\n   ```js run\n   a\n     b\n   ```\n\n   :::output\n   ```text\n   one\n\n   two\n   ```\n   :::\n");
		expect(block?.code).toEqual(["a", "  b"]);
		expect(block?.output).toMatchObject({ lines: ["one", "", "two"], line: 10, indent: "   " });
		const [plain] = runBlocks(`${fence("js run", "1")}\n:::output\n2\n:::\n`);
		expect(plain?.output).toMatchObject({ lines: ["2"], line: 6, indent: "" });
		const [picture] = runBlocks(`${fence("js run", "1")}\n:::output\n![Two](two.png)\n:::\n`);
		expect(picture?.output).toBeUndefined();
		const [far] = runBlocks(`${fence("js run", "1")}\nText\n${output("2")}`);
		expect(far?.output).toBeUndefined();
	});

	test("commands of a session, with what is below each", () => {
		const found = session(["A=1", "# ---cut---", "$ echo a \\", "> b", "a b", "$ true"]);
		expect(found?.setup).toEqual(["A=1", "# ---cut---"]);
		expect(found?.commands).toEqual([{ text: "echo a \\\nb", shown: ["a b"], at: 4 }, { text: "true", shown: [], at: 6 }]);
		expect(session(["echo $ a"])).toBeUndefined();
	});

	test("dots stand for any text, or any lines", () => {
		expect(isSame(["Done in ... ms"], ["Done in 12 ms"])).toBe(true);
		expect(isSame(["a", "...", "d"], ["a", "b", "c", "d"])).toBe(true);
		expect(isSame(["a", "...", "d"], ["a", "d", ""])).toBe(true);
		expect(isSame(["a"], ["a", "b"])).toBe(false);
		expect(isSame(["a.c"], ["abc"])).toBe(false);
		expect(isSame(["a", "...", "b", "c"], ["a", "b", "b", "c"])).toBe(true);
		expect(isSame(["a", "...", "b"], ["a", "b", "c"])).toBe(false);
		expect(isSame(["ab...ba"], ["aba"])).toBe(false);
		expect(isSame(["1...2...3"], ["1 a 2 b 3"])).toBe(true);
	});

	test("many dots and much output take no time", () => {
		const started = performance.now();
		expect(isSame(Array.from({ length: 12 }, () => ["...", "x"]).flat(), new Array(3000).fill("y"))).toBe(false);
		expect(performance.now() - started).toBeLessThan(500);
	});
});

describe("running them", () => {
	test("says what is different and writes it with update", async () => {
		const text = page(
			[
				fence("js run", "console.log(3 + 5);"),
				output("9"),
				fence("sh run", "$ echo one\n1\n$ cd / && pwd\n$ echo two\ntwo"),
				fence("js run", 'console.error("odd"); console.log("fine");'),
				output("fine"),
			].join("\n"),
		);
		const project = testSite({ "content/index.md": text });
		const { problems, blocks } = await testDocs(project.root, { quiet: true });
		expect(blocks).toBe(3);
		expect(problems.map(({ line, code }) => [line, code])).toEqual([[5, "code/output"], [16, "code/output"]]);
		const again = await testDocs(project.root, { quiet: true, update: true });
		expect([again.updated, again.problems.length]).toEqual([2, 0]);
		expect(await project.read("content/index.md")).toBe(text.replace("\n9\n", "\n8\n").replace("\n1\n", "\none\n"));
		expect((await testDocs(project.root, { quiet: true })).problems).toEqual([]);
		expect(readdirSync(project.root).filter((name) => name.startsWith(".pancakemd"))).toEqual([]);
	});

	test("fills an empty output, and brings the code block for it", async () => {
		const text = page(`1. Add:\n\n   ${fence("js run", "console.log(3 + 5);").trim().replaceAll("\n", "\n   ")}\n\n   :::output\n   :::\n`);
		const project = testSite({ "content/index.md": text });
		expect((await testDocs(project.root, { quiet: true })).problems.map(({ code }) => code)).toEqual(["code/output"]);
		await testDocs(project.root, { quiet: true, update: true });
		expect(await project.read("content/index.md")).toBe(text.replace("   :::output\n", "   :::output\n   ```text\n   8\n   ```\n"));
		expect((await testDocs(project.root, { quiet: true })).problems).toEqual([]);
	});

	test("blocks of a page share a folder, and hidden lines run", async () => {
		const project = testSite({
			"content/index.md": page(
				[
					fence('json run title="lamps.json"', '["porch"]'),
					fence('js run title="lamps.js"', 'import lamps from "./lamps.json" with { type: "json" };\n// ---cut---\nexport const first = lamps[0];'),
					fence("js run", 'import { first } from "./lamps.js";\nconsole.log(first);'),
					output("porch"),
					fence('json run title="../../away.json"', "1"),
				].join("\n"),
			),
		});
		const { problems } = await testDocs(project.root, { quiet: true });
		expect(problems.map(({ message }) => message)).toEqual(["../../away.json is outside of the folder for this page"]);
		await project.build();
		expect(project.out("index.html")).not.toContain("---cut---");
		expect(project.out("index.html")).not.toContain("with { type");
		expect(existsSync(`${project.root}/away.json`)).toBe(false);
	});

	test("a mistake on purpose, a broken command and a slow one", async () => {
		const project = testSite({
			"content/index.md": page(
				[
					fence("js run=fails", 'throw new Error("no lamp");'),
					fence("js run=fails", "1"),
					fence("sh run", "$ true\n$ exit 3\n$ true"),
					fence("sh run", "sleep 20"),
					fence("nope run", "1"),
				].join("\n"),
			),
		});
		const { problems } = await testDocs(project.root, { quiet: true, timeout: 1 });
		expect(problems.map(({ message }) => message)).toEqual([
			"the page says that this fails, but it works",
			'stopped with code 3 at "exit 3"',
			"still running after 1 s",
			"there is no way to run nope. Say how with code.run in the config",
		]);
	});

	test.skipIf(process.platform === "win32")("a server goes on for the next block, and stops with the page", async () => {
		const project = testSite({
			"content/index.md": page([fence("sh run", 'sleep 30 &\necho $! > "$PROJECT/pid"'), fence("sh run", 'kill -0 "$(cat "$PROJECT/pid")"'), fence("sh run", 'sleep 30 &\necho $! > "$PROJECT/late"\nwait')].join("\n")),
		});
		const { problems } = await testDocs(project.root, { quiet: true, timeout: 1 });
		expect(problems.map(({ message }) => message)).toEqual(["still running after 1 s"]);
		for (const file of ["pid", "late"]) {
			const pid = (await project.read(file)).trim();
			expect(Bun.spawnSync(["ps", "-o", "stat=", "-p", pid]).stdout.toString()).toMatch(/^(?:Z.*)?\s*$/);
		}
	});

	test.skipIf(process.platform === "win32")("quotes in a command of your own, and output and code from a path with / in front", async () => {
		const project = testSite({
			"pancakemd.config.json": JSON.stringify({ code: { run: { shout: "sh -c 'cat \"$0\"; echo done' {file}" } } }),
			"content/index.md": page([fence("shout run", "HELLO"), '\n:::output\n```text file="/hello.txt"\n```\n:::\n'].join("\n")),
			"content/hello.txt": "HELLO\nold\n",
		});
		expect((await testDocs(project.root, { quiet: true })).problems).toHaveLength(1);
		await testDocs(project.root, { quiet: true, update: true });
		expect(await project.read("content/hello.txt")).toBe("HELLO\ndone\n");
	});

	test("a command of your own, and output from a file", async () => {
		const project = testSite({
			"pancakemd.config.json": JSON.stringify({ code: { run: { shout: "cat {file}" } } }),
			"content/index.md": page([fence("shout run", "HELLO"), '\n:::output\n```text file="./_hello.txt"\n```\n:::\n'].join("\n")),
			"content/_hello.txt": "old\n",
		});
		expect((await testDocs(project.root, { quiet: true })).problems).toHaveLength(1);
		await testDocs(project.root, { quiet: true, update: true });
		expect(await project.read("content/_hello.txt")).toBe("HELLO\n");
	});
});
