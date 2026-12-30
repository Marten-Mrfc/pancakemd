import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { page, testSite } from "../support/site";

const TYPESCRIPT = join(import.meta.dir, "../../node_modules/typescript");
const block = (code: string, info = "ts types") => `\`\`\`${info}\n${code}\n\`\`\``;

async function build(body: string, files: Record<string, string> = {}): Promise<{ html: string; warnings: string }> {
	const site = testSite({ "content/index.md": page(body), ...files });
	symlinkSync(TYPESCRIPT, join(site.root, "node_modules/typescript"), "junction");
	const { warnings } = await site.build();
	return { html: site.out("index.html"), warnings: warnings.map(String).join("\n") };
}

/** The text of the card for the first use of a name. */
function typeOf(html: string, name: string): string | undefined {
	const place = new RegExp(`data-type="(\\d+)">${name.replace("$", "\\$")}<`).exec(html)?.[1];
	const cards = /<div class="pc-types" hidden>(.*?)<\/div><div class="pc-code-tools/s.exec(html)?.[1]?.split(/(?=<div><div class="pc-type-code">)/) ?? [];
	return place && cards[Number(place)]?.replace(/<[^>]+>/g, "");
}

test("names get their type, also next to signs and letters outside of ASCII", async () => {
	const { html, warnings } = await build(block('const größe = "a" + `<${1 < 2}>`; const $el = "é &"; const both = größe + $el;'));
	expect(warnings).toBe("");
	expect(typeOf(html, "größe")).toBe("const größe: string");
	expect(typeOf(html, "$el")).toBe("const $el: &quot;é &amp;&quot;");
	expect(typeOf(html, "both")).toBe("const both: string");
	expect(html).toContain("CodeTypes");
});

test("comments are text, not HTML", async () => {
	const { html } = await build(block("/** Shows `<b>` & <img src=x onerror=alert(1)>. */\nconst lamp = 1;"));
	expect(html).toContain("<p>Shows <code>&lt;b&gt;</code> &amp; &lt;img src=x");
});

test("a mistake is a warning at its line, unless it is on purpose", async () => {
	const code = "const lamp = { level: 1 };\n// ---cut---\nlamp.colour;\n// @ts-expect-error\nlamp.size;";
	const { html, warnings } = await build(`Text\n\n${block(code)}`);
	expect(warnings.match(/TypeScript finds a mistake/g)).toHaveLength(1);
	expect(warnings).toContain("Property 'colour' does not exist");
	expect(html).not.toContain("---cut---");
});

test("blocks do not share names, and JSX takes its types from React", async () => {
	const jsx = "export namespace JSX { interface IntrinsicElements { p: { id?: string; children?: string } } interface Element { key: string } }";
	const { html, warnings } = await build(`${block("const a = 1;")}\n\n${block('const a = "x";')}\n\n${block('const view = <p id="hi">Hi</p>;', "tsx types")}`, {
		"node_modules/react/package.json": '{ "name": "react", "version": "19.0.0", "types": "index.d.ts" }',
		"node_modules/react/index.d.ts": "export {};",
		"node_modules/react/jsx-runtime.d.ts": jsx,
	});
	expect(warnings).toBe("");
	expect(html).toContain("CodeTypes");
});

test("a file finds the files next to it", async () => {
	const { html, warnings } = await build(block("", 'ts types file="./use.ts#use"'), {
		"content/lamp.ts": "export const lamp = { level: 40 };\n",
		"content/use.ts": 'import { lamp } from "./lamp";\n// #region use\nconst level = lamp.level;\n// #endregion\n',
	});
	expect(warnings).toBe("");
	expect(typeOf(html, "level")).toBe("const level: number");
});

test("without a TypeScript that can do it, the code stays and the build says what to install", async () => {
	const site = testSite({ "content/index.md": page(`${block("const a = 1;")}\n\n${block("const b = 1;")}`) });
	mkdirSync(join(site.root, "node_modules/typescript"), { recursive: true });
	writeFileSync(join(site.root, "node_modules/typescript/package.json"), '{ "name": "typescript", "version": "5.9.3" }');
	const { warnings } = await site.build();
	expect(warnings).toHaveLength(1);
	expect(String(warnings[0])).toContain("5.9.3");
	expect(site.out("index.html")).toContain('class="pc-code"');
	expect(site.out("index.html")).not.toContain("pc-type");
});

test("pages next to one with types keep their own place, also in the next build", async () => {
	const name = (i: number) => `content/p${String(i).padStart(2, "0")}.md`;
	const typed = [3, 40, 41, 69];
	const text = (i: number) => page(typed.includes(i) ? block(`const lamp${i} = ${i};\nlamp${i}.colour;`) : `Text ${i}.`, `Page ${i}`);
	const site = testSite({ "content/index.md": page("Home."), ...Object.fromEntries(Array.from({ length: 70 }, (_, i) => [name(i), text(i)])) });
	symlinkSync(TYPESCRIPT, join(site.root, "node_modules/typescript"), "junction");
	const all = () => Array.from({ length: 70 }, (_, i) => site.out(`p${String(i).padStart(2, "0")}/index.html`));

	const first = await site.build();
	const pages = all();
	pages.forEach((html, i) => {
		expect(html).toContain(typed.includes(i) ? `lamp${i}` : `Text ${i}.`);
		expect(html.includes('class="pc-types"')).toBe(typed.includes(i));
	});
	expect(first.diagnostics.map(({ file }) => file?.split("/").at(-1))).toEqual(typed.map((i) => name(i).split("/").at(-1)));

	const second = await site.build();
	expect(second.unchanged).toBe(71 - typed.length);
	expect(all()).toEqual(pages);

	site.write(name(4), page("Other text.", "Page 4"));
	const third = await site.build();
	expect(third.unchanged).toBe(71 - typed.length - 1);
	expect(all().map((html, i) => html === pages[i])).toEqual(pages.map((_, i) => i !== 4));
	expect(site.out("p04/index.html")).toContain("Other text.");
});
