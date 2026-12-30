import { expect, test } from "bun:test";
import { attribute, findNode, images, parseHtml, plainText, slugify } from "../../packages/pancakemd/theme/html";

const tags = (html: string) => parseHtml(html).map((node) => node.tag || node.outer.trim());

test("splits top-level nodes and keeps nested ones of the same name together", () => {
	const nodes = parseHtml("Yes → go <strong>on</strong>\n<ul>\n<li>a<ul><li>b</li></ul></li>\n</ul>\n");
	expect(nodes.map((node) => node.tag)).toEqual(["", "strong", "ul"]);
	expect(nodes[2]?.inner.trim()).toBe("<li>a<ul><li>b</li></ul></li>");
});

test("handles void tags, comments, quotes and script content", () => {
	expect(tags('<img alt="a > b"><br/><!-- <p> --><hr>')).toEqual(["img", "br", "hr"]);
	expect(tags("<script>if (a < b) '</p><p>'</script><p>x</p>")).toEqual(["script", "p"]);
});

test("survives markup that is not balanced", () => {
	expect(tags("</p>a<p>b")).toEqual(["</p>a", "p"]);
	expect(tags("<div><p>a</div>b")).toEqual(["div", "b"]);
	expect(parseHtml("")).toEqual([]);
});

test("reads attributes, text and images", () => {
	expect(attribute(' src="a.png" data-alt="no" alt="Tom &amp; Jerry"', "alt")).toBe("Tom & Jerry");
	expect(attribute(' src="a.png"', "alt")).toBeUndefined();
	expect(plainText("<b>One</b>\n &lt;two&gt;")).toBe("One <two>");
	expect(slugify("Don't, use Größe!")).toBe("don-t-use-größe");
	const found = images('<p><picture><source srcset="x"><img src="1.png"></picture>\n<img src="2.png"></p>');
	expect(found.map((image) => attribute(image.attributes, "src"))).toEqual(["1.png", "2.png"]);
	expect(found[0]?.html).toStartWith("<picture>");
});

/** The same list is in `crates/core/src/slug.rs`. */
test("slugs are the same as in the engine", () => {
	expect(slugify("Release Notes!")).toBe("release-notes");
	expect(slugify(" C++ / Überblick ")).toBe("c-überblick");
	expect(slugify("ภาษาไทย")).toBe("ภาษาไทย");
	expect(slugify("ที่นี่ 2")).toBe("ที-นี-2");
	expect(slugify("Ⓐ ½ x²")).toBe("ⓐ-½-x²");
	expect(slugify("?!")).toBe("");
});

test("finds a top-level element, and not one inside another", () => {
	const isAside = ({ tag }: { tag: string }) => tag === "aside";
	const html = '<p>One</p> <aside data-own="a > b"><div>Two</div></aside><p>Three</p><aside>Four</aside>';
	expect(findNode(html, isAside)).toEqual(parseHtml(html)[1]);
	expect(findNode("<section><aside>In</aside></section> text", isAside)).toBeUndefined();
	expect(findNode("", isAside)).toBeUndefined();
});
