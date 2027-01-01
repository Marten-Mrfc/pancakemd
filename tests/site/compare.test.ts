import { expect, test } from "bun:test";
import { build } from "../../packages/pancakemd/src/build";
import { buildComparison } from "../../packages/pancakemd/src/compare";
import { comparePage } from "../../packages/pancakemd/src/compare/page";
import { type TestSite, page, testSite } from "../support/site";

const around = (content: string) => `<body><main><h1>Lamps</h1><div class="pc-content">${content}<span hidden></span></div></main></body>`;
const compared = (old: string, now: string) => {
	const { html, places } = comparePage(around(old), around(now));
	const content = html.slice(html.indexOf('"pc-content">') + 13, html.indexOf("<span hidden>"));
	return { places, content: content.replace(/<a class="pc-change"[^>]*>(\d+)<\/a>/g, "[$1]") };
};

test("words that changed get a mark, and tags stay as they are", () => {
	expect(compared("<p>The <b>red</b> lamp is on.</p>\n<p>Same.</p>", "<p>The <b>blue</b> lamp is on.</p>\n<p>Same.</p>")).toEqual({
		places: 1,
		content: '[1]<p data-change="changed">The <b><del>red</del><ins>blue</ins></b> lamp is on.</p>\n<p>Same.</p>',
	});
});

test("a sentence that was written again is one old and one new text", () => {
	const { content } = compared("<p>Without a title, an aside gets the name of its variant.</p>", "<p>The title is optional. Without one, the aside is called after its variant.</p>");
	expect(content).toBe('[1]<p data-change="changed"><del>Without a</del><ins>The</ins> title<del>, an aside gets the name of</del><ins> is optional. Without one, the aside is called after</ins> its variant.</p>');
});

test("new and removed blocks are marked where they stand", () => {
	expect(compared("<p>One.</p><p id=\"x\">Two goes.</p>", "<h2>New here</h2><p>One.</p>")).toEqual({
		places: 2,
		content: '[1]<h2 data-change="added">New here</h2><p>One.</p>[2]<p data-change="removed">Two goes.</p>',
	});
});

test("a list shows the items that changed, and text never lands between them", () => {
	const { content } = compared("<ul><li>Apple</li><li>Pear tree</li><li>Plum</li></ul>", "<ul><li>Apple</li><li>Pear trees</li></ul>");
	expect(content).toBe('[1]<ul data-change="inside"><li>Apple</li><li data-change="changed">Pear <del>tree</del><ins>trees</ins></li><li data-change="removed">Plum</li></ul>');
	const table = (rows: string[]) => `<div class="pc-table"><table><tbody>${rows.map((row) => `<tr><td>${row}</td></tr>`).join("")}</tbody></table></div>`;
	expect(compared(table(["Hall lamp", "Porch lamp", "Desk lamp"]), table(["Hall lamp", "Desk lamp"])).content).not.toContain("</tr><del>");
});

test("code is compared by line", () => {
	const code = (...lines: string[]) => `<figure class="pc-code"><pre><code>${lines.map((line) => `<span class="pc-line">${line}\n</span>`).join("")}</code></pre></figure>`;
	const { content } = compared(code("open()", "fade(1)"), code("open()", "fade(2)", "close()"));
	expect(content.match(/data-change="\w+" class="pc-line">[^\n]*/g)).toEqual(['data-change="removed" class="pc-line">fade(1)', 'data-change="added" class="pc-line">fade(2)', 'data-change="added" class="pc-line">close()']);
});

test("numbers that only count the elements of a page are no change", () => {
	expect(compared('<div id="tabs-1" aria-labelledby="t-1">Text</div>', '<div id="tabs-2" aria-labelledby="t-2">Text</div>').places).toBe(0);
});

function git(site: TestSite, ...args: string[]): void {
	const user = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];
	const { success, stderr } = Bun.spawnSync(["git", ...user, ...args], { cwd: site.root });
	if (!success) {
		throw new Error(stderr.toString());
	}
}

test("a build marks what changed since a commit, and the next build has no marks", async () => {
	const site = testSite({
		".gitignore": "node_modules\ndist\n",
		"content/index.md": page("The lamp is red."),
		"content/same.md": page("Nothing happens here.", "Same"),
		"content/old.md": page("A text that moves.\n\nAnd another one.", "Place"),
		"content/gone.md": page("Nobody needs this.", "Gone"),
	});
	git(site, "init", "-q");
	git(site, "add", "-A");
	git(site, "commit", "-qm", "docs");
	git(site, "mv", "content/old.md", "content/fresh.md");
	git(site, "rm", "-q", "content/gone.md");
	site.write("content/index.md", page("The lamp is blue."));
	site.write("content/more.md", page("Something else.", "More"));

	await buildComparison("HEAD")(site.root, { quiet: true });
	const home = await site.read("dist/index.html");
	expect(home).toContain("<del>red</del><ins>blue</ins>");
	expect(home).toContain('<a href="#change-1">1 change on this page</a>');
	expect([...home.matchAll(/data-how="(\w+)">\w+<\/span><(?:a href|s)[^>]*>([^<]+)/g)].map(([, how, title]) => `${how} ${title}`)).toEqual(["changed Home", "moved Place", "removed Gone", "new More"]);
	expect(await site.read("dist/same/index.html")).toContain("No changes on this page");
	expect(await site.read("dist/more/index.html")).toContain("This page is new");

	await build(site.root, { quiet: true });
	const after = await site.read("dist/index.html");
	expect(after).toContain("The lamp is blue.");
	expect(after).not.toMatch(/pc-changes|data-change/);
	expect(await site.read("dist/same/index.html")).not.toContain("pc-changes");
	expect(buildComparison("no-such-branch")(site.root, { quiet: true })).rejects.toThrow('no branch, tag or commit "no-such-branch"');
});

test("pictures stay the same in a folder of another tool without node_modules", async () => {
	const site = testSite({
		"docs/index.md": "# Home\n\nThe lamp is red.\n",
		"docs/lamp.md": "# Lamp\n\n![Lamp](/lamp.svg)\n",
		"docs/public/lamp.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
	});
	site.remove("node_modules");
	git(site, "init", "-q");
	git(site, "add", "-A");
	git(site, "commit", "-qm", "docs");
	site.write("docs/index.md", "# Home\n\nThe lamp is blue.\n");
	await buildComparison("HEAD")(site.root, { quiet: true });
	expect(await site.read("dist/index.html")).toContain("1 change on this page");
	expect(await site.read("dist/lamp/index.html")).toContain("No changes on this page");
});
