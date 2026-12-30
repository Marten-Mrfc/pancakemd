import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import type { DevServer } from "pancakemd/api";
import { type TestSite, page, testSite } from "../support/site";

let site: TestSite;
let server: DevServer;
let socket: WebSocket;
const messages: string[] = [];

beforeAll(async () => {
	site = testSite({ "package.json": '{ "name": "live" }', "content/index.md": page("Hello.") });
	server = await site.dev();
	socket = new WebSocket(`${server.url.replace("http", "ws")}__pancakemd/live`);
	socket.onmessage = (event) => messages.push(JSON.parse(event.data).type);
	await new Promise((resolve) => (socket.onopen = resolve));
	const { version, assets } = shown(await get(""));
	socket.send(JSON.stringify({ path: "/", version, assets }));
});

afterAll(() => socket.close());

/** What a tab tells about the page in it. */
const shown = (html: string) => JSON.parse(/id="pc-dev">(.*?)<\/script>/.exec(html)?.[1] ?? "{}");
const get = async (path: string) => (await fetch(server.url + path)).text();

async function until(what: string, check: () => Promise<boolean> | boolean): Promise<void> {
	for (let i = 0; i < 100; i++) {
		if (await check()) {
			return;
		}
		await Bun.sleep(20);
	}
	throw new Error(`timed out waiting until ${what}`);
}

test("picks up a components folder that is created while dev runs", async () => {
	site.write("components/Footer.tsx", "export default () => <footer>first</footer>;");
	await until("the footer shows", async () => (await get("")).includes(">first</footer>"));
	await until("the browser is told", () => messages.length > 0);
	expect(messages).toEqual(["page"]);
});

test("updates styles without a reload", async () => {
	messages.length = 0;
	site.write("components/Footer.css", "footer { color: teal; }");
	await until("the style is served", async () => (await get("_pancakemd/own.css")).includes("teal"));
	await until("the browser is told", () => messages.length > 0);
	expect(new Set(messages)).toEqual(new Set(["css"]));
});

test("a page that opened with the style from before loads again", async () => {
	const messageFor = async (html: string) => {
		const { version, assets } = shown(html);
		const tab = new WebSocket(`${server.url.replace("http", "ws")}__pancakemd/live`);
		const { promise, resolve } = Promise.withResolvers<string>();
		tab.onmessage = ({ data }) => resolve(JSON.parse(data).type);
		tab.onopen = () => tab.send(JSON.stringify({ path: "/", version, assets }));
		return Promise.race([promise, Bun.sleep(100).then(() => "nothing")]).finally(() => tab.close());
	};
	const before = await get("");
	site.write("components/Footer.css", "footer { color: navy; }");
	await until("the style is served", async () => (await get("_pancakemd/own.css")).includes("navy"));
	expect(await messageFor(before)).toBe("reload");
	expect(await messageFor(await get(""))).toBe("nothing");
});

test("rebuilds client scripts", async () => {
	site.write(
		"components/Footer.client.ts",
		'import { behavior } from "pancakemd/client";\nexport default behavior("footer", () => console.log("live-one"));',
	);
	await until("the script is served", async () => (await get("_pancakemd/client.js")).includes("live-one"));
});

test("keeps serving when a component breaks, and recovers", async () => {
	const stderr = spyOn(process.stderr, "write").mockImplementation(() => true);
	site.write("components/Footer.tsx", "export default (");
	await until("the error is printed", () => stderr.mock.calls.some(([text]) => String(text).includes("Footer.tsx")));
	stderr.mockRestore();
	expect(await get("")).toContain(">first</footer>");
	site.write("components/Footer.tsx", "export default () => <footer>second</footer>;");
	await until("the fix shows", async () => (await get("")).includes(">second</footer>"));
});

test("goes back to the default when the override is deleted", async () => {
	site.remove("components/Footer.tsx");
	await until("the default is back", async () => !(await get("")).includes("<footer>"));
});

test("follows a file outside of the content folder that a page shows", async () => {
	site.write("src/lamp.ts", "// #region on\nexport const level = 4100;\n// #endregion\n");
	site.write("content/index.md", page('```ts file="../src/lamp.ts#on"\n```'));
	await until("the code shows", async () => (await get("")).includes("4100"));
	expect(await get("")).not.toContain("#region");
	site.write("src/lamp.ts", "// #region on\nexport const level = 4200;\n// #endregion\n");
	await until("the edit shows", async () => (await get("")).includes("4200"));
});

test("a rename, and many files at once, are one change", async () => {
	const names = Array.from({ length: 60 }, (_, i) => `content/many/page-${i}.md`);
	names.forEach((name, i) => site.write(name, page(`Page ${i}.`)));
	await until("the last page is there", async () => (await fetch(`${server.url}many/page-59/`)).ok);
	messages.length = 0;
	site.remove("content/many/page-7.md");
	site.write("content/many/lamp.md", page("Renamed."));
	await until("the new page is there", async () => (await get("many/lamp/")).includes("Renamed."));
	expect((await fetch(`${server.url}many/page-7/`)).status).toBe(404);
	expect(messages.filter((type) => type === "saved")).toHaveLength(1);
	expect(await get("many/lamp/")).not.toContain("/many/page-7/");
});

test("keeps running when something else sends it a message", async () => {
	for (const text of ["{", "null", "1", '{"path":5}', '{"path":"http://[","version":"","assets":0}']) {
		socket.send(text);
	}
	await Bun.sleep(50);
	expect(socket.readyState).toBe(WebSocket.OPEN);
	expect((await fetch(server.url)).status).toBe(200);
});
