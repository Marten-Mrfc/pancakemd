import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { eventually, page, testSite } from "../support/site";

const spec = (paths: string, more = "") => `openapi: 3.0.3
info: { title: Shop, version: "1" }
servers: [{ url: https://shop.example.com }]
paths:
${paths}
${more}`;
const ORDERS = spec(`  /orders/{id}:
    get:
      operationId: getOrder
      tags: [Orders]
      summary: Get an order
      parameters: [{ name: id, in: path, required: true, schema: { type: integer }, example: 7 }]
      responses:
        200:
          description: The order.
          content: { application/json: { schema: { $ref: "#/components/schemas/Order" } } }`,
	`components:
  schemas:
    Order: { type: object, required: [total], properties: { total: { type: number, description: In euros. } } }`);
const PAGE = "shop/orders/get-order";

test("makes pages, a Markdown copy and search entries from an OpenAPI file", async () => {
	const site = testSite({ "content/index.md": page("Hello."), "content/shop.yaml": ORDERS });
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	const html = site.out(`${PAGE}/index.html`);
	expect(html).toContain("<h1");
	expect(html).toContain('id="response-200"');
	expect(html).toContain("In euros.");
	expect(html).toContain('<meta name="description" content="Get an order. GET /orders/{id}">');
	const copy = site.out(`${PAGE}.md`);
	expect(copy).toContain("curl");
	expect(copy).toContain("https://shop.example.com/orders/7");
	expect(copy).toContain("- `total` number, required: In euros.");
	expect(site.out("shop/index.html")).toContain("Get an order");
	expect(site.out("llms.txt")).toContain(`${PAGE}.md`);
	expect(site.out("shop.yaml")).toBe(ORDERS);
	expect(html).toContain('data-pc-css="Field"');
});

test("your own page wins over a generated one", async () => {
	const site = testSite({ "content/index.md": page("Hello."), "content/shop.yaml": ORDERS, [`content/${PAGE}.md`]: page("Mine.") });
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	expect(site.out(`${PAGE}/index.html`)).toContain("Mine.");
	expect(site.out("shop/index.html")).toContain('<span class="pc-endpoint-title">Home</span>');
});

test("reads a Swagger 2 file", async () => {
	const operation = `post: { summary: Add a lamp, parameters: [{ in: body, name: lamp, schema: { $ref: "#/definitions/Lamp" } }], responses: { 200: { description: Added., schema: { $ref: "#/definitions/Lamp" } } } }`;
	const lamp = "definitions: { Lamp: { type: object, properties: { room: { type: string, description: Where it is. } } } }";
	const spec = `swagger: "2.0"\ninfo: { title: Lamps }\nhost: lamps.example.com\nbasePath: /v1\npaths: { /lamps: { ${operation} } }\n${lamp}\n`;
	const site = testSite({ "content/index.md": page("Hello."), "content/lamps.yaml": spec });
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	const copy = site.out("lamps/add-a-lamp.md");
	expect(copy).toContain('curl -X POST "https://lamps.example.com/v1/lamps"');
	expect(copy.match(/- `room` string: Where it is\./g)).toHaveLength(2);
});

test("other data files do not become pages", async () => {
	const site = testSite({ "content/index.md": page("Hello."), "content/data.json": '{ "a": 1 }' });
	await site.build();
	expect(site.out("index.html")).not.toMatch(/(Endpoint|Field|Operation)\.css/);
});

test("hidden operations are neither shown nor published", async () => {
	const secret = ORDERS.replace("paths:\n", "paths:\n  /secret: { get: { x-internal: true, summary: Secret thing, responses: {} } }\n");
	const site = testSite({ "content/index.md": page("Hello."), "content/shop.yaml": secret });
	await site.build();
	expect(existsSync(join(site.root, "dist/shop.yaml"))).toBe(false);
	for (const file of ["shop/index.html", "llms-full.txt", "sitemap.xml"].filter((file) => existsSync(join(site.root, "dist", file)))) {
		expect(site.out(file)).not.toContain("ecret");
	}
	expect(site.out("shop/index.html")).not.toContain("Download");
});

test("problems name the file and the line", async () => {
	const site = testSite({
		"content/index.md": page("Hello."),
		"content/shop.yaml": ORDERS.replace("schemas/Order\"", "schemas/Oder\""),
		"content/old.json": '{ "swagger": "1.2" }',
		"content/broken.yaml": "openapi: 3.0.0\npaths: [",
	});
	const { warnings } = await site.build().catch((error) => ({ warnings: [String(error)] }));
	const text = warnings.join("\n");
	expect(text).toMatch(/shop\.yaml:14.*#\/components\/schemas\/Oder/);
	expect(text).toContain("Did you mean #/components/schemas/Order?");
	expect(text).toMatch(/old\.json.*version 1\.2/);
	expect(text).toMatch(/broken\.yaml:\d+/);
});

test("lists options from a type and follows edits while dev runs", async () => {
	const site = testSite({
		"content/index.md": page('::options{from="../src/types.ts#Config"}'),
		"content/shop.yaml": ORDERS,
		"src/types.ts": "export interface Config {\n\t/** The port.\n\t * @default 80 */\n\tport?: number;\n}\n",
	});
	const { url } = await site.dev();
	expect(await eventually(url, "The port.")).toContain('id="port"');
	site.write("src/types.ts", "export interface Config {\n\t/** Where to listen. */\n\tport?: number;\n}\n");
	await eventually(url, "Where to listen.");
	site.write("content/shop.yaml", ORDERS.replace("In euros.", "In dollars.").replace("Get an order", "Read an order"));
	await eventually(`${url}${PAGE}/`, "In dollars.");
	await eventually(`${url}shop/`, "Read an order");
	site.remove("content/shop.yaml");
	await eventually(`${url}shop/`, "404");
});

test("explains what is wrong with ::options", async () => {
	const site = testSite({
		"content/index.md": page('::options{from="../a.ts#Confg"}\n\n::options{from="../b.ts"}\n\n::options{from="../a.ts#Config" only="prt"}'),
		"a.ts": "export interface Config { port: number }",
	});
	const text = await site.build().then(({ warnings }) => warnings.join("\n"), String);
	expect(text).toContain("Confg");
	expect(text).toContain("Config");
	expect(text).toContain("there is no file");
	expect(text).toContain("prt");
});

test("the request window can be turned off, and stays out of the Markdown copy and the search index", async () => {
	const files = { "content/index.md": page("Hello."), "content/shop.yaml": ORDERS };
	const plain = testSite({ ...files, "pancakemd.config.ts": "export default { api: { console: false } };" });
	await plain.build();
	expect(plain.out(`${PAGE}/index.html`)).not.toMatch(/pc-request|RequestForm/);
	const site = testSite({ ...files, "pancakemd.config.ts": 'export default { api: { samples: ["python"] } };' });
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	const html = site.out(`${PAGE}/index.html`);
	expect(html).toContain('data-method="GET" data-path="/orders/{id}"');
	expect(html).toContain("/RequestForm.js");
	const copy = site.out(`${PAGE}.md`);
	expect(copy).toContain("import requests");
	expect(copy).not.toMatch(/curl|request=|Test request/);
	expect(site.out("index.html")).not.toContain("RequestForm");
});

test("lists the options in the help text of a program", async () => {
	const help = "Usage: lamp [OPTIONS]\n\nOptions:\n  -p, --port <N>  Port [default: 80]\n      --web       Open it\n";
	const site = testSite({
		"content/index.md": page('::options{from="./lamp.txt"}\n\n::options{from="./lamp.txt" only="web" prefix="short"}\n\n::options{from="./lamp.txt#Option"}'),
		"content/lamp.txt": help,
	});
	const report = await site.build();
	expect(report.diagnostics.map(({ code, hint }) => [code, hint])).toEqual([["options/missing-type", "Did you mean Options?"]]);
	const html = site.out("index.html");
	expect(html).toMatch(/id="port"[^]*<code>-p, --port<\/code>[^]*&lt;N&gt;[^]*<code>80<\/code>/);
	expect(html).toContain('id="short-web"');
	expect(site.out("index.md")).toContain("- `-p, --port`");
});

test("lists the options of a Kotlin and a Java class", async () => {
	const site = testSite({
		"content/index.md": page('::options{from="./Lamp.kt"}\n\n::options{from="./Hub.java"}'),
		"content/Lamp.kt": "data class Lamp(\n\t/** Where it is. */\n\tval room: String,\n\tval level: Int = 100,\n)\n",
		"content/Hub.java": "/** @param port Port to use. */\nrecord Hub(int port) {}\n",
	});
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	const copy = site.out("index.md");
	expect(copy).toContain("- `room` string, required: Where it is.");
	expect(copy).toContain("- `level` integer, default `100`");
	expect(copy).toContain("- `port` integer, required: Port to use.");
});

test("generated pages are in the language of the site, with the same addresses", async () => {
	const site = testSite({
		"pancakemd.config.ts": 'export default { languages: ["nl"], text: { nl: { "api.responses": "Resultaten" } } };',
		"content/index.md": page("Hallo."),
		"content/shop.yaml": ORDERS,
	});
	const report = await site.build();
	expect(report.warnings).toEqual([]);
	const copy = site.out(`${PAGE}.md`);
	expect(copy).toContain("## Padparameters");
	expect(copy).toContain("## Resultaten");
	expect(copy).toContain("Voorbeeld: `7`.");
	expect(site.out(`${PAGE}/index.html`)).toContain('id="path-parameters"');
});

test("text in an OpenAPI file cannot run scripts", async () => {
	const description = [
		"Has **bold**, <b>html</b> and <br>a break.",
		'<img src=x onerror="alert(1)"> <b onclick="alert(2)">press</b>',
		"[link](javascript:alert(3)) <a href=\"javascript:alert(4)\">link</a>",
		"A stray ` here <script>alert(5)</script>",
		':badge[x]{html="<script>alert(6)</script>"} <Embed html="<script>alert(7)</script>" />',
		"``` `\n<script>alert(8)</script>",
	];
	const paths = `  /a: { get: { summary: Get, description: ${JSON.stringify(description.join("\n\n"))}, responses: {} } }`;
	const site = testSite({ "content/index.md": page("Hello."), "content/shop.yaml": spec(paths) });
	await site.build();
	const html = site.out("shop/get/index.html");
	expect(html).toContain("<strong>bold</strong>, <b>html</b>");
	const unsafe: string[] = [];
	const report = ({ tagName, attributes }: HTMLRewriterTypes.Element) => {
		for (const [name, value] of attributes) {
			if (name.startsWith("on") || /^\s*javascript:/i.test(value)) {
				unsafe.push(`${tagName} ${name}`);
			}
		}
	};
	const scripts = (text: HTMLRewriterTypes.Text) => {
		if (/alert\(\d\)/.test(text.text)) {
			unsafe.push("script");
		}
	};
	new HTMLRewriter().on("*", { element: report }).on("script:not([type])", { text: scripts }).transform(html);
	expect(unsafe).toEqual([]);
});

test("a text cannot bring in the marks for parts of a page", async () => {
	const marks = String.raw`\u0002s0\u0002 \u00020\u0002 \u0001 \ue000`;
	const texts = "&#2;s0&#2; &#x2;0&#2; &#1; &#57344; &#xE000;";
	const paths = `  /a: { get: { summary: "Get ${marks}", description: "${marks} ${texts} [a](https://a.example '${texts}')", parameters: [{ name: "b${marks}", in: query, schema: { type: string } }], responses: {} } }`;
	const site = testSite({
		"content/index.md": `---\ntitle: "Hello ${marks}"\ndescription: "${marks} ${texts}"\n---\n\n${texts} \`&#2;\`\n\n:::tip{title="${texts}"}\n${texts}\n:::\n\n${"Long text. ".repeat(300)}\n\n**More** ${"long text. ".repeat(20)}\n`,
		"content/shop.yaml": spec(paths),
	});
	await site.build();
	const [endpoint = ""] = new Bun.Glob("shop/get*/index.html").scanSync(join(site.root, "dist"));
	const [home, api] = [site.out("index.html"), site.out(endpoint)];
	expect([home, api].filter((html) => /[\u0001\u0002\ue000]/.test(html))).toEqual([]);
	expect(home).toContain("<code>&amp;#2;</code>");
	expect(home.match(/<body/g)).toHaveLength(1);
	expect(/<a href="https:\/\/a\.example" title="([^"]*)"/.exec(api)?.[1]).toMatch(/^[s0 ]*$/);
});
