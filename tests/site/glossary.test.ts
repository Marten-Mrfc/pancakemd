import { expect, test } from "bun:test";
import { eventually, page, testSite } from "../support/site";

const SCENE = "---\ntitle: Scene\naliases: [light scene]\ndescription: A saved combination.\n---\n\nA scene holds a level.\n";
const LEVEL = "---\ntitle: Level\ndescription: From 0 to 100.\n---\n\nText.\n";
const TERM = /<a class="pc-term"[^>]*data-term="(\w+)"[^>]*>([^<]*)<\/a>/g;

const marked = (html: string) => [...html.matchAll(TERM)].map(([, id, text]) => `${id}: ${text}`);
const unmarked = (source: string) => source.replace("---\n", "---\nmark: false\n");

async function build(files: Record<string, string>) {
	const site = testSite({ "content/glossary/scene.md": SCENE, "content/glossary/level.md": LEVEL, ...files });
	const { warnings } = await site.build();
	expect(warnings).toEqual([]);
	return site;
}

test("marks the first use in running text, and nothing that a component or link reads", async () => {
	const site = await build({
		"content/index.md": page(
			"## A scene\n\n[a scene](./b.md) `scene` <a href='/b/'>scene</a> <button>scene</button>\n\n<details>\n<summary>Scene</summary>\n\nA scene\n\n</details>\n\n| scene |\n|---|\n| level |\n\n:::wizard[Which scene?]\n- Scene → level\n- Other → level\n:::\n\n:::note[Scene]\nTwo **light scenes** with \"levels\", then a scene.\n:::",
		),
		"content/b.md": page("A :term[scene], a scene and :term[scenes].\n\n- A level"),
	});
	expect(marked(site.out("index.html"))).toEqual(["scene: light scenes", "level: levels"]);
	expect(site.out("index.html").match(/id="tip-scene"/g)).toHaveLength(1);
	expect(marked(site.out("b/index.html"))).toEqual(["scene: scene", "scene: scenes", "level: level"]);
	expect(marked(site.out("glossary/scene/index.html"))).toEqual(["level: level"]);
	expect(site.out("b.md")).toContain("- A level");
});

test("stays off for a word, a page or the whole site", async () => {
	const files = {
		"content/index.md": page("A scene and a level."),
		"content/b.md": "---\ntitle: B\nautoTerms: false\n---\n\nA scene and a :term[level].",
		"content/glossary/scene.md": unmarked(SCENE),
	};
	const site = await build(files);
	expect(marked(site.out("index.html"))).toEqual(["level: level"]);
	expect(marked(site.out("b/index.html"))).toEqual(["level: level"]);
	const off = await build({ ...files, "pancakemd.config.ts": "export default { autoTerms: false };" });
	expect(marked(off.out("index.html"))).toEqual([]);
	expect(marked(off.out("b/index.html"))).toEqual(["level: level"]);
});

test("a new term and a term that is no longer marked reach the other pages", async () => {
	const site = testSite({ "content/index.md": page("A scene and a level."), "content/glossary/scene.md": SCENE });
	const { url } = await site.dev();
	await eventually(url, 'data-term="scene"');
	site.write("content/glossary/level.md", LEVEL);
	await eventually(url, 'data-term="level"');
	site.write("content/glossary/scene.md", unmarked(SCENE));
	await eventually(url, "A scene and a");
});

test("a definition with marks is plain text below the title, and formatted in the glossary", async () => {
	const site = await build({
		"content/index.md": page("Text."),
		"content/glossary/fade.md": "---\ntitle: Fade\ndescription: 'As in `fade: 400`, *per* :term[scene].'\n---\n\nText.\n",
	});
	const html = site.out("glossary/fade/index.html");
	expect(html).toContain('<p class="pc-lead">As in fade: 400, per scene.</p>');
	expect(html).toContain('content="As in fade: 400, per scene."');
});

test("the glossary page defines terms that need no page, and agents and search find them", async () => {
	const home = '---\ntitle: Glossary\nterms:\n  Hub:\n    description: The box that talks to :term[scene].\n    aliases: [bridge]\n  Relay: A switch.\n---\n\n<Glossary />\n';
	const site = await build({ "content/index.md": page("A bridge and a scene."), "content/glossary/index.md": home });
	expect(marked(site.out("index.html"))).toEqual(["hub: bridge", "scene: scene"]);
	expect(site.out("index.html")).toContain('href="/glossary/#term-hub"');
	expect(site.out("glossary/index.html")).toContain('id="term-relay"');
	expect(site.out("glossary/index.md")).toContain("- **Hub** (also bridge): The box that talks to scene.");
	expect(site.out("glossary/index.md")).toContain("- **[Scene](");
	expect(site.out("search/words.txt")).toContain("relay");
});

test("the link of a term works from every page, and a wrong one is reported", async () => {
	const files = {
		"pancakemd.config.ts": 'export default { base: "/docs/" };',
		"content/index.md": page("A scene and a dimmer."),
		"content/guide/deep.md": page("A scene and a dimmer."),
		"content/posts/lights.md": page("Text."),
		"content/glossary/scene.md": SCENE.replace("---\n", "---\nlink: ../posts/lights.md\n"),
		"content/glossary/index.md": "---\ntitle: Glossary\nterms:\n  Dimmer:\n    description: Turns down the light.\n    link: ../posts/lights.md#top\n---\n\n<Glossary />\n",
	};
	const site = await build(files);
	for (const name of ["index.html", "guide/deep/index.html"]) {
		const links = [...site.out(name).matchAll(/class="pc-term-more" href="([^"]*)"/g)].map(([, href]) => href);
		expect(links).toEqual(["/docs/posts/lights/", "/docs/posts/lights/#top"]);
	}
	const wrong = testSite({ ...files, "content/glossary/scene.md": SCENE.replace("---\n", "---\nlink: ./gone.md\n") });
	const { warnings } = await wrong.build();
	expect(warnings.join("\n")).toContain("gone.md");
});
