import { expect, test } from "bun:test";
import { page, testSite } from "../support/site";

const FIELDS = ":::fields\n- `port` number, default `8080`: Port to listen on.\n- `log` object: Output.\n  - `rotate` boolean: Starts a new file daily.\n:::";
const PAGES = { "content/one.md": page(FIELDS, "One"), "content/two.md": page(`${FIELDS}\n\n${FIELDS}`, "Two") };
const BLOCK = /<div class="pc-fields">[\s\S]*?<\/details><\/div><\/div>/g;

test("the same list of fields is the same on every page", async () => {
	const site = testSite(PAGES);
	await site.build();
	const [first = ""] = site.out("one/index.html").match(BLOCK) ?? [];
	const [same, second] = site.out("two/index.html").match(BLOCK) ?? [];
	expect(first).toContain("Starts a new file daily.");
	expect(same).toBe(first);
	expect(second).toContain('id="port-1"');
});

test("a replaced Field reads the page it stands on", async () => {
	const site = testSite({ ...PAGES, "components/Field.tsx": "export default function Field(_, { page }) { return <i>{page.title}</i>; }" });
	await site.build();
	expect(site.out("one/index.html")).toContain("<i>One</i>");
	expect(site.out("two/index.html")).toContain("<i>Two</i>");
	expect(site.out("two/index.html")).not.toContain("<i>One</i>");
});

test("a mistake in a list of fields is told for every page", async () => {
	const empty = ":::fields\nNo list here.\n:::";
	const site = testSite({ "content/one.md": page(empty, "One"), "content/two.md": page(empty, "Two") });
	const { warnings } = await site.build();
	expect(warnings).toHaveLength(2);
	expect(warnings.join()).toContain("one.md");
	expect(warnings.join()).toContain("two.md");
});
