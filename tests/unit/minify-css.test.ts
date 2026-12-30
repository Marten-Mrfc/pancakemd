import { expect, test } from "bun:test";
import { minifyCss } from "../../packages/pancakemd/src/minify-css";

test("removes comments and white space", () => {
	expect(minifyCss("/* a */\n.a ,\n.b > c {\n\tcolor: red;\n\tmargin: 0 1px; /* b */\n}\n\n@media (min-width: 1px) {\n\t.a:is(b, c) + d {\n\t}\n}\n")).toBe(
		".a,.b>c{color:red;margin:0 1px}@media (min-width:1px){.a:is(b,c) + d{}}",
	);
});

test("shortens numbers below one", () => {
	expect(minifyCss(".a{margin:-0.5rem 0.25em 10.5px 0;color:rgb(0 0 0 / 0.1)}")).toBe(".a{margin:-.5rem .25em 10.5px 0;color:rgb(0 0 0 / .1)}");
});

test("leaves strings, addresses and calculations alone", () => {
	for (const css of [
		'.a{content:"  /* no */  ; { "}',
		".a{background:url(data:image/svg+xml;a,/*b*/  c)}",
		".a{width:calc(1px + 2px - var(--b))}",
		'.a{content:"0.5 > 1"}.v1\\.0\\.5{top:0}',
		".a{content:'it\\'s  /* fine */'}",
	]) {
		expect(minifyCss(css)).toBe(css);
	}
});
