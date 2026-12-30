import { expect, test } from "bun:test";
import { page, testSite } from "../support/site";

const CODE = ["```ts", 'const lamp = "a lamp in the hall that is on";', 'const other = "another lamp, which is off";', "```"].join("\n");
const COLOURED = />const<\/span>\s*lamp\b/;
const PRIVATE_USE = /[\u{E000}-\u{E003}]/u;

test("code comes back in every page, inside other components too", async () => {
	const site = testSite({ "content/index.md": page(`${CODE}\n\n:::note\n${CODE}\n:::\n\n:::details[More]\n${CODE}\n:::\n\n:::code-group\n${CODE}\n\n${CODE}\n:::`) });
	await site.build();
	const html = site.out("index.html");
	expect(html.split(COLOURED)).toHaveLength(6);
	expect(html).toContain('data-pc-css="Code"');
	expect(html).not.toMatch(PRIVATE_USE);
});

test("the user's components can read the code around and inside them", async () => {
	const site = testSite({
		"content/index.md": page(`<Reader>\n\n${CODE}\n\n</Reader>\n\n${CODE}`),
		"components/Reader.tsx": `export default function Reader({ children }, { slot, page }) {
			const own = slot.children.slots[0].props;
			return <ol>
				<li>{children.value.includes("a lamp in the hall") ? "html" : "nothing"}</li>
				<li>{own.code.split("\\n").length}</li>
				<li>{own.html.includes("<pre") ? "own html" : "nothing"}</li>
				<li>{page.body.slots[1].props.code.slice(0, 10)}</li>
			</ol>;
		}`,
		"components/Footer.tsx": `export default function Footer({ content, page }) {
			return <footer>{content.value.split("a lamp in the hall").length} {page.body.slots?.[1]?.props.code.length > 70 ? "whole" : "short"}</footer>;
		}`,
	});
	await site.build();
	const html = site.out("index.html");
	expect(html).toContain("<ol><li>html</li><li>3</li><li>own html</li><li>const lamp</li></ol>");
	expect(html).toContain("<footer>2 whole</footer>");
	expect(html.split(COLOURED)).toHaveLength(2);
});

test("the user's components can read a long text", async () => {
	const text = Array.from({ length: 300 }, (_, i) => `Lamp ${i} is on.`).join("\n\n");
	const site = testSite({
		"content/index.md": page(`${text}\n\n<Reader />\n\n${text}\n\nThe end.`),
		"components/Reader.tsx": 'export default function Reader(_, { page }) { return <i>{page.body.html.split("<p>Lamp").length}</i>; }',
		"components/Footer.tsx": 'export default function Footer({ content }) { return <footer>{content.value.split("<p>Lamp").length}{content.value.includes("The end.") && " whole"}</footer>; }',
	});
	await site.build();
	const html = site.out("index.html");
	expect(html).toContain("<i>601</i>");
	expect(html).toContain("<footer>601 whole</footer>");
	expect(html.split("<p>Lamp")).toHaveLength(601);
	expect(html).not.toMatch(PRIVATE_USE);
});

test("a replaced Code gets the code itself", async () => {
	const site = testSite({
		"content/index.md": page(CODE),
		"components/Code.tsx": "export default function Code({ code, html }) { return <pre data-lines={code.trim().split('\\n').length}>{html.length > 100 ? 'long' : 'short'}</pre>; }",
	});
	await site.build();
	expect(site.out("index.html")).toContain('<pre data-lines="2">long</pre>');
});

test("a picture after much code still waits for the reader", async () => {
	const many = Array.from({ length: 80 }, (_, i) => `const lamp${i} = "lamp number ${i}";`).join("\n");
	const site = testSite({ "content/index.md": page(`\`\`\`ts\n${many}\n\`\`\`\n\n![Lamp](https://example.com/lamp.png)`), "content/other.md": page("![Lamp](https://example.com/lamp.png)") });
	await site.build();
	expect(site.out("index.html")).toMatch(/<img [^>]*loading="lazy"/);
	expect(site.out("other/index.html")).toMatch(/<img [^>]*fetchpriority="high"/);
});

test("the first picture does not wait when code that was left out stands before it", async () => {
	const long = `${CODE.replace("```", 'const third = "a third lamp";\nconst fourth = "a fourth lamp";\n```')}`;
	const site = testSite({ "content/index.md": page(`${long}\n\n![First](https://example.com/first.png)\n\n![Second](https://example.com/second.png)`) });
	await site.build();
	const html = site.out("index.html");
	expect(html).toMatch(/<img [^>]*first\.png[^>]*fetchpriority="high"/);
	expect(html).toMatch(/<img [^>]*second\.png[^>]*loading="lazy"/);
});

test("the user's components can read and change what is the same on every page", async () => {
	const site = testSite({
		"content/index.md": page("One\u0001 \u00020\u0002 two"),
		"content/other.md": page(`Other\n\n${CODE}`),
		"components/ThemeToggle.tsx": `import Default from "pancakemd/theme/ThemeToggle";
			export default (props) => <><b>{(<Default {...props} />).value.split("<path").length}</b><Default {...props} /></>;`,
	});
	await site.build();
	for (const file of ["index.html", "other/index.html"]) {
		const html = site.out(file);
		expect(html).toContain("<b>9</b><button type=\"button\" class=\"pc-theme");
		expect(html.split('<dialog class="pc-search"')).toHaveLength(2);
		expect(html).not.toMatch(/[\u0001\u0002]/);
	}
	expect(site.out("index.html")).toContain("<p>One 0 two</p>");
});
