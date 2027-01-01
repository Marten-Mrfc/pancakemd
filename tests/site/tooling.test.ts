import { describe, expect, test } from "bun:test";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CONFIG_OPTIONS } from "../../packages/pancakemd/src/config-options";
import { ProblemError } from "../../packages/pancakemd/src/diagnostics";
import { preview } from "../../packages/pancakemd/src/preview";
import { eventually, page, testSite } from "../support/site";

const problemsOf = (work: Promise<unknown>) =>
	work.then(
		() => [],
		(error: ProblemError) => error.diagnostics,
	);

describe("where pages come from", () => {
	test("docs/ is used when there is no content/", async () => {
		const project = testSite({ "docs/index.md": page("From docs."), "README.md": "# Not this\n" });
		await project.build();
		expect(project.out("index.html")).toContain("From docs.");
	});

	test("a folder with only a README is a site", async () => {
		const project = testSite({
			"README.md": "# My tool\n\nRead [the guide](guide/setup.md).\n\n![Logo](logo.svg)\n",
			"guide/setup.md": "# Set up\n",
			"logo.svg": "<svg/>",
			"package.json": '{ "name": "tool" }',
			".env": "SECRET=1",
			"src/secret.ts": "export {};",
			"vendor/lib/README.md": "# Vendor\n",
		});
		const report = await project.build();
		expect(report.pages).toBe(2);
		expect(report.warnings).toEqual([]);
		expect(project.out("index.html")).toContain('href="/guide/setup/"');
		expect(existsSync(join(project.root, "dist/logo.svg"))).toBe(true);
		for (const file of ["package.json", "src/secret.ts", ".env", "vendor"]) {
			expect(existsSync(join(project.root, "dist", file))).toBe(false);
		}
		await project.build();
		expect((await project.build()).pages).toBe(2);
	});

	test("dev does not serve files that are not part of the site", async () => {
		const project = testSite({ "README.md": "# Tool\n", ".env": "SECRET=1", "package.json": '{ "name": "tool" }' });
		const { url } = await project.dev();
		for (const path of [".env", "package.json", "%2e%2e%2f%2e%2e%2ftsconfig.json", "node_modules/pancakemd/package.json"]) {
			expect((await fetch(url + path)).status).toBe(404);
		}
	});

	test("an index takes the place of a README, and gives it back", async () => {
		const project = testSite({ "content/README.md": "# Readme\n" });
		const { url } = await project.dev();
		await eventually(url, "Readme");
		project.write("content/index.md", page("The index."));
		await eventually(url, "The index.");
		project.remove("content/index.md");
		await eventually(url, "Readme");
	});
});

test("without an index.md the home address leads to the first page", async () => {
	const project = testSite({ "content/guide/02-later.md": page("B."), "content/guide/01-start.md": page("A."), "pancakemd.config.json": '{ "base": "x" }' });
	await project.build();
	expect(project.out("index.html")).toContain("url=/x/guide/start/");
	const { url } = await project.dev();
	expect((await fetch(url)).url).toEndWith("/x/guide/start/");
});

describe("config", () => {
	test("every option is in config.schema.json, which editors use", async () => {
		const schema = await Bun.file(join(import.meta.dir, "../../packages/pancakemd/config.schema.json")).json();
		expect(Object.keys(schema.properties).sort()).toEqual(["$schema", ...Object.keys(CONFIG_OPTIONS)].sort());
		const types = await Bun.file(join(import.meta.dir, "../../packages/pancakemd/src/types.ts")).text();
		const defaults = [...types.slice(types.indexOf("interface UserConfig")).matchAll(/@default (.+)\n\t \*\/\n\t(\w+)\?:/g)];
		for (const [, value = "", name = ""] of defaults) {
			expect([name, schema.properties[name]?.default ?? JSON.parse(value)]).toEqual([name, JSON.parse(value)]);
		}
		for (const [name, option] of Object.entries<{ default?: unknown }>(schema.properties)) {
			if (option.default !== undefined) {
				expect([name, CONFIG_OPTIONS[name as "title"].accepts(option.default)]).toEqual([name, true]);
			}
		}
	});

	test("wrong options say what is expected and where", async () => {
		const project = testSite({
			"content/index.md": page("Hi."),
			"pancakemd.config.ts": 'export default {\n\ttitle: "x",\n\tport: "80a",\n\tsearch: "no",\n};\n',
		});
		const problems = await problemsOf(project.build());
		expect(problems.map((problem) => problem.message)).toEqual([
			'port needs a whole number from 1 to 65535, got "80a"',
			'search needs true, false or an object such as { synonyms: [["login", "signin"]] }, got "no"',
		]);
	});

	test("the name of an option in another tool gets told where that goes here", async () => {
		const project = testSite({ "content/index.md": page("Hi"), "pancakemd.config.ts": 'export default { baseUrl: "/docs/", sidebar: [], wobble: 1 };' });
		const report = await project.build();
		expect(report.warnings[0]).toContain("has that folder in base");
		expect(report.warnings[1]).toContain("goes in nav");
		expect(report.warnings[2]).toContain("https://pancakemd.com/reference/config/");
	});

	test("an unknown option is a warning with a suggestion", async () => {
		const project = testSite({ "content/index.md": page("Hi."), "pancakemd.config.json": '{ "$schema": "x", "titel": "Docs" }' });
		const report = await project.build();
		expect(report.warnings).toHaveLength(1);
		expect(report.warnings[0]).toContain("unknown option titel. Did you mean title?");
	});

	test("all mistakes show in one run, each with its name and line", async () => {
		const project = testSite({
			"content/index.md": page("Hi."),
			"pancakemd.config.ts": `export default {
	titel: "Docs",
	port: "80",
	site: "https://a.dev/docs",
	styles: ["lost.css"],
	links: [
		{ label: "One", href: "https://a.dev" },
		{ label: "Two", url: "https://b.dev" },
		{ href: "https://c.dev" },
	],
	footer: { columns: [{ title: "More", links: [{ label: "Docs", link: "/" }] }] },
	nav: { guide: ["a", { label: "Help", children: ["b"] }] },
	versions: [{ label: "2", ref: "a" }],
};
`,
		});
		const problems = await problemsOf(project.build());
		const shown = problems.map(({ level, message, line, hint }) => [level, message, line, hint].filter((part) => part !== undefined).join(" | "));
		expect(shown).toEqual([
			"warning | unknown option titel | Did you mean title?",
			'error | port needs a whole number from 1 to 65535, got "80"',
			"error | links[1] has an unknown name url | 8 | Did you mean href?",
			"error | links[2] has no label",
			"warning | footer.columns[0].links[0] has an unknown name link | 11 | Did you mean href?",
			"error | nav.guide[1] has an unknown name children | 12 | Did you mean items?",
			"error | the style lost.css does not exist",
			'error | "site" is the address without a folder. Use site: "https://a.dev" and base: "/docs".',
			expect.stringContaining('error | "versions" needs exactly one entry without "ref"'),
		]);
	});

	test("a JSON config works", async () => {
		const project = testSite({ "content/index.md": page("Hi."), "pancakemd.config.json": '{ "title": "From JSON" }' });
		await project.build();
		expect(project.out("index.html")).toContain("From JSON");
	});

	test("dev follows a changed config and survives a broken one", async () => {
		const project = testSite({ "content/index.md": page("Hi."), "pancakemd.config.ts": 'export default { title: "One" };\n' });
		const { url } = await project.dev();
		await eventually(url, "<title>One</title>");
		project.write("pancakemd.config.ts", 'export default { title: "Two" };\n');
		await eventually(url, "<title>Two</title>");
		project.write("pancakemd.config.ts", "export default { title: \n");
		await Bun.sleep(200);
		await eventually(url, "<title>Two</title>");
		project.write("pancakemd.config.ts", 'export default { title: "Three" };\n');
		await eventually(url, "<title>Three</title>");
		rmSync(join(project.root, "pancakemd.config.ts"));
		await eventually(url, "<title>Site");
	});
});

describe("errors", () => {
	const THROWS = "export default (props: { name?: string }) => {\n\treturn <b>{props.name!.length}</b>;\n};\n";

	test("a component that throws fails the build and names its line, and the other pages are still checked", async () => {
		const project = testSite({
			"content/index.mdx": page("<Broken />"),
			"content/other.mdx": page("<Broken />\n\n<Tabz />"),
			"components/Broken.tsx": THROWS,
		});
		const problems = await problemsOf(project.build());
		const failed = problems.filter((problem) => problem.code === "component/failed");
		expect(failed).toHaveLength(2);
		expect(failed[0]?.file).toBe(join(project.root, "components/Broken.tsx"));
		expect(failed[0]?.line).toBe(2);
		expect(problems.find((problem) => problem.code === "component/unknown")).toMatchObject({ line: 7, hint: "Did you mean <Tabs>?" });
	});

	test("dev keeps the rest of the page and explains the error", async () => {
		const project = testSite({ "content/index.mdx": page("Before.\n\n<Broken />\n\nAfter."), "components/Broken.tsx": THROWS });
		const { url } = await project.dev();
		const html = await eventually(url, 'data-pc-error="Broken"');
		expect(html).toContain("After.");
		expect(html).toContain("components/Broken.tsx");
		project.write("components/Broken.tsx", "export default () => <b>fixed</b>;\n");
		expect(await eventually(url, ">fixed</b>")).not.toContain("data-pc-error");
	});

	test("dev starts with a component that does not parse", async () => {
		const project = testSite({ "content/index.md": page("Hi."), "components/Footer.tsx": "export default (" });
		const { url } = await project.dev();
		expect(await eventually(url, "Hi.")).toContain("Footer.tsx could not be loaded");
	});

	test("only pages of the dev server can open files", async () => {
		const project = testSite({ "content/index.md": page("Hi.") });
		const { url } = await project.dev();
		const open = (origin: string) => fetch(`${url}__pancakemd/open`, { method: "POST", headers: { origin }, body: '{"file":"/etc/passwd"}' });
		expect((await open("https://evil.example")).status).toBe(403);
		expect((await open(new URL(url).origin)).status).toBe(404);
	});

	test("other websites cannot read the dev server", async () => {
		const project = testSite({ "content/index.md": page("Hi.") });
		const { url } = await project.dev();
		const host = (name: string) => fetch(url, { headers: { host: name } });
		expect((await host("evil.example")).status).toBe(403);
		expect((await host("localhost.evil.example")).status).toBe(403);
		expect((await host(`127.0.0.1:${new URL(url).port}`)).status).toBe(200);
		const socket = { connection: "Upgrade", upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" };
		const live = await fetch(`${url}__pancakemd/live`, { headers: { ...socket, origin: "https://evil.example" } });
		expect(live.status).toBe(403);
	});

	test("odd addresses stay on the server and inside the site", async () => {
		const project = testSite({ "content/index.md": page("Hi."), "content/guide.md": page("Guide."), "secret.txt": "SECRET" });
		await project.build();
		const site = await project.dev();
		const built = await preview(project.root, { quiet: true });
		for (const { url } of [site, built]) {
			const moved = await fetch(`${url}/guide`, { redirect: "manual" });
			expect(moved.headers.get("location")).toBe("/guide/");
			expect((await fetch(`${url}%E0%A4%A`)).status).toBe(400);
			for (const path of ["..%2fsecret.txt", "..%5csecret.txt", "%2e%2e/secret.txt", "guide/..%2f..%2fsecret.txt"]) {
				expect((await fetch(url + path)).status).toBe(404);
			}
		}
		await built.stop();
	});
});
