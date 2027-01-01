import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { check } from "../../packages/pancakemd/src/commands/check";
import { managerOf } from "../../packages/pancakemd/src/commands/npm";
import { changesSince, upgrade } from "../../packages/pancakemd/src/commands/upgrade";
import { VERSION } from "../../packages/pancakemd/src/log";
import { RENAMES } from "../../packages/pancakemd/src/renames";
import { START } from "../support/cli";
import { page, testSite } from "../support/site";

const THEME = join(import.meta.dir, "../../packages/pancakemd/theme");
const OLD = "0.1.0";
const TITLE = '<p class="pc-footer-text">{text}</p>';

/** npm as it would be with an older version, whose footer had another line. */
const theme = Object.fromEntries(readdirSync(THEME).filter((name) => /\.tsx?$/.test(name)).map((name) => [name, readFileSync(join(THEME, name), "utf8")]));
const oldFooter = (theme["Footer.tsx"] as string).replace("<footer class=\"pc-footer\">", "<footer class=\"pc-old\">");
const archive = new Bun.Archive(Object.fromEntries(Object.entries({ ...theme, "Footer.tsx": oldFooter }).map(([name, text]) => [`package/theme/${name}`, text])), { compress: "gzip" });
const server: Bun.Server<undefined> = Bun.serve({
	port: 0,
	routes: {
		"/pancakemd/latest": Response.json({ version: VERSION, dist: { tarball: "" } }),
		[`/pancakemd/${OLD}`]: () => Response.json({ version: OLD, dist: { tarball: `${server.url}old.tgz` } }),
		"/old.tgz": async () => new Response(await archive.bytes()),
		"/*": new Response(null, { status: 404 }),
	},
});

const before = process.env.npm_config_registry;
beforeAll(() => {
	process.env.npm_config_registry = server.url.href;
});
beforeEach(() => void RENAMES.splice(0));
afterAll(() => {
	server.stop(true);
	process.env.npm_config_registry = before ?? "";
});

async function pancakemd(cwd: string, args: string[]): Promise<{ code: number; output: string }> {
	const proc = Bun.spawn([...START, ...args], { cwd, stdout: "pipe", stderr: "pipe", env: { ...process.env, NO_COLOR: "1" } });
	const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
	return { code, output: out + err };
}

/** A full copy of the footer of the old version, changed by the user. */
const copyOf = (change: (text: string) => string) => `// Copied from pancakemd ${OLD} (${Bun.hash(oldFooter).toString(36)}). See what changed since: pancakemd eject --diff\n${change(oldFooter)}`;
const MANIFEST = JSON.stringify({ dependencies: { pancakemd: `^${OLD}` } });

test("a full copy takes in what changed in the default, and keeps what the user changed", async () => {
	const site = testSite({ "package.json": MANIFEST, "content/index.md": page("Hi."), "components/Footer.tsx": copyOf((text) => text.replace(TITLE, '<p class="pc-footer-text">By us. {text}</p>')) });
	const outdated = await pancakemd(site.root, ["doctor"]);
	expect(outdated.output).toContain("the default changed after you copied Footer.tsx");

	const { code, output } = await pancakemd(site.root, ["upgrade", "--from", OLD]);
	expect(output).toContain("components/Footer.tsx has the changes in the default");
	expect(code).toBe(0);
	const text = await site.read("components/Footer.tsx");
	expect(text).toContain('<footer class="pc-footer">');
	expect(text).toContain("By us. {text}");
	expect(text.split("\n")[0]).toContain(`Copied from pancakemd ${VERSION}`);
	expect((await pancakemd(site.root, ["eject", "--update"])).output).toContain("no full copy whose default changed");
});

test("the same line changed on both sides gets marks, and the command fails", async () => {
	const site = testSite({ "content/index.md": page("Hi."), "components/Footer.tsx": copyOf((text) => text.replace('"pc-old"', '"pc-old mine"')) });
	const { code, output } = await pancakemd(site.root, ["eject", "--update", "Footer"]);
	expect(code).toBe(1);
	expect(output).toContain("changed the same lines");
	expect(await site.read("components/Footer.tsx")).toContain("<<<<<<< yours");
});

test("a copy that npm does not have stays as it is", async () => {
	const own = "// Copied from pancakemd 0.0.9 (abc). See\nexport default () => null;\n";
	const site = testSite({ "content/index.md": page("Hi."), "components/Footer.tsx": own });
	const { output } = await pancakemd(site.root, ["eject", "--update"]);
	expect(output).toContain("There is no PancakeMD 0.0.9");
	expect(await site.read("components/Footer.tsx")).toBe(own);
});

test("the newest version is not installed again, and work that is not in git stops the command", async () => {
	const site = testSite({ "package.json": MANIFEST, "content/index.md": page("Hi.") });
	Bun.spawnSync(["git", "init", "-q"], { cwd: site.root });
	await expect(upgrade(site.root, {})).rejects.toThrow("not in git yet");
	const { code, output } = await pancakemd(site.root, ["upgrade", "--force"]);
	expect(output).toContain(`PancakeMD ${VERSION} is the newest`);
	expect(output).toContain("no problems");
	expect(code).toBe(0);
	expect(await site.read("package.json")).toBe(MANIFEST);
	await expect(upgrade(site.root, { to: "9.9.9", force: true })).rejects.toThrow("There is no PancakeMD 9.9.9");
	site.write("package.json", '{ "dependencies": { "pancakemd": "workspace:*" } }');
	await expect(upgrade(site.root, { force: true })).rejects.toThrow('takes PancakeMD from "workspace:*"');
});

test("an old name tells what it is now, and can be repaired", async () => {
	RENAMES.push(
		{ since: "0.9.0", kind: "component", from: "CallOut", to: "Aside" },
		{ since: "0.9.0", kind: "option", from: "subtitle", to: "description" },
		{ since: "0.9.0", kind: "field", from: "weight", to: "order" },
		{ since: "0.9.0", kind: "style", from: "--pc-brand", to: "--pc-accent" },
		{ since: "0.8.0", kind: "style", from: ".pc-gone", advice: "Use a card" },
	);
	const site = testSite({
		"pancakemd.config.json": '{ "subtitle": "x" }',
		"content/index.md": "---\ntitle: Home\nweight: 3\n---\n\n<CallOut>Hi</CallOut>\n\n:::call-out\nHi\n:::\n",
		"components/brand.css": ":root { --pc-brand: red; }\n.pc-gone { color: red; }\n",
	});
	const problems = await check(site.root, { quiet: true });
	expect(problems.find(({ message }) => message.includes("pc-gone"))?.hint).toBe("PancakeMD 0.8.0 no longer has it. Use a card");
	expect(problems.find(({ code }) => code === "component/unknown")?.hint).toBe("It is <Aside> since PancakeMD 0.9.0");
	const left = await check(site.root, { quiet: true, fix: true, renamesOnly: true });
	expect(left.map(({ message }) => message)).toEqual(["unknown .pc-gone"]);
	expect(await site.read("content/index.md")).toBe("---\ntitle: Home\norder: 3\n---\n\n<Aside>Hi</Aside>\n\n:::aside\nHi\n:::\n");
	expect(await site.read("components/brand.css")).toContain("--pc-accent: red");
});

test("check finds names of the theme that do nothing, and none that the site makes itself", async () => {
	const site = testSite({
		"content/index.md": page("Hi."),
		"components/Price.tsx": 'export default () => <p class="pc-price" data-pc-price style="color: var(--pc-mine)">1</p>;',
		"components/Price.client.ts": 'import { behavior } from "pancakemd/client";\nexport default behavior("[data-pc-prize]", () => {});\n',
		"components/Aside.css": ".pc-aside-tip { --pc-acent: red; }\n/* .pc-comment */\n.pc-price, [data-pc-price] { --pc-mine: 1px; }\n.pc-footer-oldest { color: red; }\n",
	});
	const problems = await check(site.root, { quiet: true });
	expect(problems.map(({ message, line, hint }) => `${line} ${message}. ${hint}`).sort()).toEqual([
		"1 unknown --pc-acent. Did you mean --pc-accent?",
		"2 unknown data-pc-prize. The default theme has no such name in this version, so this does nothing",
		"4 unknown .pc-footer-oldest. The default theme has no such name in this version, so this does nothing",
	]);
});

test("the changelog between two versions, and the package manager of a project", () => {
	const text = "# Changelog\n\n## [Unreleased]\n\n### Added\n\n- Later\n\n## [0.3.0] - 2027-01-01\n\n### Changed\n\n- `a` is [b](https://x.y)\n  now\n\n## [0.2.0] - 2026-12-31\n\n### Changed\n\n- Old\n";
	expect([...changesSince(text, "0.2.0", "0.3.0")]).toEqual([["Changed", ["a is b now"]]]);
	const { root } = testSite({ "pnpm-lock.yaml": "", ".git/x": "", "docs/package.json": "{}", "own/package.json": '{ "packageManager": "yarn@4.0.0" }' });
	expect(managerOf(join(root, "docs"))).toBe("pnpm");
	expect(managerOf(join(root, "own"))).toBe("yarn");
});
