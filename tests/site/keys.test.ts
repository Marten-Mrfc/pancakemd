import { expect, test } from "bun:test";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { START } from "../support/cli";
import { page, testSite } from "../support/site";

/** Runs a command in a terminal. `type` waits for a text on the screen before it presses a key. */
function inTerminal(cwd: string, args: string[], more: Record<string, string> = { NO_COLOR: "1" }) {
	const { CI: _ci, GITHUB_ACTIONS: _actions, ...env } = process.env;
	let screen = "";
	const decoder = new TextDecoder();
	const process_ = Bun.spawn([...START, ...args], {
		cwd,
		env: { ...env, TERM: "xterm-256color", ...more },
		terminal: { cols: 100, rows: 40, data: (_terminal, data) => void (screen += decoder.decode(data, { stream: true })) },
	});
	const shows = async (text: string) => {
		for (let i = 0; i < 120 && !screen.includes(text); i++) {
			await Bun.sleep(25);
		}
		expect(screen).toContain(text);
	};
	const type = async (key: string, after: string) => {
		await shows(after);
		// The keyboard is ready a moment after the text is there.
		await Bun.sleep(300);
		screen = "";
		process_.terminal?.write(key);
	};
	return { type, shows, exited: process_.exited };
}

test.skipIf(process.platform === "win32")("dev repairs, restarts and stops with one key", async () => {
	const site = testSite({ "content/index.md": page("[a](./setpu.md)"), "content/setup.md": "# Setup\n\nText\n" });
	const { type, shows, exited } = inTerminal(site.root, ["dev"]);
	await type("f", "q quit");
	await shows("Repaired 1 problem");
	expect(await site.read("content/index.md")).toContain("[a](./setup.md)");
	await type("r", "no problems");
	await type("q", "everything read again");
	expect(await exited).toBe(0);
}, 20_000);

test.skipIf(process.platform === "win32")("dev tells when a page has no mistakes left", async () => {
	const site = testSite({ "content/index.md": page("[a](./gone.md)") });
	const { type, shows, exited } = inTerminal(site.root, ["dev"]);
	await shows("links to ./gone.md");
	await Bun.sleep(300);
	writeFileSync(join(site.root, "content/index.md"), page("Hi"));
	await shows("index.md has no mistakes left");
	await type("q", "no mistakes left");
	expect(await exited).toBe(0);
}, 20_000);

test.skipIf(process.platform === "win32")("new asks where and what, and makes nothing after Escape", async () => {
	const site = testSite({ "other.txt": "x" });
	const stopped = inTerminal(site.root, ["new"]);
	await stopped.type("\x1b", "Where should the site go?");
	expect(await stopped.exited).toBe(130);
	expect(existsSync(join(site.root, "docs"))).toBe(false);

	const { type, shows, exited } = inTerminal(site.root, ["new"]);
	await type("my\r", "Where should the site go?");
	await type("\x1b[B\r", "What do you start with?");
	await type("n", "Install PancakeMD and start");
	await shows("cd my");
	expect(await exited).toBe(0);
	expect(existsSync(join(site.root, "my/pancakemd.config.ts"))).toBe(true);
});

/** The variables of a terminal, without those of the one that the tests run in. */
const WINDOWS_TERMINAL = { WT_SESSION: "1", TERM_PROGRAM: "", NO_COLOR: "", FORCE_COLOR: "", TMUX: "", SSH_CONNECTION: "" };

test.skipIf(process.platform === "win32")("dev tells the tab and the taskbar when the site is broken, and gives them back", async () => {
	const site = testSite({ "content/index.md": page("[a](./gone.md)") });
	const { type, shows, exited } = inTerminal(site.root, ["dev"], WINDOWS_TERMINAL);
	await shows("\x1b]0;▲ 1 ");
	await shows("\x1b[4:3m\x1b[58:5:3m\x1b[33m./gone.md");
	await shows("https://pancakemd.com/reference/problems/#link-missing-page");
	await Bun.sleep(300);
	writeFileSync(join(site.root, "pancakemd.config.ts"), "export default {");
	await shows("\x1b]9;4;2;100");
	writeFileSync(join(site.root, "pancakemd.config.ts"), "export default {}");
	await shows("\x1b]9;4;0;0");
	await type("q", "reloaded");
	await shows("\x1b]0;\x1b\\");
	expect(await exited).toBe(0);
}, 20_000);

test.skipIf(process.platform !== "linux")("dev copies its address, and shows a code for a phone with --host", async () => {
	const site = testSite({ "content/index.md": page("Hi") });
	const { type, shows, exited } = inTerminal(site.root, ["dev"], WINDOWS_TERMINAL);
	await type("y", "restart");
	await shows("\x1b]52;c;");
	await type("p", "Copied http://localhost");
	await type("q", "--host");
	expect(await exited).toBe(0);

	const open = inTerminal(site.root, ["dev", "--host", "127.0.0.1"], WINDOWS_TERMINAL);
	await open.type("p", "restart");
	await open.shows("█▀▀▀▀▀█");
	await open.type("q", "Scan this");
	expect(await open.exited).toBe(0);
}, 20_000);

test.skipIf(process.platform === "win32")("add lets you choose a section that the site does not have", async () => {
	const site = testSite({ "content/index.md": page("Hi"), "content/blog.md": page("Mine") });
	const { type, shows, exited } = inTerminal(site.root, ["add"]);
	await type("faq\r", "What do you want to add?");
	await shows("Added faq at /faq/");
	expect(await exited).toBe(0);
	expect(existsSync(join(site.root, "content/faq.md"))).toBe(true);
});

test.skipIf(process.platform === "win32")("add page asks for the kind, the folder and the title, and Escape goes back", async () => {
	const site = testSite({ "content/index.md": page("Hi"), "content/guide/01-install.md": page("Install") });
	const { type, shows, exited } = inTerminal(site.root, ["add"]);
	await type("\r", "One new page");
	await type("tut\r", "What kind of page?");
	await type("\x1b", "Where does it go?");
	await type("\r", "What kind of page?");
	await type("\x1b[B\r", "Where does it go?");
	await type("\r", "What is the title?");
	await type("Maak een back-up\r", "Give the page a title");
	await shows("Added a page at /guide/maak-een-back-up/");
	expect(await exited).toBe(0);
	const text = await site.read("content/guide/02-maak-een-back-up.md");
	expect(text).toStartWith("---\ntitle: Maak een back-up\n");
	expect(text).toContain("<Steps>");
}, 20_000);

test.skipIf(process.platform === "win32")("add language and cloudflare ask what they need, and change the config", async () => {
	const site = testSite({ "content/index.md": page("Hallo"), "pancakemd.config.ts": 'export default {\n\ttitle: "Lantern",\n};\n' });
	const language = inTerminal(site.root, ["add", "language"]);
	await language.type("dutch\r", "What language is the site in now?");
	await language.type("english\r", "Which language do you want to add?");
	await language.shows("Added English at /en/");
	expect(await language.exited).toBe(0);
	const cloudflare = inTerminal(site.root, ["add", "cloudflare"]);
	await cloudflare.type("docs.example.com\r", "What address does the site get?");
	await cloudflare.type("n", "Is example.com a domain at Cloudflare?");
	await cloudflare.type("y", "Ask below each page if it helped");
	await cloudflare.shows("npx wrangler deploy");
	expect(await cloudflare.exited).toBe(0);
	expect(await site.read("pancakemd.config.ts")).toBe('export default {\n\ttitle: "Lantern",\n\tlanguages: ["nl", "en"],\n\tsite: "https://docs.example.com",\n\tcloudflare: { name: "lantern", feedback: true },\n};\n');
}, 20_000);
