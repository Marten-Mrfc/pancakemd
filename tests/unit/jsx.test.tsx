/** @jsxImportSource pancakemd */
import { describe, expect, test } from "bun:test";
import { Html, raw, toHtml } from "pancakemd";

const html = (node: Html) => node.value;

describe("jsx runtime", () => {
	test("escapes text and attributes", () => {
		expect(html(<p title={'a "b" <c>'}>{"<script> & co"}</p>)).toBe(
			'<p title="a &quot;b&quot; &lt;c&gt;">&lt;script&gt; &amp; co</p>',
		);
	});

	test("keeps raw html", () => {
		expect(html(<div>{raw("<b>x</b>")}</div>)).toBe("<div><b>x</b></div>");
	});

	test("leaves out empty children but keeps zero", () => {
		expect(html(<i>{[null, undefined, false, true, "", 0]}</i>)).toBe("<i>0</i>");
	});

	test("boolean and missing attributes", () => {
		expect(html(<input disabled hidden={false} value={undefined} class="a" />)).toBe('<input disabled class="a">');
	});

	test("fragments and components", () => {
		const Item = (props: { name: string; children?: unknown }) => (
			<li>
				{props.name}:{props.children as string}
			</li>
		);
		expect(
			html(
				<>
					<Item name="a">1</Item>
					<Item name="b">2</Item>
				</>,
			),
		).toBe("<li>a:1</li><li>b:2</li>");
	});

	test("toHtml escapes a plain string", () => {
		expect(toHtml("<b>").value).toBe("&lt;b&gt;");
	});
});
