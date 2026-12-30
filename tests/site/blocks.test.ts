import { describe, expect, test } from "bun:test";
import { page, testSite } from "../support/site";

async function home(body: string, files: Record<string, string> = {}): Promise<{ html: string; warnings: string[] }> {
	const site = testSite({ "content/index.md": page(body), ...files });
	const { warnings } = await site.build();
	return { html: site.out("index.html"), warnings: warnings.map(String) };
}

describe("icons", () => {
	test("come from the set, or from components/icons", async () => {
		const { html, warnings } = await home(":icon[rocket] :icon[logo]", {
			"components/icons/logo.svg": '<?xml version="1.0"?><svg width="10" height="20" fill="red"><circle r="5"/></svg>',
		});
		expect(html).toContain('viewBox="0 0 24 24"');
		expect(html).toContain('viewBox="0 0 10 20"');
		expect(html).toContain('<g fill="red"><circle r="5"/></g>');
		expect(warnings).toEqual([]);
	});

	test("suggest a name for a typo", async () => {
		const { warnings } = await home(":icon[rokcet]");
		expect(warnings.join()).toContain('unknown icon "rokcet"');
		expect(warnings.join()).toContain('Did you mean "rocket"?');
	});
});

test("a tab outside a group and an unknown tone are reported", async () => {
	const { warnings } = await home(":::tab[A]\nText\n:::\n\n:badge[x]{tone=pink}");
	expect(warnings.join()).toContain("a Tab stands outside Tabs");
	expect(warnings.join()).toContain('unknown tone "pink"');
});

test("only tags that ask for action have a colour", async () => {
	const { html } = await home(':::update[1.0]{tags="feature, fix, performance, security, deprecated, breaking, removed"}\nText\n:::');
	const tones = [...html.matchAll(/class="pc-badge"(?: data-pc-tone="(\w+)")?>([a-z]+)</g)].map(([, tone = "none", tag = ""]) => [tag, tone]);
	expect(tones).toEqual([
		["feature", "none"],
		["fix", "none"],
		["performance", "none"],
		["security", "warning"],
		["deprecated", "warning"],
		["breaking", "danger"],
		["removed", "danger"],
	]);
});

describe("a demo", () => {
	test("shows the result and what the writer typed, in one frame", async () => {
		const { html, warnings } = await home(':::demo\nPress :kbd[Ctrl+K] now.\n:::');
		const [, result = "", source = ""] = /pc-demo-result[^>]*>([\s\S]*?)<figure([\s\S]*?)<\/figure>/.exec(html) ?? [];
		expect(result).toContain("<kbd");
		expect(source.replace(/<[^>]+>/g, "")).toContain("Press :kbd[Ctrl+K] now.");
		expect(warnings).toEqual([]);
	});

	test("without anything in it is reported", async () => {
		const { html, warnings } = await home(":::demo\n:::");
		expect(html).not.toContain("pc-demo-result");
		expect(warnings.join()).toContain("a demo needs something to show");
	});
});

test("a picture before the link is the top of the card, also with a dark version", async () => {
	const image = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"/>';
	const { html, warnings } = await home(":::cards\n- ![](./a.svg){dark=./b.svg} [Next](./next.md) — About it.\n:::", {
		"content/next.md": page("Text.", "Next"),
		"content/a.svg": image,
		"content/b.svg": image,
	});
	const [, picture = "", text = ""] = /<div class="pc-card-image">([\s\S]*?)<\/div>([\s\S]*?)<\/div>/.exec(html) ?? [];
	expect(picture.match(/<img data-zoom="false"/g)?.length).toBe(2);
	expect(text).toContain('<a href="/next/">Next</a>');
	expect(warnings).toEqual([]);
});

test("an author without a picture has their initials", async () => {
	const { html } = await home('<Byline authors="Noor de Vries" date="2026-12-21" />');
	expect(html).toMatch(/<span class="pc-face" aria-hidden="true">\s*NV\s*<\/span>/);
	expect(html).toContain('<span class="pc-sr">Written by </span>');
});

test("a search field opens a landing page, and needs search", async () => {
	const field = "::search-field[What do you want to know?]";
	const body = `${field}\n\n[Start](./index.md)\n\n## More\n\nText`;
	const site = testSite({ "content/index.md": page(body, "Home\nlayout: home") });
	await site.build();
	const [hero = "", rest = ""] = site.out("index.html").split('class="pc-content pc-home"');
	expect(hero).toContain("What do you want to know?");
	expect(hero.indexOf("pc-search-field")).toBeLessThan(hero.indexOf("pc-button"));
	expect(rest).not.toContain("pc-search-field");
	expect(site.out("index.md")).not.toContain("What do you want to know?");

	const without = await home(field, { "pancakemd.config.json": '{ "search": false }' });
	expect(without.html).not.toContain("pc-search-field");
	expect(without.warnings.join()).toContain("search is turned off");
});
