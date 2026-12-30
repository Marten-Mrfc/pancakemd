import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, test } from "bun:test";
import { jsxToStrings } from "../../scripts/jsx-strings";

const TMP = join(import.meta.dir, "../.tmp");
mkdirSync(TMP, { recursive: true });
const folder = mkdtempSync(join(TMP, "jsx-"));
afterAll(() => rmSync(folder, { recursive: true }));

const VALUES = [undefined, null, false, true, 0, 7, "", 'a "b" <c> & d', "x"];

/** What each piece of JSX has to give for every value of `v`, with and without the tags as text. */
const CASES: Record<string, string> = {
	"text and entities": "<p>\n\tOne &amp; two &gt; “three”\n\t<b>four</b> five\n</p>",
	"attributes": '<a class="b" className="c" id={v} hidden title="&quot;a&quot; &lt; b" data-x={v ? "" : undefined} tabindex={-1} aria-label={`${v} <`}>x</a>',
	"children": "<p>{v}{v && <b>{v}</b>}{!v && 'none'}{v === 7 && <i />}{v ? <b>yes</b> : 'no <'}{`<${v}>`}{null}{true}{12}</p>",
	"void elements": '<p><img src={v} alt="" /><br /><input disabled={v} /></p>',
	"lists": "<ul>{[1, 2].map((n) => <li key={n}>{n}{v}</li>)}{[...[v, <b />]]}</ul>",
	"fragments": "<div><>a{v}<b /></><></>{v && <>c</>}</div>",
	"spread attributes": '<a href="#" {...{ id: v, title: "t" }}>{v}</a>',
	"components": '<div><Box title={<b>{v}</b>}>one{v}<i class="two" /></Box><Box {...{ title: v }} /></div>',
	"calls that must run once": "<p>{next() && <b>{next()}</b>}{next()}</p>",
	"quotes and lines": "<p title={'a\\n\\\\' + v}>{'`${a}`\\n'}</p>",
	"only a value": "v",
};

async function render(name: string, code: string): Promise<string[]> {
	const file = join(folder, name);
	writeFileSync(file, code);
	const { default: component } = (await import(file)) as { default: (v: unknown) => unknown };
	return VALUES.map((value) => String(component(value)));
}

for (const [name, jsx] of Object.entries(CASES)) {
	test(`gives the same HTML: ${name}`, async () => {
		const source = [
			"let count = 0;",
			"const next = () => ++count;",
			"const Box = ({ title, children }: any) => <section><h2>{title}</h2>{children}</section>;",
			`export default (v: any) => ${jsx};`,
		].join("\n");
		const file = name.replaceAll(" ", "-");
		const plain = await render(`${file}.tsx`, `/** @jsxImportSource pancakemd */ ${source}`);
		const made = jsxToStrings(source);
		expect(await render(`${file}-text.js`, made)).toEqual(plain);
	});
}

test("a tag with only names and text becomes one text", () => {
	expect(jsxToStrings('export default () => <p class="a">Hi <b>you</b></p>;')).toContain('$raw("<p class=\\"a\\">Hi <b>you</b></p>")');
});
