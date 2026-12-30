import { expect, test } from "bun:test";
import { page, testSite } from "../support/site";

async function styles(code: string, files: Record<string, string> = {}): Promise<string> {
	const site = testSite({ "pancakemd.config.ts": `export default { code: ${code} };`, "content/index.md": page("Hi."), ...files });
	await site.build();
	return site.asset("style");
}

test("editor themes fill the code tokens, and a side without a theme keeps its own", async () => {
	const css = await styles('{ dark: "dracula" }');
	expect(css).toMatch(/--pc-code-keyword:\s?light-dark\(#8b3677, ?#ff79c6\)/);
	expect(css).toMatch(/:root:root\s*\{\s*--pc-code/);
	expect(css).not.toContain("@property --pc-code-keyword");
});

test("dark code on a light page brings its own colour scheme", async () => {
	const css = await styles('{ light: "dracula", dark: "nord" }');
	expect(css).toContain("@property --pc-code-keyword");
	expect(css).toMatch(/\.pc-pre[^{]*\{\s*color-scheme:\s*dark/);
	expect(css).not.toMatch(/\.pc-code\s*\{\s*color-scheme/);
});

test("a VS Code theme file works, comments and all", async () => {
	const theme = `{
		// mine
		"type": "dark",
		"colors": { "editor.background": "#101010", "editor.foreground": "#eeeeee" },
		"tokenColors": [{ "scope": "string", "settings": { "foreground": "#00ff00" } }],
	}`;
	expect(await styles('{ dark: "./mine.json" }', { "mine.json": theme })).toMatch(/--pc-code-string:\s?light-dark\(#2a6843, ?(#00ff00|lime|#0f0)\)/);
});

test("a wrong theme name is an error with the right one", async () => {
	await expect(styles('{ dark: "drakula" }')).rejects.toThrow('there is no code theme "drakula". Did you mean "dracula"?');
	await expect(styles('{ light: "dracula", dark: "github-light" }')).rejects.toThrow("Swap them");
});
