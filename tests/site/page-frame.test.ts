import { expect, test } from "bun:test";
import { page as titled, testSite } from "../support/site";

const page = (extra = "") => `---\ntitle: Home\n${extra}---\n\nHello.\n`;

test("warns about an unknown layout and disclosure and names the choices", async () => {
	const site = testSite({ "content/index.md": page("layout: widee\naiDisclosure: robot\n") });
	const { warnings } = await site.build();
	expect(warnings.join("\n")).toContain('unknown layout "widee". Use docs, wide');
	expect(warnings.join("\n")).toContain('unknown AI disclosure "robot". Use human');
});

test("every page has a next one, from the home page through all sections", async () => {
	const project = testSite({
		"content/index.md": titled("Hello.", "Home"),
		"content/guide/index.md": titled("Text.", "Guide"),
		"content/guide/01-a.md": titled("Text.", "First"),
		"content/guide/more/b.md": titled("Text.", "Deep"),
		"content/loose/c.md": titled("Text.", "Without an index"),
	});
	await project.build();
	const seen: string[] = [];
	for (let path: string | undefined = "/"; path; ) {
		const html = project.out(`${path.slice(1)}index.html`);
		seen.push(path);
		path = /<a class="pc-pager-next" href="([^"]*)"/.exec(html)?.[1];
	}
	expect(seen).toEqual(["/", "/guide/", "/guide/a/", "/guide/more/b/", "/loose/c/"]);
	expect(project.out("guide/more/b/index.html")).toContain("Next in Loose");
});

test("a page about an API call says so before its title, so that a slow page does not move", async () => {
	const spec = `openapi: 3.0.3\ninfo: { title: Shop, version: "1" }\npaths:\n  /orders:\n    get: { summary: List orders, tags: [Orders], responses: { 200: { description: All orders. } } }\n`;
	const project = testSite({ "content/index.md": titled("Hello."), "content/shop.yaml": spec });
	await project.build();
	expect(project.out("shop/orders/list-orders/index.html")).toMatch(/<div class="pc-page" data-pc-operation="[^"]*">[\s\S]*<h1/);
	expect(project.out("index.html")).toContain('<div class="pc-page">');
});
