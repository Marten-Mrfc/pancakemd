import { expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { LAYOUT_PARTS } from "../../packages/pancakemd/src/components";
import { CONFIG_OPTIONS } from "../../packages/pancakemd/src/config-options";
import { build } from "../../packages/pancakemd/src/build";
import { helpText } from "../support/help-text";
import { sampleProblems } from "../support/samples";
import { testSite } from "../support/site";
import { tutorialFiles } from "../support/tutorial";
import directives from "../../packages/pancakemd/theme/directives";

const DOCS = join(import.meta.dir, "../../docs/content");
const THEME = join(import.meta.dir, "../../packages/pancakemd/theme");

/** Parts of other components, and what a page gets by itself. */
const NOT_ON_THEIR_OWN = new Set(["AiDisclosure", "Byline", "CopyButton", "Field", "NotFound", "Operation", "PrintPage", "Samples", "RequestForm"]);

const read = (path: string) => readFileSync(join(DOCS, path), "utf8");
const pages = (folder: string) => readdirSync(join(DOCS, folder)).filter((file) => file.endsWith(".md") && file !== "index.md");
const kebabCase = (name: string) => name.replace(/(?<=[a-z0-9])[A-Z]/g, (letter) => `-${letter}`).toLowerCase();

test.each(["guide", "components", "reference"])("the overview of %s links to every page in it", (folder) => {
	const overview = read(`${folder}/index.md`);
	const listsItself = /^::pages$/m.test(overview);
	expect(pages(folder).filter((file) => !listsItself && !overview.includes(`(./${file})`))).toEqual([]);
});

test("every config option is explained", () => {
	const text = read("reference/01-config.md");
	const listed = [...text.matchAll(/only="([^"]+)"/g)].flatMap(([, names = ""]) => names.split(/,\s*/));
	expect(Object.keys(CONFIG_OPTIONS).filter((name) => !listed.includes(name) && !text.includes(`| \`${name}`))).toEqual([]);
});

test("every component is shown", () => {
	const text = ["components", "guide"].flatMap((folder) => pages(folder).map((file) => read(`${folder}/${file}`))).join("\n");
	const missing = readdirSync(THEME)
		.flatMap((file) => /^([A-Z]\w+)\.tsx$/.exec(file)?.[1] ?? [])
		.filter((name) => !LAYOUT_PARTS.has(name) && !NOT_ON_THEIR_OWN.has(name))
		.filter((name) => !namesOf(name).some((word) => new RegExp(`(?:<|:|\`\`\`)${word}\\b`).test(text)));
	expect(missing).toEqual([]);
});

/** Code blocks whose language is not the name of the component. */
const LANGUAGES: Record<string, string> = { Diagram: "mermaid" };

/** The tag, the directives and the code language that make a component. */
function namesOf(component: string): string[] {
	const aliases = Object.entries(directives).filter(([, name]) => name === component);
	return [component, kebabCase(component), ...aliases.map(([directive]) => directive), LANGUAGES[component] ?? component];
}

test("commands in the docs work for someone with only Node", () => {
	const files = readdirSync(DOCS, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".md"));
	expect(files.filter((file) => /\bbunx\b|setup-bun/.test(read(file)))).toEqual([]);
});

test("the site of the tutorial builds without a warning", async () => {
	const files = tutorialFiles();
	expect(Object.keys(files).sort()).toEqual(["components/brand.css", "content/guide/01-install.md", "content/guide/02-first-lamp.md", "content/index.md"]);
	const { warnings, pages } = await build(testSite(files).root, {});
	expect(warnings).toEqual([]);
	expect(pages).toBe(3);
});

test("the options of a command are those that it has", () => {
	const shown = readdirSync(join(DOCS, "_terminal")).flatMap((file) => /^help-(.+)\.txt$/.exec(file)?.[1] ?? []);
	expect(shown.filter((command) => read(`_terminal/help-${command}.txt`) !== helpText(command))).toEqual([]);
	expect(shown.length).toBeGreaterThan(5);
}, 30_000);

test("files of the theme that the components pages name exist", () => {
	const text = pages("components").map((file) => read(`components/${file}`)).join("\n");
	const names = [...text.matchAll(/The (?:looks|files) are [^\n]*|has the looks of[^\n]*/g)].flatMap(([line]) => [...line.matchAll(/`([A-Z]\w+\.(?:css|client\.ts))`/g)].map(([, file = ""]) => file));
	const ejected = [...text.matchAll(/pancakemd eject ([A-Z]\w+)/g)].map(([, name]) => `${name}.css`);
	expect([...new Set([...names, ...ejected])].filter((file) => !existsSync(join(THEME, file)))).toEqual([]);
});

test("configs and components in the docs have the right types", async () => {
	const files = readdirSync(DOCS, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".md"));
	const { count, problems } = await sampleProblems(Object.fromEntries(files.map((file) => [file, read(file)])));
	expect(problems).toEqual([]);
	expect(count).toBeGreaterThan(40);
}, 30_000);
