import { expect, test } from "bun:test";
import { join } from "node:path";
import { loadConfig } from "../../packages/pancakemd/src/config";
import { findText, writeText } from "../../packages/pancakemd/src/dev/page-text";
import { testSite } from "../support/site";

const SOURCE = `---
title: "Lamps: a start"
description: All about lamps.
---

## Install {#set-up}

Run :cmd[npm install] and read [the **guide**](./guide.md)
on two lines.

- One lamp
- Two lamps,
  and a shade
  - Inside

| Name | Watt |
|---|---|
| Porch | 12 |
| Porch light | 40 |

Same text.

:::tip[Keep it cool]
> Same text.
:::

\`\`\`ts
const lamp = 1;
\`\`\`

::include{file="./_part.md"}

- \`<img src>\` and \`<source srcset>\`

> [!NOTE] Why we did this
> It was dark.
`;

async function site() {
	const project = testSite({ "content/index.md": SOURCE, "content/_part.md": "From another file.\n", "notes.md": "Same text.\n" });
	const config = await loadConfig(project.root);
	const file = join(config.content, "index.md");
	const find = (tag: string, text: string, before = 0) => findText({ file, tag, text, before }, config);
	return { project, config, file, find };
}

test("finds what a text was written as", async () => {
	const { find, config } = await site();
	const cases: [string, string, string, number][] = [
		["h1", "Lamps: a start", "Lamps: a start", 2],
		["p", "All about lamps.", "All about lamps.", 3],
		["h2", "Install", "## Install {#set-up}", 6],
		["p", "Run npm install and read the guide on two lines.", "Run :cmd[npm install] and read [the **guide**](./guide.md)\non two lines.", 8],
		["li", "Two lamps, and a shade", "- Two lamps,\n  and a shade", 12],
		["li", "Inside", "  - Inside", 14],
		["tr", "Porch 12", "| Porch | 12 |", 18],
		["p", "Keep it cool", ":::tip[Keep it cool]", 23],
		["li", "<img src> and <source srcset>", "- `<img src>` and `<source srcset>`", 33],
		["p", "Why we did this", "> [!NOTE] Why we did this", 35],
		["p", "It was dark.", "> It was dark.", 36],
		["pre", "const lamp = 1;", "const lamp = 1;", 28],
	];
	for (const [tag, text, markdown, line] of cases) {
		expect(find(tag, text)).toMatchObject({ markdown, line });
	}
	expect([find("p", "Same text.")?.line, find("p", "Same text.", 1)?.line]).toEqual([21, 24]);
	expect(find("p", "From another file.")).toMatchObject({ file: join(config.content, "_part.md"), line: 1 });
	expect(find("p", "Something that a component made")).toBeUndefined();
});

test("writes only over what was there, and only in pages", async () => {
	const { project, config, find, file } = await site();
	const item = find("li", "One lamp");
	expect(item && writeText(item, "- One lamp\n- A new one", config)).toBe(true);
	expect(item && writeText(item, "- Again", config)).toBe(true);
	const old = { file, line: 8, markdown: "Something else" };
	expect(writeText(old, "x", config)).toBe(false);
	const title = find("h1", "Lamps: a start");
	expect(title && writeText(title, 'Lamps: "all"\nof them', config)).toBe(true);
	const gone = find("p", "Same text.");
	expect(gone && writeText(gone, "", config)).toBe(true);
	const text = await project.read("content/index.md");
	expect(text).toContain('title: "Lamps: \\"all\\" of them"\n');
	expect(text).toContain("- Again\n- A new one\n- Two lamps,");
	expect(text).toContain("| Porch light | 40 |\n\n:::tip");
	expect(writeText({ file: join(project.root, "notes.md"), line: 1, markdown: "Same text." }, "x", config)).toBe(false);
});
