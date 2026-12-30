import { defineConfig } from "@playwright/test";
import { BASE_URL, DOCS_PORT, DOCS_URL, PORT } from "./support/kitchen-sink";
import { START } from "./support/cli";

/** Firefox and WebKit get what a reader operates. How every page is built up is the same in each engine, so only Chromium checks that. */
const OPERATED = /(actions|blocks|chart|code|code-types|compare|copy|details|diagrams|editions|feedback|flow|home|hotspots|not-found|peek|post-pages|posts|quiz|reference|replay|search|shell|sidebar-edge|spoiler|tabs|term|tour|try|video|wizard|zoom)\.e2e\.ts/;

const pancakemd = START.map((part) => JSON.stringify(part)).join(" ");

export default defineConfig({
	testDir: "browser",
	testMatch: "*.e2e.ts",
	outputDir: ".results",
	fullyParallel: true,
	/** CI sets TEST_WORKERS to what its server can take. */
	workers: Number(process.env.TEST_WORKERS ?? 4),
	forbidOnly: Boolean(process.env.CI),
	reporter: [["list"], ["./support/known-reporter.ts"]],
	timeout: 20_000,
	expect: { timeout: 4_000 },
	use: { baseURL: BASE_URL, viewport: { width: 1280, height: 800 } },
	projects: [
		{ name: "chromium", use: { browserName: "chromium" } },
		{ name: "firefox", use: { browserName: "firefox", launchOptions: { firefoxUserPrefs: { "dom.events.testing.asyncClipboard": true } } }, testMatch: OPERATED },
		{ name: "webkit", use: { browserName: "webkit" }, testMatch: OPERATED, expect: { timeout: 10_000 } },
	],
	webServer: [
		{ cwd: "../examples/kitchen-sink", url: BASE_URL, port: PORT },
		{ cwd: "../docs", url: DOCS_URL, port: DOCS_PORT },
	].map(({ cwd, url, port }) => ({
		command: `${pancakemd} build && ${pancakemd} preview --port ${port}`,
		cwd,
		url,
		reuseExistingServer: false,
		stderr: "pipe" as const,
	})),
});
