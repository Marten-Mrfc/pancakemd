import { cpSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "bun:test";
import { eject } from "../../packages/pancakemd/src/commands/eject";
import { LAYOUT_PARTS } from "../../packages/pancakemd/src/components";
import { loadConfig } from "../../packages/pancakemd/src/config";
import { type TestSite, page, testSite } from "../support/site";

const REPO = join(import.meta.dir, "../..");
const THEME = join(REPO, "packages/pancakemd/theme");
const TIMEOUT = 120_000;

/** Drawn into a picture, so it leaves nothing in the HTML. */
const NOT_IN_HTML = new Set(["SocialCard"]);

const files = readdirSync(THEME);
const names = (pattern: RegExp) => files.flatMap((file) => pattern.exec(file)?.[1] ?? []);
const components = names(/^([A-Z]\w*)\.tsx$/);
const clients = names(/^([\w-]+)\.client\.ts$/);

/** Goes in the first element, so nothing that reads the HTML sees another structure. */
const mark = (name: string) => ` data-own-${name.toLowerCase()}`;
const flag = (client: string) => `own_${client.replaceAll("-", "_")}`;

const wrappers = Object.fromEntries([
	...components.map((name) => [
		`components/${name}.tsx`,
		`import { raw, toHtml } from "pancakemd";
import Default from "pancakemd/theme/${name}";
export default (props, context) => raw(toHtml(Default(props, context)).value.replace(/<[a-z][\\w-]*/, (tag) => tag + "${mark(name)}"));`,
	]),
	...clients.map((name) => [
		`components/${name}.client.ts`,
		`import base from "pancakemd/theme/${name}.client";
export default { ...base, setup(element, context) { globalThis.${flag(name)} = true; return base.setup(element, context); } };`,
	]),
]);

/** The kitchen sink with the options on that show the remaining parts. */
function everything(more: Record<string, string> = {}): TestSite {
	const site = testSite({});
	cpSync(join(REPO, "examples/kitchen-sink"), site.root, { recursive: true, filter: (file) => !/node_modules|dist/.test(file) });
	const config = readFileSync(join(site.root, "pancakemd.config.ts"), "utf8");
	const options = `
	socialImages: false,
	printPage: true,
	announcement: "News",
	analytics: { service: "plausible", id: "docs.example.com" },
	comments: { repo: "acme/lantern", repoId: "R_1", category: "Announcements", categoryId: "DIC_1", everywhere: true },
	editLink: "https://example.com/edit/{path}",
	languages: ["en", "nl"],
	versions: [{ label: "2" }, { label: "1", href: "https://example.com/1/" }],
});`;
	const without = config.replace("	socialImages: true,\n", "");
	site.write("pancakemd.config.ts", without.replace(/\}\);\s*$/, options));
	site.write("content/long/index.md", page("Long.", "Long"));
	for (let i = 0; i < 400; i++) {
		site.write(`content/long/page-${i}.md`, page("Text.", `${"A long title ".repeat(12)}${i}`));
	}
	for (const [file, text] of Object.entries(more)) {
		site.write(file, text);
	}
	return site;
}

/** Every page, without the addresses of scripts and styles, whose hashes differ. */
function pages(site: TestSite): Map<string, string> {
	const dist = join(site.root, "dist");
	const found = readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".html") && !file.startsWith("_pancakemd")).sort();
	const assets = /<(?:script|link)[^>]*_pancakemd\/assets[^>]*>(?:<\/script>)?/g;
	const parts = /(_pancakemd\/assets\/\w+)\.\w+\.html/g;
	return new Map(found.map((file) => [file, readFileSync(join(dist, file), "utf8").replace(assets, "").replace(parts, "$1")]));
}

function firstDifference(expected: Map<string, string>, actual: Map<string, string>): string | undefined {
	for (const [file, html] of expected) {
		const other = actual.get(file) ?? "";
		if (html !== other) {
			const at = [...html].findIndex((_, i) => html[i] !== other[i]);
			return `${file}\n- ${html.slice(at - 60, at + 100)}\n+ ${other.slice(at - 60, at + 100)}`;
		}
	}
	return undefined;
}

describe("every default part", () => {
	let plain: Map<string, string>;

	beforeAll(async () => {
		const site = everything();
		await site.build();
		plain = pages(site);
	}, TIMEOUT);

	test("can be wrapped, and every place that shows it uses the wrapper", async () => {
		const site = everything(wrappers);
		await site.build();
		const wrapped = pages(site);
		const all = [...wrapped.values()].join("");
		expect(components.filter((name) => !NOT_IN_HTML.has(name) && !new RegExp(`${mark(name)}[ />]`).test(all))).toEqual([]);
		const unmarked = new Map([...wrapped].map(([file, html]) => [file, html.replace(/ data-own-\w+/g, "")]));
		expect(firstDifference(plain, unmarked)).toBeUndefined();
		const scripts = site.scriptText();
		expect(clients.filter((name) => !scripts.includes(flag(name)))).toEqual([]);
	}, TIMEOUT);

	test("works the same as a full copy", async () => {
		const site = everything();
		const config = await loadConfig(site.root);
		const { log } = console;
		console.log = () => {};
		try {
			eject(config, components, { full: true });
			eject(config, components.filter((name) => clients.includes(name)), { full: true, script: true });
		} finally {
			console.log = log;
		}
		await site.build();
		expect(firstDifference(plain, pages(site))).toBeUndefined();
	}, TIMEOUT);
});

test("components reach each other through pancakemd/components, so an override is found", () => {
	const direct = files.filter((file) => /\.tsx$/.test(file) && /from "\.\/[A-Z]/.test(readFileSync(join(THEME, file), "utf8")));
	expect(direct).toEqual([]);
});

test("every layout part has a file and is in the guide", () => {
	const guide = readFileSync(join(REPO, "docs/content/guide/components.md"), "utf8");
	expect([...LAYOUT_PARTS].filter((name) => !existsSync(join(THEME, `${name}.tsx`)))).toEqual([]);
	expect([...LAYOUT_PARTS].filter((name) => !guide.includes(`\`${name}\``))).toEqual([]);
});
