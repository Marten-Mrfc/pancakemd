import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { hostedDocs, localDocs } from "../../packages/pancakemd/src/mcp/docs";
import { copiesOf, withoutFiller } from "../../packages/pancakemd/theme/docs-tools";
import { createProtocol } from "../../packages/pancakemd/src/mcp/protocol";
import { headingsOf, sectionOf } from "../../packages/pancakemd/theme/docs-sections";
import { START } from "../support/cli";
import { page, testSite } from "../support/site";

type Answer = { id?: unknown; result?: Record<string, unknown>; error?: { code: number; data?: unknown } };

const SERVER = { name: "pancakemd", version: "1.2.3" };
const META = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} };
const project = testSite({
	"pancakemd.config.ts": 'export default { title: "Lantern", base: "/docs/" };\n',
	"content/index.md": page("Welcome."),
	"content/guide/index.md": page("All guides.", "Guide"),
	"content/guide/dimmer.md": page("## Wiring\n\nConnect the *zebra* cable first.", "Dimmer"),
	"content/long.md": page(Array.from({ length: 300 }, (_, i) => `## Part ${i}\n\n${"Lamp text. ".repeat(20)}`).join("\n\n"), "Long"),
	"content/guide/secret.md": "---\ntitle: Secret\nllms: false\nsearch: false\n---\n\nNot for zebra assistants.\n",
	"content/guide/later.md": "---\ntitle: Later\ndraft: true\n---\n\nA zebra draft.\n",
});

const request = (method: string, params: object = {}) => ({ jsonrpc: "2.0", id: 1, method, params });
const call = (name: string, args: object) => request("tools/call", { name, arguments: args });
const textOf = (answer: Answer) => (answer.result?.content as { text: string }[])[0]?.text ?? "";

let server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
	await project.build();
	server = Bun.serve({
		port: 0,
		fetch: async (request) => {
			const file = Bun.file(join(project.root, "dist", new URL(request.url).pathname.replace(/^\/docs\//, "")));
			return (await file.exists()) ? new Response(file) : new Response("<h1>404</h1>", { headers: { "Content-Type": "text/html" } });
		},
	});
});
afterAll(() => server.stop(true));

describe.each(["local", "hosted"])("%s docs", (kind) => {
	const open = () => (kind === "local" ? localDocs(project.root) : hostedDocs(`http://localhost:${server.port}/docs`));

	test("search gives the path, and the path gives the page", async () => {
		const ask = createProtocol(await open(), SERVER) as (message: object) => Promise<Answer>;
		const found = textOf(await ask(call("search_docs", { query: "zebra" })));
		expect(found).toBe("## Guide > Dimmer\nPath: /guide/dimmer/\n- Wiring: Connect the zebra cable first.");
		for (const path of ["/guide/dimmer/", "guide/dimmer.md", "/docs/guide/dimmer/#unknown", "https://example.com/docs/guide/dimmer/"]) {
			expect(textOf(await ask(call("read_page", { path })))).toStartWith("# Dimmer\n");
		}
		for (const args of [{ path: "/docs/guide/dimmer/#wiring" }, { path: "/guide/dimmer/", section: "Wiring" }]) {
			expect(textOf(await ask(call("read_page", args)))).toBe("## Wiring\n\nConnect the *zebra* cable first.\n");
		}
		expect(textOf(await ask(call("read_page", { path: "/guide/dimmer/", section: "Fuses" })))).toEndWith("Its sections are:\n- Wiring");
		expect(textOf(await ask(call("read_page", { path: "/lamps/dimer/" })))).toEndWith("- Dimmer: /guide/dimmer/");
		expect(textOf(await ask(call("search_docs", { query: "How do I connect my cable to a plug?" })))).toStartWith("## Guide > Dimmer");
		expect(textOf(await ask(call("read_page", { path: "/" })))).toStartWith("# Home");
		expect(textOf(await ask(call("read_page", { path: "/guide/" })))).toStartWith("# Guide");
	});

	test("a page that is not there is an answer, not a crash", async () => {
		const ask = createProtocol(await open(), SERVER) as (message: object) => Promise<Answer>;
		for (const path of ["/guide/nothing/", "/guide/secret/", "/guide/later/", "../../package.json", "//other.example/x"]) {
			const answer = await ask(call("read_page", { path }));
			expect(answer.result?.isError).toBe(true);
		}
		expect(textOf(await ask(call("search_docs", { query: "xylophone" })))).toStartWith('Nothing in the documentation matches "xylophone".');
	});
});

test("an address without PancakeMD docs says so", async () => {
	await expect(hostedDocs(`http://localhost:${server.port}/other/`)).rejects.toThrow("is not a site built with PancakeMD");
});

test("both generations of the protocol work", async () => {
	const ask = createProtocol(await localDocs(project.root), SERVER) as (message: object) => Promise<Answer | undefined>;
	const first = await ask(request("initialize", { protocolVersion: "2025-03-26" }));
	expect(first?.result?.protocolVersion).toBe("2025-03-26");
	expect((await ask(request("initialize", { protocolVersion: "1999-01-01" })))?.result?.protocolVersion).toBe("2025-11-25");
	expect(await ask({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeUndefined();

	const found = await ask(request("server/discover", { _meta: META }));
	expect(found?.result).toMatchObject({ resultType: "complete", supportedVersions: ["2026-07-28"], capabilities: { tools: {} }, cacheScope: "private" });
	const tools = await ask(request("tools/list", { _meta: META }));
	expect((tools?.result?.tools as { name: string }[]).map(({ name }) => name)).toEqual(["search_docs", "read_page"]);
	expect(tools?.result?.ttlMs).toBeGreaterThan(0);

	const newer = await ask(request("tools/list", { _meta: { ...META, "io.modelcontextprotocol/protocolVersion": "2030-01-01" } }));
	expect(newer?.error).toMatchObject({ code: -32022, data: { supported: ["2026-07-28"], requested: "2030-01-01" } });
	expect((await ask(request("tools/list", { _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } })))?.error?.code).toBe(-32602);
	expect((await ask(request("resources/list")))?.error?.code).toBe(-32601);
	expect((await ask(call("delete_page", {})))?.error?.code).toBe(-32602);
	expect((await ask(call("read_page", { path: 3 })))?.result?.isError).toBe(true);
	expect((await ask([]))?.error?.code).toBe(-32600);
});

test("the command only writes messages to its output", async () => {
	project.write("pancakemd.config.ts", 'console.log("hello from the config");\nexport default { title: "Lantern", base: "/docs/" };\n');
	const lines = [JSON.stringify(request("initialize", {})), "", "not json", JSON.stringify({ ...call("search_docs", { query: "zebra" }), id: "two" })];
	const run = Bun.spawn([...START, "mcp", project.root], { stdin: new Blob([lines.join("\n")]), stdout: "pipe", stderr: "pipe", env: process.env });
	const answers = (await new Response(run.stdout).text()).trim().split("\n").map((line) => JSON.parse(line) as Answer);
	expect(await run.exited).toBe(0);
	expect(answers).toHaveLength(3);
	expect(answers.find(({ id }) => id === "two")?.result).toBeDefined();
	expect(answers.find(({ error }) => error)?.error?.code).toBe(-32700);
});

test("a long page gives its start and its sections", async () => {
	const ask = createProtocol(await localDocs(project.root), SERVER) as (message: object) => Promise<Answer>;
	const text = textOf(await ask(call("read_page", { path: "/long/" })));
	expect(text.length).toBeLessThan(20_000);
	expect(text).toContain("- Part 299");
	expect(textOf(await ask(call("read_page", { path: "/long/", section: "Part 299" })))).toStartWith("## Part 299");
});

test("sections end at the next heading of the same level, and code has no headings", () => {
	const text = "# A\n\n## One [link](/x) {#first}\n\n````md\n## Code\n```\n## More\n```\n````\n\n### Deep\n\nx\n\n## Two\n\ny\n";
	expect(headingsOf(text).map((heading) => heading.level)).toEqual([1, 2, 3, 2]);
	expect(sectionOf(text, "one-link")).toEndWith("### Deep\n\nx\n");
	expect(sectionOf(text, "first")).toStartWith("## One");
	expect(sectionOf(text, "two")).toBe("## Two\n\ny\n");
	expect(sectionOf(text, "code")).toBeUndefined();
	expect(sectionOf(text, "")).toBeUndefined();
	expect(withoutFiller("How do I use my lamp?")).toBe("How I lamp?");
	expect(withoutFiller("do")).toBe("do");
});

test("addresses of Markdown copies", () => {
	expect(copiesOf("/docs/", "/docs/")).toEqual(["index.md"]);
	expect(copiesOf("/docs", "/docs/")).toEqual(["index.md"]);
	expect(copiesOf("/guide/index.md", "/")).toEqual(["guide.md", "guide/index.md"]);
	expect(copiesOf("/guide/a/?x=1#b", "/")).toEqual(["guide/a.md", "guide/a/index.md"]);
});
