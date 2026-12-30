import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { testSite } from "../support/site";

const PAGE = "---\ntitle: Home\n---\n\nHello **there**.\n";

describe("build", () => {
	test("one Markdown file is enough", async () => {
		const project = testSite({ "content/index.md": PAGE });
		const report = await project.build();
		expect(report.pages).toBe(1);
		expect(report.warnings).toEqual([]);
		expect(project.out("index.html")).toContain("Hello <strong>there</strong>.");
		expect(readdirSync(project.root).sort()).toEqual(["content", "dist", "node_modules"]);
	});

	test("writes the generated files", async () => {
		const project = testSite({
			"content/index.md": PAGE,
			"pancakemd.config.ts": 'export default { title: "Docs", site: "https://docs.example.com/" };\n',
		});
		await project.build();
		for (const file of ["404.html", "index.md", "llms.txt", "llms-full.txt", "sitemap.xml"]) {
			expect(existsSync(join(project.root, "dist", file))).toBe(true);
		}
		expect(project.out("sitemap.xml")).toContain("<loc>https://docs.example.com/</loc>");
	});

	test("links in the config follow the base path", async () => {
		const project = testSite({
			"content/index.md": PAGE,
			"pancakemd.config.ts": `export default {
				base: "/docs/",
				links: [{ label: "Lamps", href: "/lamps/" }, { label: "Old", href: "/docs/old/" }, { label: "Both", items: [{ label: "Dimmers", href: "/dimmers/" }] }],
				footer: { columns: [{ title: "More", links: [{ label: "Text", href: "/llms.txt" }, { label: "Shop", href: "https://example.com/" }] }] },
				announcement: { text: "New", href: "/news/" },
			};`,
		});
		await project.build();
		const html = project.out("index.html");
		for (const href of ["/docs/lamps/", "/docs/old/", "/docs/dimmers/", "/docs/llms.txt", "https://example.com/", "/docs/news/"]) {
			expect(html).toContain(`href="${href}"`);
		}
	});

	test("links and assets follow the base path", async () => {
		const project = testSite({
			"content/index.md": "---\ntitle: Home\n---\n\n[Guide](./guide/start.md)\n",
			"content/guide/start.md": "---\ntitle: Start\n---\n\n[Back](../index.md)\n",
			"pancakemd.config.ts": 'export default { title: "Docs", base: "manual" };\n',
		});
		await project.build();
		expect(project.out("index.html")).toContain('href="/manual/guide/start/"');
		expect(project.out("index.html")).toMatch(/src="\/manual\/_pancakemd\/assets\/parts-\w+\/client\.js"/);
		expect(project.out("guide/start/index.html")).toContain('href="/manual/"');
	});

	test("an unknown component is a warning that names the file", async () => {
		const project = testSite({ "content/index.mdx": "---\ntitle: Home\n---\n\n<Nope>\n\nStill here.\n\n</Nope>\n" });
		const report = await project.build();
		expect(report.warnings.join("\n")).toContain("index.mdx");
		expect(report.warnings.join("\n")).toContain("Nope");
		expect(project.out("index.html")).toContain("Still here.");
	});

	test("an unknown directive stays in its sentence, as it was written", async () => {
		const lines = [
			"Text :foo[**bar** & co]{x=1} and more.",
			"Then <Nope /> and <Nope>some *words*</Nope> here.",
			"::missing[Leaf]{size=2}",
			":::empty\n:::",
			":::full[A **title**]\nInside.\n:::",
		];
		const project = testSite({ "content/index.mdx": `---\ntitle: Home\n---\n\n${lines.join("\n\n")}\n` });
		const report = await project.build();
		const html = project.out("index.html");
		expect(html).toContain('<p>Text <span data-pc-unknown="foo">:foo[**bar** &amp; co]{x=1}</span> and more.</p>');
		expect(html).toContain('<p>Then <span data-pc-unknown="Nope">&lt;Nope&gt;</span> and <span data-pc-unknown="Nope">some <em>words</em></span> here.</p>');
		expect(html).toContain('<p data-pc-unknown="missing">::missing[Leaf]{size=2}</p>');
		expect(html).toContain('<p data-pc-unknown="empty">:::empty</p>');
		expect(html).toMatch(/<div data-pc-unknown="full"><p>A <strong>title<\/strong><\/p>\s*<p>Inside\.<\/p>\s*<\/div>/);
		expect(report.warnings.join("\n")).toContain('unknown directive "foo"');
	});

	test("refuses to build over the project", async () => {
		const project = testSite({ "content/index.md": PAGE, "pancakemd.config.ts": 'export default { title: "x", out: "." };\n' });
		await expect(project.build()).rejects.toThrow("Refusing to build");
	});

	test("refuses to empty a folder it did not make", async () => {
		const config = (out: string) => `export default { title: "x", out: "${out}" };\n`;
		const project = testSite({ "content/index.md": PAGE, "pancakemd.config.ts": config("content"), "notes/todo.txt": "Keep me." });
		await expect(project.build()).rejects.toThrow("it would delete");
		project.write("pancakemd.config.ts", config("notes"));
		await expect(project.build()).rejects.toThrow("files that PancakeMD did not make");
		mkdirSync(join(project.root, "pages/.git"), { recursive: true });
		project.write("pancakemd.config.ts", config("pages"));
		await expect(project.build()).rejects.toThrow("git repository");
		expect(await project.read("content/index.md")).toBe(PAGE);
		expect(await project.read("notes/todo.txt")).toBe("Keep me.");
	});

	test("empties an earlier build, and accepts an empty folder", async () => {
		const project = testSite({ "content/index.md": PAGE, "dist/.gitkeep": "" });
		await project.build();
		writeFileSync(join(project.root, "dist/old.html"), "Old.");
		await project.build();
		expect(existsSync(join(project.root, "dist/old.html"))).toBe(false);
		expect(project.out("index.html")).toContain("there");
	});

	test("a user component replaces the theme's", async () => {
		const project = testSite({
			"content/index.md": "---\ntitle: Home\n---\n\n:::note\nBody.\n:::\n",
			"components/Aside.tsx":
				'import type { ComponentProps } from "pancakemd";\n\nexport default (props: ComponentProps) => <section class="mine">{props.children}</section>;\n',
		});
		await project.build();
		expect(project.out("index.html")).toMatch(/<section class="mine">\s*<p>Body.<\/p>/);
	});
});
