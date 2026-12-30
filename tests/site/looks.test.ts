import { expect, test } from "bun:test";
import { testSite } from "../support/site";

const site = (config: string) => testSite({ "content/index.md": "# Home\n", "pancakemd.config.ts": `export default ${config};` });

test("a look only replaces tokens, so the user's styles still win", async () => {
	const project = testSite({
		"content/index.md": "# Home\n",
		"components/brand.css": ":root { --pc-accent: #0a7d5c; }",
		"pancakemd.config.ts": 'export default { look: "print" };',
	});
	await project.build();
	const css = project.asset("style").replace(/:\s+/g, ":");
	const [standard, look, own] = ["--pc-radius:6px", "--pc-radius:0px", "--pc-accent:#0a7d5c"].map((text) => css.indexOf(text));
	expect(standard).toBeGreaterThan(-1);
	expect(look).toBeGreaterThan(standard ?? 0);
	expect(own).toBeGreaterThan(look ?? 0);
});

test("an unknown look names the ones there are", async () => {
	await expect(site('{ look: "neon" }').build()).rejects.toThrow('look needs "print"');
});
