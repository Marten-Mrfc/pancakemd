import { describe, expect, test } from "bun:test";
import { page, testSite } from "../support/site";

const COMPONENTS = {
	"components/Lamp.tsx": 'export default ({ color }) => <i class={`lamp-${color}`} />;\n',
	"components/Plan.tsx":
		"export default ({ note, rows = [] }) => <section>{note}{rows.map((row) => <p>{row.name}</p>)}</section>;\n",
};

describe("elements in attributes", () => {
	test("reach a component as HTML, also inside lists and next to an apostrophe", async () => {
		const site = testSite({
			...COMPONENTS,
			"content/index.md": page(`<Plan note={<>It's **new** <Lamp color="red" /></>} rows={[{ name: <b>x</b> }, { name: "a < b" }]} />`),
		});
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("index.html")).toContain('<section>It’s <strong>new</strong> <i class="lamp-red"></i><p><b>x</b></p><p>a &lt; b</p></section>');
	});

	test("work as the icon and label of default components, also of tabs", async () => {
		const site = testSite({
			...COMPONENTS,
			"content/index.md": page(
				'<Tabs>\n<Tab label="A" icon={<Lamp color="blue" />}>One</Tab>\n<Tab label={<b>B &lt;</b>}>Two</Tab>\n</Tabs>\n\n<Card title={<>Press <kbd>F2</kbd></>} icon={<Lamp color="green" />} />',
			),
		});
		expect((await site.build()).warnings).toEqual([]);
		const html = site.out("index.html");
		expect(html).toContain('<i class="lamp-blue"></i>');
		expect(html).toContain('<i class="lamp-green"></i>');
		expect(html).toContain("Press <kbd>F2</kbd>");
		expect(html).toContain('data-value="b">B &lt;</button>');
		expect(html).not.toContain("[object Object]");
		expect(html).not.toContain("$fragment");
	});

	test("an expression that cannot be used is reported with its line", async () => {
		const site = testSite({ ...COMPONENTS, "content/index.md": page("Text.\n\n<Plan rows={list.map((a) => <b>{a}</b>)} {...more} />") });
		const { warnings } = await site.build();
		expect(JSON.stringify(warnings)).toContain("cannot be used as an attribute");
	});
});

test("Markdown and components inside a div, with links checked", async () => {
	const site = testSite({
		...COMPONENTS,
		"content/index.md": page('<div className="grid" style={{ gap: 8 }}>\n  See [more](./more.md) and <Lamp color="red" />.\n\n  - a\n    - b\n</div>\n\n## After'),
		"content/more.md": page("Text.", "More"),
	});
	expect((await site.build()).warnings).toEqual([]);
	const html = site.out("index.html");
	expect(html).toContain('<div class="grid" style="gap: 8px">');
	expect(html).toContain('See <a href="/more/">more</a> and <i class="lamp-red"></i>.');
	expect(html.replace(/\s/g, "")).toContain("<li>a<ul><li>b</li></ul></li>");
	expect(html).toContain('<h2 id="after">');
});
