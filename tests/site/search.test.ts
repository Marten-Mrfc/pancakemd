import { beforeAll, describe, expect, test } from "bun:test";
import { createEngine, type Engine } from "../../packages/pancakemd/theme/search-engine";
import { hostedResults } from "../../packages/pancakemd/theme/search-hosted";
import { page, type TestSite, testSite } from "../support/site";

function engineFor(site: TestSite, loaded: string[] = []): Engine {
	return createEngine(async (file) => {
		loaded.push(file);
		const text = site.out(`search/${file}`);
		return file.endsWith(".txt") ? text : JSON.parse(text);
	});
}

const CONTENT = {
	"content/index.md": page("Welcome to Lantern, a program for lamps."),
	"content/guide/index.md": page("How to use Lantern.", "Guide"),
	"content/guide/01-install.md": page("Get the program.\n\n## On Windows\n\nRun the installer.\n\n## On Linux\n\n```sh\nlantern-setup --system\n```", "Installing"),
	"content/guide/02-dimming.md": page("Change the brightness of a lamp.\n\n## Quick-start\n\nTurn the wheel.\n\n## Schedules\n\nDim every evening.", "Dimming"),
	"content/guide/04-plugins.md": page("Install the theme. Install it again. To install, run install.", "Install the colour theme"),
	"content/guide/03-login.md": page("Use your account.", "Signing in"),
	"content/reference/api.md": page("## dimLamp\n\nSets `max_level` of one lamp.\n\n## C# client\n\nFor .NET.\n\n## C++ client\n\nHeaders only.", "API"),
	"content/reference/lamp.md": page("All fields of a lamp.", "Lamp"),
	"content/reference/old.md": "---\ntitle: Lamp history\nboost: 0.1\nkeywords: [changelog]\n---\n\nLamp lamp lamp lamp.\n",
	"content/reference/options.md": page(":::fields{prefix=server.}\n- `port` number = 80 — Where it listens.\n- `log` object — Output.\n  - `rotate` boolean — Starts a new file daily.\n:::", "Options"),
	"content/reference/changes.md": page(":::update[Release 4.2]\nTurbo mode.\n:::", "Changes"),
	"content/glossary/luminaire.md": "---\ntitle: Luminaire\naliases: [fixture]\n---\n\nThe whole thing.\n",
	"content/nl/knoppen.md": page("Elke knop heeft een kleur. De ramen in de crèche.", "Bediening"),
	"content/ja/index.md": page("ランプの灯を消す方法を説明します。", "ランプ"),
	"content/secret.md": "---\ntitle: Secret lamp\nsearch: false\n---\n\nHidden.\n",
	"pancakemd.config.ts": 'export default { title: "Docs", search: { synonyms: [["login", "signing"]], report: "https://x.dev/?q={query}" } };\n',
};

let site: TestSite;
beforeAll(async () => {
	site = testSite(CONTENT);
	await site.build();
});

/** What a reader types, and the title and heading they should get first. Add a line before changing the ranking. */
const EXPECTED: [typed: string, title: string, heading?: string][] = [
	["lamp", "Lamp"],
	["lamps", "Lamp"],
	["install", "Installing"],
	["how to install", "Installing"],
	["instal", "Installing"],
	["windows", "Installing", "On Windows"],
	["install linux", "Installing", "On Linux"],
	["lantern-setup", "Installing", "On Linux"],
	["dimlamp", "API", "dimLamp"],
	["dimLamp", "API", "dimLamp"],
	["max_level", "API", "dimLamp"],
	["maxlevel", "API", "dimLamp"],
	["c#", "API", "C# client"],
	["C++", "API", "C++ client"],
	["quickstart", "Dimming", "Quick-start"],
	["quick start", "Dimming", "Quick-start"],
	["shedules", "Dimming", "Schedules"],
	["instaling", "Installing"],
	["widnows", "Installing", "On Windows"],
	["login", "Signing in"],
	["changelog", "Lamp history"],
	["fixture", "Luminaire"],
	["port", "Options", "port"],
	["rotate", "Options", "rotate"],
	["daily", "Options", "rotate"],
	["turbo", "Changes", "Release 4.2"],
	["creche", "Bediening"],
	["knoppen", "Bediening"],
	["raam", "Bediening"],
	["灯を消す", "ランプ"],
	["灯", "ランプ"],
	["la", "Lamp"],
	["how do I install the program on linux", "Installing"],
	["where can I change the brightness of my lamp", "Dimming"],
	["why does my lamp not dim in the evening", "Dimming"],
	["is there a way to rotate the output daily", "Options", "rotate"],
	["waar kan ik de kleur van een knop vinden", "Bediening"],
];

describe("search", () => {
	test.each(EXPECTED)("%s finds %s %s", async (typed, title, heading = "") => {
		const [first] = (await engineFor(site).search(typed)).pages;
		expect([first?.title, first?.hits[0]?.heading ?? ""]).toEqual([title, heading]);
	});

	test("shows where a page is and why it matched", async () => {
		const [first] = (await engineFor(site).search("wheel")).pages;
		expect(first).toMatchObject({ title: "Dimming", trail: ["Guide"], url: "guide/dimming/" });
		expect(first?.hits[0]?.url).toBe("guide/dimming/#quick-start");
		expect(first?.hits[0]?.excerpt).toEqual([["Turn the ", false], ["wheel", true], [".", false]]);
	});

	test("a page may miss a word of a question, but not of a few words", async () => {
		const titles = async (typed: string) => (await engineFor(site).search(typed)).pages.map((page) => page.title);
		expect(await titles("how do I dim a lamp from the wheel")).toContain("API");
		expect(await titles("wheel lamp")).toEqual(["Dimming"]);
	});

	test("says which word it replaced or left out", async () => {
		expect((await engineFor(site).search("widnows")).query).toBe("windows");
		expect(await engineFor(site).search("wheel xylophone")).toMatchObject({ partial: true, missing: ["xylophone"] });
		expect((await engineFor(site).search("xylophone")).pages).toEqual([]);
	});

	test("sections of fields and updates link to the anchors on the page", async () => {
		const engine = engineFor(site);
		for (const typed of ["rotate", "turbo"]) {
			const url = (await engine.search(typed)).pages[0]?.hits[0]?.url ?? "";
			const [path, anchor] = url.split("#");
			expect(anchor).toBeTruthy();
			expect(site.out(`${path}index.html`)).toContain(`id="${anchor}"`);
		}
	});

	test("counts matches per part of the site, and can show one part", async () => {
		const engine = engineFor(site);
		const { areas } = await engine.search("lamp");
		expect(areas.map(({ id }) => id)).toEqual(["guide", "reference"]);
		const { pages, areas: same } = await engine.search("lamp", undefined, "guide");
		expect(pages.map((page) => page.trail[0])).toEqual(["Guide"]);
		expect(same).toEqual(areas);
		expect((await engine.search("fixture", undefined, "guide")).pages[0]?.title).toBe("Luminaire");
	});

	test("leaves out hidden pages", async () => {
		expect(await engineFor(site).search("hidden")).toMatchObject({ pages: [] });
		expect((await engineFor(site).search("secret")).pages).toEqual([]);
	});

	test("the current category goes first among equals", async () => {
		const same = testSite({
			"content/index.md": page("Home."),
			"content/one/setup.md": page("Same.", "Setup"),
			"content/two/setup.md": page("Same.", "Setup"),
		});
		await same.build();
		expect((await engineFor(same).search("setup", "two")).pages[0]?.url).toBe("two/setup/");
		expect((await engineFor(same).search("setup", "one")).pages[0]?.url).toBe("one/setup/");
	});

	test("a file that failed is asked for again", async () => {
		let broken = true;
		const engine = createEngine(async (file) => {
			if (broken) {
				throw new Error("offline");
			}
			const text = site.out(`search/${file}`);
			return file.endsWith(".txt") ? text : JSON.parse(text);
		});
		await expect(engine.search("lamp")).rejects.toThrow("offline");
		await Bun.sleep(1);
		broken = false;
		expect((await engine.search("lamp")).pages.length).toBeGreaterThan(0);
	});

	test("the first letters of a word find titles when the words themselves are in other files", async () => {
		const pages = Object.fromEntries(
			Array.from({ length: 60 }, (_, i) => [
				`content/many/p${i}.md`,
				page(Array.from({ length: 300 }, (_, w) => `la${((i * 300 + w) % 9000).toString(36).padStart(4, "z")}`).join(" "), i === 7 ? "Lantern care" : `Part ${i}`),
			]),
		);
		const large = testSite({ "content/index.md": page("Home."), ...pages });
		await large.build();
		const { shards } = JSON.parse(large.out("search/index.json"));
		expect(shards).toContain("lan");
		const { pages: found, matched } = await engineFor(large).search("la");
		expect(found.map(({ title }) => title)).toEqual(["Lantern care"]);
		expect([...matched]).toEqual(["lantern"]);
	});

	test("downloads the list of pages and one shard per word", async () => {
		const loaded: string[] = [];
		await engineFor(site, loaded).search("wheel");
		expect(loaded.filter((file) => !file.startsWith("p/"))).toHaveLength(2);
		expect(loaded).not.toContain("words.txt");
	});
});

test("a site can put its own service behind the box", async () => {
	const own = testSite({
		"content/index.md": page("Hi."),
		"components/Search.client.ts":
			'import { searchWith } from "pancakemd/theme/Search.client";\nexport default searchWith(async () => [{ title: "Mine-only", url: "/x/" }]);\n',
	});
	await own.build();
	expect(own.asset("client")).toContain("Mine-only");
});

test("hosted pages become results, on this site or elsewhere", async () => {
	const before = globalThis.location;
	globalThis.location = { origin: "https://docs.dev" } as Location;
	const search = () => [
		{ title: "Lamp", url: "/docs/lamp/", text: "One lamp.", sections: [{ heading: "Dim", url: "/docs/lamp/#dim" }] },
		{ title: "Forum", url: "https://forum.dev/lamp" },
	];
	const { pages } = await hostedResults(search, "lamp", "/docs/");
	globalThis.location = before;
	expect(pages.map((found) => found.url)).toEqual(["lamp/", "https://forum.dev/lamp"]);
	expect(pages[0]?.hits.map((hit) => hit.url)).toEqual(["lamp/", "lamp/#dim"]);
	expect(pages[0]?.hits[0]?.excerpt).toEqual([["One ", false], ["lamp", true], [".", false]]);
});

test("search: false leaves out the box and the index", async () => {
	const off = testSite({ "content/index.md": page("Hi."), "pancakemd.config.ts": 'export default { title: "x", search: false };\n' });
	await off.build();
	expect(off.out("index.html")).not.toContain("pc-search");
	expect(() => off.out("search/index.json")).toThrow();
});

test("before a reader types, the sections come in the order of the header, without the landing page", async () => {
	const site = testSite({
		"content/index.md": "---\ntitle: Docs that sell\nlayout: home\n---\n\nText.\n",
		"content/api/index.md": "---\ntitle: API\norder: 2\n---\n\nText.\n",
		"content/guide/index.md": "---\ntitle: Guide\norder: 1\n---\n\nText.\n",
		"content/guide/one.md": page("Text.", "One"),
	});
	await site.build();
	expect(JSON.parse(site.out("search/index.json")).start.map(([, title]: [string, string]) => title)).toEqual(["Guide", "API"]);
});
