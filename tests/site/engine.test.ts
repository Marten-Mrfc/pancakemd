import { describe, expect, test } from "bun:test";
import { mkdirSync, renameSync } from "node:fs";
import { basename, join } from "node:path";
import { createEngine } from "../../packages/pancakemd/src/native";
import { eventually, page, testSite } from "../support/site";

describe("links", () => {
	test("reports broken links, anchors and files with a suggestion", async () => {
		const project = testSite({
			"pancakemd.config.ts": 'export default { base: "/v1/" };',
			"content/index.md": page(
				[
					"[a](./docs/setpu.md) [b](docs/01-setup.md#instal) [c](/docs/setup/#install)",
					"[d](/v1/docs/setup) [e](docs/setup.md?x=1#own) [f](#nope) ![g](./missing.png)",
					"[h](./docs/my%20file.pdf) [i](https://a.dev/x) [j](./docs/setup.md#from-directive)",
				].join("\n"),
			),
			"content/docs/01-setup.md": page(
				"## Install\n\n## Other {#own}\n\n:::note{#from-directive}\nx\n:::\n\n[home](../index.md)",
				"Setup",
			),
			"content/docs/my file.pdf": "x",
		});
		const { warnings } = await project.build();
		expect(warnings).toEqual([
			"index.md:5: links to ./docs/setpu.md, which does not exist. Did you mean ./docs/01-setup.md?",
			"index.md:5: links to docs/01-setup.md#instal, but docs/01-setup.md has no heading or id #instal. Did you mean #install?",
			"index.md:6: links to #nope, but this page has no such heading or id",
			"index.md:6: ./missing.png does not exist",
		]);
		const html = project.out("index.html");
		expect(html).toContain('href="/v1/docs/setup/"');
		expect(html).toContain('href="/v1/docs/setup/?x=1#own"');
		expect(html).toContain('href="/v1/docs/my%20file.pdf"');
		expect(project.out("docs/setup/index.html")).toContain('href="/v1/"');
	});

	test("two files with one address are an error, and one of them wins", async () => {
		const project = testSite({
			"content/index.md": page("Hi."),
			"content/docs/01-a.md": page("First.", "A"),
			"content/docs/a.md": page("Second.", "A"),
		});
		const { warnings, pages } = await project.build();
		expect(pages).toBe(2);
		expect(warnings).toEqual([
			"docs/a.md: docs/a.md and docs/01-a.md would both become /docs/a/. Only docs/01-a.md is published. Rename one of the two files.",
		]);
		expect(project.out("docs/a/index.html")).toContain("First.");
	});
});

describe("titles", () => {
	test("come from the frontmatter, the first heading or the file name", async () => {
		const project = testSite({
			"content/index.md": "Welcome.\n",
			"content/docs/01-getting-started.md": "# Start *here*\n\nText.\n\n## Next\n",
			"content/docs/02-more_options.md": "Text.\n",
			"content/docs/03-same.md": "---\ntitle: Same\n---\n# Same\n\nText.\n",
		});
		const { warnings } = await project.build();
		expect(warnings).toEqual([]);
		const heading = (file: string) => [...project.out(file).matchAll(/<h1[^>]*>(.*?)<\/h1>/gs)].map((m) => m[1]);
		expect(heading("index.html")).toEqual(["Home"]);
		expect(heading("docs/getting-started/index.html")).toEqual(["Start here"]);
		expect(heading("docs/more_options/index.html")).toEqual(["More options"]);
		expect(heading("docs/same/index.html")).toEqual(["Same"]);
		expect(project.out("docs/getting-started.md")).toBe("# Start here\n\nAll pages of this documentation: [llms.txt](/llms.txt)\n\nText.\n\n## Next\n");
	});
});

describe("drafts", () => {
	test("leave nothing behind in a build and are visible in dev", async () => {
		const project = testSite({
			"content/index.md": page("[soon](./secret.md) ![b](./both.png)"),
			"content/secret.md": "---\ntitle: Secret\ndraft: true\n---\n![a](./only.png) ![b](./both.png)\n",
			"content/only.png": "a",
			"content/both.png": "b",
		});
		const { warnings } = await project.build();
		expect(warnings).toEqual(["index.md:5: links to ./secret.md, which is a draft and not part of the build"]);
		expect(() => project.out("secret/index.html")).toThrow();
		expect(() => project.out("secret.md")).toThrow();
		expect(() => project.out("only.png")).toThrow();
		expect(project.out("both.png")).toBe("b");
		const { url } = await project.dev();
		await eventually(`${url}secret/`, "Secret");
	});
});

describe("shared content", () => {
	const files = {
		"content/index.md": page('::include{file="./_shared/install.md" tool=npm}\n\n[there](#install-it)'),
		"content/_shared/install.md": "---\nnote: ignored\n---\n## Install it\n\nRun :var[tool] and see [next](../next.md).\n",
		"content/next.md": page("Next.", "Next"),
	};

	test("joins the page with its headings, links and variables", async () => {
		const project = testSite(files);
		const { warnings, pages } = await project.build();
		expect(warnings).toEqual([]);
		expect(pages).toBe(2);
		const html = project.out("index.html");
		expect(html).toContain("Run npm and see");
		expect(html).toContain('href="/next/"');
		expect(html).toContain('href="#install-it"');
	});

	test("explains a loop and a missing file", async () => {
		const project = testSite({
			"content/index.md": page("::include{file=./_a.md}\n\n::include{file=./_none.md}"),
			"content/_a.md": "::include{file=./_b.md}\n",
			"content/_b.md": "text\n\n::include{file=./_a.md}\n",
		});
		const { warnings } = await project.build();
		expect(warnings).toEqual([
			"_b.md:3: ./_a.md includes itself: index.md → _a.md → _b.md → _a.md",
			"index.md:7: there is no file content/_none.md to include",
		]);
	});

	test("updates every page that uses it", async () => {
		const project = testSite(files);
		const { url } = await project.dev();
		project.write("content/_shared/install.md", "Changed.\n");
		await eventually(url, "Changed.");
	});
});

describe("page references", () => {
	test("a component with `to` knows the page it points at, also after an edit", async () => {
		const project = testSite({
			"content/index.md": page('::ref{to="./a.md#x"}'),
			"content/a.md": "---\ntitle: Alpha\ndescription: One.\n---\n\n## X\n",
			"components/Ref.tsx":
				"export default ({ target }) => <a href={target.href}>{target.title}: {target.description}</a>;\n",
		});
		await project.build();
		expect(project.out("index.html")).toContain('<a href="/a/#x">Alpha: One.</a>');
		const { url } = await project.dev();
		project.write("content/a.md", "# Beta\n\nFirst words.\n\n## X\n");
		await eventually(url, "Beta: First words.");
	});
});

describe("dev", () => {
	test("a renamed folder, a variable and a sidebar field reach the pages", async () => {
		const project = testSite({
			"variables.yml": "v: one\n",
			"content/index.md": page("Version :var[v]."),
			"content/docs/a.md": page("Text.", "Alpha"),
			"content/docs/b.md": page("Text.", "Beta"),
		});
		const { url } = await project.dev();
		project.write("variables.yml", "v: two\n");
		await eventually(url, "Version two.");
		await eventually(`${url}docs/b/`, 'href="/docs/a/"');
		project.write("content/docs/a.md", "---\ntitle: Alpha\nsidebar: false\n---\nText.\n");
		const started = performance.now();
		while ((await (await fetch(`${url}docs/b/`)).text()).includes('href="/docs/a/"')) {
			expect(performance.now() - started).toBeLessThan(5000);
			await Bun.sleep(20);
		}
		mkdirSync(join(project.root, "content/more"));
		renameSync(join(project.root, "content/docs"), join(project.root, "content/more/docs"));
		await eventually(`${url}more/docs/b/`, "Beta");
		await eventually(`${url}docs/b/`, "Page not found");
	});
});

test("links names in code to the page that explains them, and checks that page", async () => {
	const site = testSite({
		"pancakemd.config.ts": 'export default { base: "/docs/", code: { links: { lamp: "lamps.md", gone: "lost.md" } } };',
		"content/index.md": page("`lamp()` and `gone`"),
		"content/lamps.md": page("`lamp`"),
	});
	const { warnings } = await site.build();
	expect(warnings).toEqual(["pancakemd.config.ts: links to lost.md, which does not exist"]);
	expect(site.out("index.html")).toContain('<a href="/docs/lamps/"><code>lamp()</code></a>');
});

test("line endings from Windows change nothing", async () => {
	const files = {
		"content/index.md": page(
			"Some text\nthat goes on.  \nA break.\n\n:::note[Title]\n\n- One\n- Two\n\n:::\n\n```ts title=\"a.ts\"\nconst a = 1;\n\nconst b = 2;\n```\n\n| A | B |\n| - | - |\n| 1 | :var[size] |",
			"Lines",
		),
		"content/guide/setup.mdx": "---\ntitle: Setup\ndescription: >\n  Two\n  lines.\n---\n\n<Card title=\"A\">\n\nInside.\n\n</Card>\n",
		"content/public/raw.txt": "one\ntwo\n",
		"variables.yml": "size: 5 cm\n",
		"pancakemd.config.ts": 'export default { title: "Lamps" };\n',
	};
	const windows = Object.fromEntries(Object.entries(files).map(([file, text]) => [file, text.replaceAll("\n", "\r\n")]));
	const [unix, dos] = [testSite(files), testSite(windows)];
	const [first, second] = [await unix.build(), await dos.build()];
	expect(second.warnings).toEqual(first.warnings);
	for (const file of ["index.html", "index.md", "guide/setup/index.html", "guide/setup.md", "llms.txt"]) {
		expect(dos.out(file).replaceAll(basename(dos.root), "x")).toBe(unix.out(file).replaceAll(basename(unix.root), "x"));
	}
	expect(dos.out("raw.txt")).toBe("one\r\ntwo\r\n");
});

describe("data files", () => {
	const files = {
		"content/index.md": page("::prices"),
		"content/data/prices.yml": "- name: Basic\n  price: 5\n",
		"components/Prices.tsx":
			"export default (_props, { data }) => <ul>{data.prices.map((p) => <li>{p.name}: {p.price}</li>)}</ul>;\n",
	};

	test("reach components, also after an edit", async () => {
		const project = testSite(files);
		await project.build();
		expect(project.out("index.html")).toContain("<li>Basic: 5</li>");
		const { url } = await project.dev();
		project.write("content/data/prices.yml", "- name: Basic\n  price: 6\n");
		await eventually(url, "<li>Basic: 6</li>");
	});

	test("a mistake in one stops the build and names the file", async () => {
		const project = testSite({ ...files, "content/data/prices.yml": "a: [1\n" });
		await expect(project.build()).rejects.toThrow(/prices\.yml: the file could not be read/);
	});
});

describe("typography", () => {
	const text = page('It\'s "fine"... `"code"`', "What's new");

	test("quotes and dashes follow the language of the site", async () => {
		const site = testSite({ "content/index.md": text });
		await site.build();
		expect(site.out("index.html")).toContain('It’s “fine”… <code>"code"</code>');
		expect(site.out("index.html")).toContain("<h1>What’s new</h1>");
	});

	test("can be switched off", async () => {
		const site = testSite({ "content/index.md": text, "pancakemd.config.ts": "export default { typography: false };" });
		await site.build();
		expect(site.out("index.html")).toContain('It\'s "fine"...');
	});
});

test("the suggestion for a broken link follows pages that come and go", () => {
	const project = testSite({ "content/index.md": page("[x](./setpu.md)"), "content/setup.md": page("One.") });
	const engine = createEngine({ contentDir: join(project.root, "content"), base: "/", git: false });
	engine.load();
	const hints = () => (JSON.parse(engine.diagnostics()) as { hint?: string }[]).map(({ hint }) => hint);
	expect(hints()).toEqual(["Did you mean ./setup.md?"]);
	renameSync(join(project.root, "content/setup.md"), join(project.root, "content/other.md"));
	engine.update(["setup.md"]);
	engine.update(["other.md"]);
	expect(hints()).toEqual([undefined]);
	project.write("content/setpu2.md", page("Two."));
	engine.update(["setpu2.md"]);
	expect(hints()).toEqual(["Did you mean ./setpu2.md?"]);
});

test("footnotes of a page and an included file can have the same name", async () => {
	const site = testSite({
		"content/index.md": page("One[^1].\n\n::include{file=./_a.md}\n\n[^1]: Mine"),
		"content/_a.md": "Two[^1].\n\n[^1]: Theirs\n",
	});
	expect((await site.build()).warnings).toEqual([]);
	expect(site.out("index.html")).toMatch(/id="fn-1"><p>Mine [\s\S]*id="fn-2"><p>Theirs /);
	expect(site.out("index.md")).toContain("[^_a-1]: Theirs\n\n[^1]: Mine");
});
