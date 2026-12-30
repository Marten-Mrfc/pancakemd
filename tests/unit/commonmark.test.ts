import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tests } from "commonmark-spec";
import { createEngine } from "../../packages/pancakemd/src/native";

interface Fragment {
	html: string;
	slots?: { name: string; kind: string; props: { lang?: string; code?: string }; children?: Fragment }[];
}

/**
 * The examples of CommonMark 0.31.2 that PancakeMD answers differently, on purpose or not.
 * `docs/content/reference/05-standards.md` explains them; keep the two the same.
 */
const DIFFERENT: Record<string, number[]> = {
	"Markdown is read inside HTML elements": [150, 152, 155, 159, 161, 163, 179, 183, 184, 185, 186, 189],
	"HTML comments are left out": [177, 308, 309, 624, 625, 626],
	"Bare web and email addresses become links, as on GitHub": [602, 608, 611, 612],
	"A tag that starts with a capital is a component": [597],
	"Escapes and entities are not read in the language of a code block": [24, 34],
	"A backtick inside an HTML attribute": [343],
};

/** Pieces of HTML with tags that have no partner. PancakeMD closes what is open and leaves out a closing tag too many, so these are compared without closing tags. */
const HALF = new Set([21, 31, 151, 165, 173, 174, 175, 187, 201, 344, 476, 477, 491, 494, 524, 536, 613, 614, 615, 616, 617, 623, 630, 631, 642, 643]);

const folder = mkdtempSync(join(tmpdir(), "pancakemd-commonmark-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** The specification writes tabs as arrows. */
const tabs = (text: string) => text.replaceAll("→", "\t");

for (const { number, markdown } of tests) {
	writeFileSync(join(folder, `example-${number}.md`), `---\ntitle: Example\n---\n\n${tabs(markdown)}`);
}
const engine = createEngine({ contentDir: folder, base: "/", highlight: false, git: false, autoTerms: false, images: false });
engine.load();

function escape(text: string): string {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function render({ html, slots = [] }: Fragment): string {
	const [first = "", ...rest] = html.split("\u0001");
	return slots.reduce((out, slot, i) => {
		const language = slot.props.lang ? ` class="language-${escape(slot.props.lang)}"` : "";
		const inner = slot.kind === "code" ? `<pre><code${language}>${escape(slot.props.code ?? "")}</code></pre>\n` : `<${slot.name}>`;
		return out + inner + (rest[i] ?? "");
	}, first);
}

/** Leaves out what PancakeMD adds on purpose: heading anchors, figures, boxes around tables, lazy images and its own addresses. */
function comparable(html: string): string {
	return html
		.replace(/<a class="pc-anchor" href="#[^"]*">([\s\S]*?)<\/a>(?=<\/h\d>)/g, "$1")
		.replace(/<(h[1-6]) id="[^"]*"/g, "<$1")
		.replace(/<figure class="pc-figure">(<img[^>]*>)(?:<figcaption>[\s\S]*?<\/figcaption>)?<\/figure>/g, "<p>$1</p>")
		.replace(/<div class="pc-table">(\s*<table[\s\S]*?<\/table>)<\/div>/g, "$1")
		.replace(/ (href|src)="[^"]*"/g, ' $1=""')
		.replace(/ (?:loading="lazy"|decoding="async")/g, "")
		.replace(/&#39;|&#x27;/g, "'")
		.replaceAll("&quot;", '"')
		.replace(/\s*\n\s*/g, "\n")
		.replaceAll(">\n<", "><")
		.replace(/ ?\/>/g, ">")
		.trim();
}

test("PancakeMD renders the examples of CommonMark as the specification does, apart from the ones listed", () => {
	const different = tests.filter(({ number, html }) => {
		const page = JSON.parse(engine.page(`/example-${number}/`) ?? "null") as { body: Fragment } | null;
		const compared = (text: string) => (HALF.has(number) ? comparable(text).replace(/<\/[^>]*>/g, "").trim() : comparable(text));
		return !page || compared(render(page.body)) !== compared(tabs(html));
	});
	const listed = Object.values(DIFFERENT).flat();
	expect(different.map(({ number }) => number)).toEqual(listed.sort((a, b) => a - b));
	expect(tests.length - different.length).toBe(626);
});
