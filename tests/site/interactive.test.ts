import { describe, expect, test } from "bun:test";
import { testSite } from "../support/site";

async function render(body: string): Promise<{ html: string; warnings: string[] }> {
	const site = testSite({ "content/index.md": `---\ntitle: Home\n---\n\n${body}\n` });
	const report = await site.build();
	return { html: site.out("index.html"), warnings: report.warnings.map((warning) => warning.replace(/^index\.md(:\d+)?: /, "")) };
}

describe("spoiler", () => {
	test("says what is hidden and reports an empty one and a wrong variant", async () => {
		const { html, warnings } = await render("::::spoiler[A **b**]{variant=red}\nText\n\n```js\n1\n```\n\n- a\n- b\n::::\n\n:::spoiler\n:::");
		expect(html).toContain("3 blocks, including 1 code block");
		expect(warnings).toEqual([
			'unknown spoiler variant "red". Use one of warning, danger, info, neutral',
			":::spoiler has nothing to hide. Put the hidden text between :::spoiler and :::",
		]);
	});
});

describe("wizard", () => {
	test("keeps the list for readers without JavaScript and reports a missing list", async () => {
		const { html } = await render(":::wizard[Q?]\n- Yes → A\n- No → B\n:::");
		expect(html).toMatch(/<noscript>[\s\S]*<li>Yes → A<\/li>[\s\S]*<\/noscript>/);
		const { html: plain, warnings } = await render(":::wizard[Q?]\nText\n:::");
		expect(plain).toContain("<p>Text</p>");
		expect(warnings[0]).toStartWith(":::wizard needs a nested list");
	});
});

describe("hotspots", () => {
	test("reports positions that are missing or outside the image, and keeps their text", async () => {
		const image = "![a](https://x.example/a.png)";
		const { html, warnings } = await render(`:::hotspots\n${image}\n\n1. [5%, 120%] **A**: one\n2. **B**: two\n:::`);
		expect(html).toContain("--x:5%;--y:100%");
		expect(html).toContain("<strong>B</strong>: two");
		expect(html.match(/pc-hotspots-pin"/g)).toHaveLength(1);
		expect(warnings.map((warning) => warning.split(". ")[0])).toEqual([
			'hotspot 1 "A" is at 5%, 120%, outside the image',
			'hotspot 2 "B" has no position, so it gets no pin',
		]);
	});

	test("shows the dark version of an image, without a warning", async () => {
		const image = "![a](https://x.example/a.png){dark=https://x.example/b.png}";
		const { html, warnings } = await render(`:::hotspots\n${image}\n\n1. [5%, 20%] **A**: one\n:::`);
		expect(html).toMatch(/a\.png"[^>]*pc-only-light[^>]*>.*b\.png"[^>]*pc-only-dark/);
		expect(warnings).toEqual([]);
	});

	test("reports a missing image or list and shows what there is", async () => {
		const { html, warnings } = await render(":::hotspots\n1. [5%, 5%] A\n:::");
		expect(warnings[0]).toStartWith(":::hotspots needs an image above the list");
		expect(html).toContain("[5%, 5%] A");
	});
});

describe("compare", () => {
	test("takes labels, start and code blocks, and reports what does not fit", async () => {
		const image = "![a](https://x.example/a.png)";
		const { html, warnings } = await render(`:::compare[Old|New]{start=20}\n${image}\n${image}\n:::`);
		expect(html).toContain('aria-valuetext="20% Old"');
		expect(warnings).toEqual([]);
		const wrong = await render(`:::compare{start=200}\n${image}\n${image}\n:::\n\n:::compare\n${image}\n:::`);
		expect(wrong.warnings.map((warning) => warning.split(". ")[0])).toEqual([
			':::compare cannot start at "200"',
			":::compare needs two things to compare and has 1",
		]);
	});
});

describe("flow and try", () => {
	test("report what does not fit, and keep the text", async () => {
		const flow = await render(':::flow{start="C"}\n- **A**\n  - Go → B\n:::');
		expect(flow.warnings.map((warning) => warning.split(". ")[0])).toEqual([
			'"A" goes to "B", which is not a state of this flow',
			'the flow starts at "C", which is not one of its states',
		]);
		const { html, warnings } = await render(":::try\n- `HOST`: Address, such as `a.example`\n- `PORT`: Port\n- Text\n:::\n\n`ping HOST`");
		expect(html).toContain('placeholder="a.example"');
		expect(warnings.map((warning) => warning.split(". ")[0])).toEqual([
			"an item of :::try has no text to replace",
			'"PORT" is in :::try, but in no code on this page',
		]);
	});
});

describe("quiz", () => {
	test("takes nested text and later paragraphs as reasons, and reports a missing answer", async () => {
		const { html, warnings } = await render(":::quiz[Q]\n- [x] A\n\n  Because\n- [ ] B\n  - Not this\n:::");
		expect(html).toMatch(/A<div class="pc-quiz-why pc-box"><p>Because<\/p><\/div>/);
		expect(html).toMatch(/B<div class="pc-quiz-why pc-box">Not this<\/div>/);
		expect(warnings).toEqual([]);
		const wrong = await render(":::quiz\n- [ ] A\n:::\n\n:::quiz[Q]\n- A\n:::");
		expect(wrong.warnings.map((warning) => warning.split(". ")[0])).toEqual([
			"a quiz has no question",
			'the quiz "" has no right answer',
			":::quiz needs a list of answers",
		]);
	});
});

test("a link in a heading is not a link in the table of contents", async () => {
	const { html } = await render("## One [two](https://x.example)\n\n## Three");
	const contents = html.slice(html.indexOf('id="pc-toc-list"'), html.indexOf("pc-toc-mark"));
	expect(contents).toContain(">One two</a>");
	expect(contents).not.toContain("x.example");
});

describe("video", () => {
	test("shows the picture of YouTube only when asked, and says that Vimeo has none", async () => {
		const { html, warnings } = await render(
			'<VideoPlayer src="https://youtu.be/aqz-KE-bpKQ" alt="A" />\n\n<VideoPlayer src="https://youtu.be/aqz-KE-bpKR" alt="B" preview />\n\n<VideoPlayer src="https://vimeo.com/1084537" alt="C" preview />',
		);
		expect(html.match(/i\.ytimg\.com\/vi\/[^/]+/g)).toEqual(["i.ytimg.com/vi/aqz-KE-bpKR"]);
		expect(warnings).toHaveLength(1);
		expect(warnings[0]).toStartWith("Vimeo has no fixed address for the preview of https://vimeo.com/1084537");
	});
});
