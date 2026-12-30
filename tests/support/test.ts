import { test as base } from "@playwright/test";
import { knownProblems } from "../known-problems";

export { expect } from "@playwright/test";

/** Chromium reports this when it opens a page without the fade, for example because the styles came a moment late. */
const SKIPPED_TRANSITION = "ViewTransition opt-in disabled";

/** Firefox and WebKit report a script that was still loading when the page closed. A file that is missing still fails, by its status. */
const STOPPED_IMPORT = /error loading dynamically imported module|Importing a module script failed/;

/** WebKit says this about every link that Chromium fetches ahead, because the site of the tests has no HTTPS. */
const NO_HTTPS = "Prefetch request denied: URL must be secure";

/** A page that fails the test when the browser logs an error, a script throws or a file is missing. */
export const test = base.extend<{ pageErrors: string[] }>({
	/** Lets a test read what was copied. Firefox knows no permission for it and gets a setting in playwright.config.ts. */
	permissions: ({ browserName }, use) => use({ chromium: ["clipboard-read", "clipboard-write"], webkit: ["clipboard-read"], firefox: [] }[browserName]),
	pageErrors: [
		async ({ page, browserName }, use) => {
			const errors: string[] = [];
			const isExpected = (text: string) => text.includes(SKIPPED_TRANSITION) || (browserName !== "chromium" && (STOPPED_IMPORT.test(text) || text.startsWith(NO_HTTPS)));
			page.on("pageerror", (error) => isExpected(error.message) || errors.push(`script error: ${error.message}`));
			page.on("console", (message) => message.type() === "error" && !isExpected(message.text()) && errors.push(`console: ${message.text()}`));
			page.on("response", (response) => response.status() >= 400 && errors.push(`${response.status()} ${response.url()}`));
			await use(errors);
			await check("loads", new URL(page.url()).pathname, async () => base.expect(errors).toEqual([]));
		},
		{ auto: true },
	],
});

/** Runs a check on one page. A failure that is listed in known-problems.ts is reported, but does not fail the run. */
export async function check(name: string, route: string, run: () => Promise<void>): Promise<void> {
	const known = knownProblems.find((p) => p.check === name && (typeof p.route === "string" ? p.route === route : p.route.test(route)));
	const annotate = (type: string, reason: string) => base.info().annotations.push({ type, description: `${name}: ${reason}` });
	try {
		await run();
	} catch (error) {
		if (!known) {
			throw error;
		}
		annotate("known", `${known.id} ${known.reason}`);
		return;
	}
	if (typeof known?.route === "string") {
		annotate("fixed", `${known.id} ${known.reason}`);
	}
}
