import { describe, expect, test } from "bun:test";
import { parseFields } from "../../packages/pancakemd/theme/field-list";

const one = (item: string) => parseFields(`<ul>\n<li>${item}</li>\n</ul>`)?.items[0];

describe("parseFields", () => {
	test("reads the name, type, marks and text", () => {
		expect(one("<code>port</code> number, required, default <code>1:2</code>: The port: where to listen.")).toEqual({
			id: undefined,
			name: "port",
			type: "number",
			default: "<code>1:2</code>",
			marks: ["required"],
			about: "<p>The port: where to listen.</p>",
			items: [],
		});
	});

	test("keeps commas in parentheses and code together", () => {
		expect(one("<code>map</code> map of (string, <code>A, B</code>), required")).toMatchObject({
			type: "map of (string, <code>A, B</code>)",
			marks: ["required"],
			about: "",
		});
	});

	test("turns a nested list of fields into fields", () => {
		const item = one('<code>tls</code> object: Safe.\n<ul>\n<li id="tls-cert"><code>cert</code> string</li>\n</ul>\n');
		expect(item?.about).toBe("<p>Safe.</p>");
		expect(item?.items).toMatchObject([{ id: "tls-cert", name: "cert", type: "string" }]);
	});

	test("leaves other lists where they were in the text", () => {
		const item = one("\n<p><code>notes</code> string: First:</p>\n<ul>\n<li>one</li>\n</ul>\n<p>Last.</p>\n");
		expect(item?.items).toEqual([]);
		expect(item?.about).toBe("<p>First:</p><ul>\n<li>one</li>\n</ul>\n<p>Last.</p>");
	});

	test("takes only the last list as fields when the text has a list too", () => {
		const item = one("\n<p><code>a</code> object: Text.</p>\n<ul>\n<li>one</li>\n</ul>\n<ol>\n<li><code>b</code> string</li>\n</ol>\n");
		expect(item?.about).toContain("<li>one</li>");
		expect(item?.about).not.toContain("<code>b</code>");
		expect(item?.items).toMatchObject([{ name: "b" }]);
	});

	test("reads the short form with = and a dash", () => {
		expect(one("<code>port</code> number = 8080 — The port")).toMatchObject({ type: "number", default: "8080", marks: [], about: "<p>The port</p>" });
		expect(one("<code>a</code> (string, required) - Text")).toMatchObject({ type: "string", marks: ["required"], about: "<p>Text</p>" });
		expect(one("<code>m</code> Record&lt;string, number&gt; deprecated — x")).toMatchObject({ type: "Record&lt;string, number&gt;", marks: ["deprecated"] });
		expect(one("<code>f</code> (a: string) =&gt; void = -1 required")).toMatchObject({ type: "(a: string) =&gt; void", default: "-1", marks: ["required"] });
		expect(one("<code>u</code> { a: number } | null: Text")).toMatchObject({ type: "{ a: number } | null", about: "<p>Text</p>" });
	});

	test("accepts a name without code, but not in a nested list", () => {
		expect(one("plain — Text")).toMatchObject({ name: "plain", type: "", about: "<p>Text</p>" });
		expect(one("<code>a</code> string: One of\n<ul>\n<li>warm light</li>\n</ul>")).toMatchObject({ items: [], about: "<p>One of</p><ul>\n<li>warm light</li>\n</ul>" });
	});

	test("finds nothing without names", () => {
		expect(parseFields("<ul><li><em>text</em></li></ul>")).toBeUndefined();
		expect(parseFields("<p>text</p>")).toBeUndefined();
	});
});
