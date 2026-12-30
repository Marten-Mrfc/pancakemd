import { mkdirSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { page, testSite } from "../support/site";

const RENDERER = join(import.meta.dir, "../../examples/kitchen-sink/node_modules/@mermanjs/node");
const block = (source: string, options = "") => `\`\`\`mermaid ${options}\n${source}\n\`\`\``;

async function draw(body: string, hasRenderer = true): Promise<{ html: string; warnings: string }> {
	const site = testSite({ "content/index.md": page(body) });
	if (hasRenderer) {
		mkdirSync(join(site.root, "node_modules/@mermanjs"));
		symlinkSync(realpathSync(RENDERER), join(site.root, "node_modules/@mermanjs/node"), "junction");
	}
	const { warnings } = await site.build();
	return { html: site.out("index.html"), warnings: warnings.map(String).join("\n") };
}

test("a mermaid block becomes a drawing in the colours of the site", async () => {
	const flow = block("flowchart LR\n  A[Lamp] --> B[Hub]", 'title="Wiring"');
	const { html, warnings } = await draw(`${flow}\n\n${flow}`);
	expect(warnings).toBe("");
	expect(html).toContain('aria-label="Diagram: Wiring"');
	expect(html).toContain("var(--pc-surface)");
	expect(html).not.toMatch(/#f4f6f7|pc-diagram-id/);
	const ids = [...html.matchAll(/<svg[^>]* id="([^"]+)"/g)].map((match) => match[1]);
	expect(new Set(ids).size).toBe(ids.length);
});

test("without the renderer the page shows the source and says what to install", async () => {
	const { html, warnings } = await draw(`${block("flowchart LR\n  A --> B")}\n\n${block("flowchart LR\n  C --> D")}`, false);
	expect(warnings.match(/npm install -D @mermanjs\/node/g)).toHaveLength(1);
	expect(html).toContain('class="pc-code"');
	expect(html).not.toContain("pc-diagram");
});

test("a mistake is a warning, and the page shows the source", async () => {
	const { html, warnings } = await draw(block("flowchart LR\n  A -->\n  B[open"));
	expect(warnings).toContain("the diagram has a mistake");
	expect(html).toContain('class="pc-code"');
});
