import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { preview } from "../../packages/pancakemd/src/preview";
import { vercelConfig } from "../../packages/pancakemd/src/publish/hosts";
import { testSite } from "../support/site";

const CONFIG = 'export default { title: "Docs", description: "All about lamps.", site: "https://docs.example.com", base: "/v1/" };\n';

describe("files for agents", () => {
	test("copies are plain Markdown with full addresses", async () => {
		const project = testSite({
			"pancakemd.config.ts": CONFIG,
			"variables.yml": 'version: "2.4"\n',
			"content/index.md": "---\ntitle: Home\n---\n\nRead [the guide](./guide/start.mdx#install) or :var[version].\n",
			"content/guide/start.mdx":
				'---\ntitle: Start\ndescription: First steps\n---\nimport { Tab } from "x";\n\n<Tab label="Linux">Run it.</Tab>\n\n:::warning[Careful]\nHot.\n:::\n\n[Home](/) and ![Lamp](./my%20lamp.png)\n',
			"content/guide/my lamp.png": "x",
		});
		await project.build();
		const pointer = "All pages of this documentation: [llms.txt](https://docs.example.com/v1/llms.txt)";
		expect(project.out("llms-full.txt")).not.toContain("All pages of this documentation");
		expect(project.out("index.md")).toBe(
			`# Home\n\n${pointer}\n\nRead [the guide](https://docs.example.com/v1/guide/start.md#install) or 2.4.\n`,
		);
		expect(project.out("guide/start.md")).toBe(
			[
				`# Start\n\n> First steps\n\n${pointer}\n\n**Linux**\n\nRun it.\n\n> **Warning:** Careful\n>\n> Hot.\n`,
				"[Home](https://docs.example.com/v1/index.md) and ![Lamp](https://docs.example.com/v1/guide/my%20lamp.png)\n",
			].join("\n"),
		);
	});

	test("llms.txt describes every page, also without a description", async () => {
		const project = testSite({
			"pancakemd.config.ts": CONFIG,
			"content/index.md": "---\ntitle: Home\n---\n\nEverything **about** lamps.\n",
			"content/guide/index.md": "---\ntitle: The guide\n---\n\nHi.\n",
		});
		await project.build();
		const text = project.out("llms.txt");
		expect(text).toStartWith("# Docs\n\n> All about lamps.\n");
		expect(text).toContain("- [Home](https://docs.example.com/v1/index.md): Everything about lamps.\n");
		expect(text).toContain("## The guide\n\n- [The guide](https://docs.example.com/v1/guide/index.md): Hi.\n");
	});

	test("copies say what the page shows around its text", async () => {
		const project = testSite({
			"content/data/authors.yml": "ada:\n  name: Ada Lovelace\n  title: Maintainer\n",
			"content/data/tags.yml": "lamps:\n  label: Lamps and bulbs\n",
			"content/blog/dim.md": "---\ntitle: Dimming\ndate: 2026-12-18\nauthors: [ada, Bo]\ntags: [lamps]\n---\n\nText.\n",
			"content/glossary/index.md": "---\ntitle: Terms\n---\n\n<Glossary />\n",
			"content/glossary/scene.md": "---\ntitle: Scene\ndescription: Saved levels.\naliases: [preset]\n---\n\nText.\n",
			"content/index.md": "---\ntitle: Home\n---\n\nHi.\n",
		});
		await project.build();
		expect(project.out("blog/dim.md")).toContain("Published 2026-12-18 by Ada Lovelace (Maintainer), Bo. Tags: Lamps and bulbs\n");
		expect(project.out("glossary/index.md")).toContain("- **[Scene](/glossary/scene.md)** (also preset): Saved levels.\n");
		expect(project.out("glossary/scene.md")).toContain("Also called: preset\n");
		expect(project.out("index.html")).toContain("All pages: /llms.txt This page: /index.md");
		expect(project.out("_headers")).toContain('/*\n  Link: </llms.txt>; rel="describedby"; type="text/plain"');
	});

	test("an agent that asks for Markdown gets it at the address of the page", async () => {
		const project = testSite({ "content/index.md": "Home.\n", "content/guide/start.md": "---\ntitle: Start\n---\n\nGo.\n", "content/more/index.md": "More.\n" });
		await project.build();
		const site = await project.dev();
		const built = await preview(project.root, { quiet: true });
		const asks = { accept: "text/markdown, text/html;q=0.9, */*" };
		for (const { url } of [site, built]) {
			for (const [path, text] of [["", "Home."], ["guide/start/", "Go."], ["more/", "More."]]) {
				const response = await fetch(url + path, { headers: asks });
				expect(response.headers.get("content-type")).toStartWith("text/markdown");
				expect(await response.text()).toContain(`\n\n${text}\n`);
			}
			for (const accept of ["text/html,*/*", "text/html, text/markdown;q=0.5"]) {
				expect((await fetch(url, { headers: { accept } })).headers.get("content-type")).toStartWith("text/html");
			}
		}
		await built.stop();
	});

	test("Vercel sends the copy to a request that asks for Markdown", () => {
		const { routes } = vercelConfig({ base: "/", redirects: [], markdown: true, indexes: ["", "more/"] }) as { routes: { src?: string; dest?: string; has?: unknown }[] };
		const asked = routes.filter((route) => route.has);
		const copyOf = (path: string) => {
			const route = asked.find(({ src }) => new RegExp(src ?? "").test(path));
			return route && path.replace(new RegExp(route.src ?? ""), route.dest ?? "");
		};
		expect(["/", "/more/", "/guide/start/"].map(copyOf)).toEqual(["/index.md", "/more/index.md", "/guide/start.md"]);
	});

	test("a page with llms: false is in none of them", async () => {
		const project = testSite({
			"content/index.md": "---\ntitle: Home\n---\n\n[Secret](./secret.md)\n",
			"content/secret.md": "---\ntitle: Secret\nllms: false\n---\n\nHidden words.\n",
		});
		await project.build();
		expect(existsSync(join(project.root, "dist/secret.md"))).toBe(false);
		expect(project.out("llms.txt")).not.toContain("secret");
		expect(project.out("llms-full.txt")).not.toContain("Hidden words");
		expect(project.out("index.md")).toContain("[Secret](/secret/)");
		expect(project.out("secret/index.html")).not.toContain("text/markdown");
		expect(project.out("index.html")).toContain('<link rel="alternate" type="text/markdown" href="/index.md">');
	});

	test("a large site gets an llms.txt per category", async () => {
		const pages = Array.from({ length: 101 }, (_, i) => [
			[`content/a/p${i}.md`, `---\ntitle: A${i}\n---\n\nText a${i}.\n`],
			[`content/b/p${i}.md`, `---\ntitle: B${i}\n---\n\nText b${i}.\n`],
		]).flat();
		const project = testSite({ "content/index.md": "---\ntitle: Home\n---\n\nHi.\n", ...Object.fromEntries(pages) });
		await project.build();
		expect(project.out("llms.txt")).toContain("- [a: list of 101 pages](/a/llms.txt)");
		expect(project.out("llms.txt")).not.toContain("p7.md");
		expect(project.out("a/llms.txt")).toContain("- [A7](/a/p7.md): Text a7.");
		expect(project.out("a/llms-full.txt")).toContain("Text a7.");
		expect(project.out("a/llms-full.txt")).not.toContain("Text b7.");
	});
});
