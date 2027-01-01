import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "../support/dev-site";

const page = (title: string, body = "Text.") => `---\ntitle: ${title}\n---\n\n${body}\n`;
const files = {
	"content/index.md": page("Home"),
	"content/guide/lamp.md": page("Lamp", "A lamp gives light.\n\n## Power\n\nThe lantern uses 5 watts."),
	"pancakemd.config.ts": 'export default { title: "Lantern", browserAi: true };',
};

interface Fake {
	state?: string;
	/** Fails this many times first. */
	failures?: number;
	/** Never ends its answer. */
	isSlow?: boolean;
	/** The download fails halfway. */
	isBroken?: boolean;
	/** The model is there, and only the part for key points is not. */
	hasBase?: boolean;
}

/** Stands in for the model of Chrome, which needs 22 GB of disk space and a screen. */
async function withModel(browser: Page, fake: Fake = {}): Promise<void> {
	await browser.addInitScript(({ state = "available", failures = 0, isSlow = false, isBroken = false, hasBase = false }: Fake) => {
		const asked: string[] = [];
		let left = failures;
		let now = state;
		let made = 0;
		async function* answer(text: string, given: string, { signal }: { signal: AbortSignal }) {
			asked.push(given);
			if (left-- > 0) {
				throw new Error("out of memory");
			}
			for (const word of text.split(/(?<= )/)) {
				yield word;
			}
			if (isSlow) {
				await new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
			}
		}
		const create = async ({ monitor }: { monitor?(target: EventTarget): void }) => {
			Object.assign(window, { made: ++made });
			if (now !== "available") {
				const target = new EventTarget();
				monitor?.(target);
				for (const loaded of [0.5, 1]) {
					await new Promise((done) => setTimeout(done, 600));
					if (isBroken && loaded === 1) {
						throw new Error("no space");
					}
					target.dispatchEvent(new ProgressEvent("downloadprogress", { loaded, total: 1 }));
				}
				now = "available";
			}
			return {
				inputQuota: 5000,
				contextWindow: 9000,
				measureInputUsage: async (text: string) => text.length / 4,
				summarizeStreaming: (text: string, options: { signal: AbortSignal }) => answer("- It gives **light**\n- It uses `5` watts\n- See <img src=x onerror=alert(1)>", text, options),
				promptStreaming: (text: string, options: { signal: AbortSignal }) => answer("It uses 5 watts, see [here](https://evil.example/).", text, options),
				destroy() {},
			};
		};
		const model = { availability: async () => now, create };
		Object.assign(window, { asked, made, Summarizer: model, LanguageModel: hasBase ? { ...model, availability: async () => "available" } : model });
	}, fake);
}

const asked = (browser: Page) => browser.evaluate(() => (window as unknown as { asked: string[] }).asked);

async function choose(browser: Page, name: string) {
	await browser.getByRole("button", { name: "More ways to use this page" }).click();
	await browser.getByRole("button", { name }).click();
	return browser.getByRole("dialog", { name });
}

test("without a model in the browser there is nothing to see", async ({ page: browser, startBuilt }) => {
	await withModel(browser, { state: "unavailable" });
	const site = await startBuilt(files);
	await browser.goto(`${site.url}guide/lamp/`, { waitUntil: "networkidle" });
	await expect(browser.locator("[data-pc-ai]")).toHaveCount(2);
	await expect(browser.locator("[data-pc-ai]:not([hidden])")).toHaveCount(0);
});

test("gives the key points of a page, as text only", async ({ page: browser, startBuilt }) => {
	await withModel(browser);
	const site = await startBuilt(files);
	await browser.goto(`${site.url}guide/lamp/`);
	const dialog = await choose(browser, "Key points of this page");
	await expect(dialog.getByRole("listitem")).toHaveText(["It gives light", "It uses 5 watts", "See <img src=x onerror=alert(1)>"]);
	await expect(dialog.locator("img")).toHaveCount(0);
	expect((await asked(browser))[0]).toContain("A lamp gives light.");
	await expect.poll(() => dialog.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
	const { violations } = await new AxeBuilder({ page: browser }).include(".pc-assist").analyze();
	expect(violations.map(({ id }) => id)).toEqual([]);
	await browser.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await choose(browser, "Key points of this page");
	await expect(dialog.getByRole("listitem")).toHaveCount(3);
	expect(await asked(browser)).toHaveLength(1);
});

test("answers a question from the pages, with links to them", async ({ page: browser, startBuilt }) => {
	await withModel(browser);
	const site = await startBuilt(files);
	await browser.goto(site.url);
	const dialog = await choose(browser, "Ask about these docs");
	await expect(dialog.getByRole("textbox", { name: "Your question" })).toBeFocused();
	await browser.keyboard.type("How many watts does the lantern use?");
	await browser.keyboard.press("Enter");
	await expect(dialog.getByText("It uses 5 watts, see here.")).toBeVisible();
	await expect(dialog.getByRole("link")).toHaveText(["Lamp"]);
	expect((await asked(browser))[0]).toContain("The lantern uses 5 watts.");
	await browser.keyboard.type("zzzz qqqq");
	await browser.keyboard.press("Enter");
	await expect(dialog.getByText("Nothing in these docs matches that.")).toBeVisible();
	await dialog.getByRole("link", { name: "Lamp" }).click();
	await expect(browser).toHaveURL(/\/guide\/lamp\/#power$/);
});

test("says what a download means before it starts, and offers other ways", async ({ page: browser, startBuilt }) => {
	await withModel(browser, { state: "downloadable" });
	const site = await startBuilt({ ...files, "pancakemd.config.ts": 'export default { title: "Lantern", site: "https://docs.example.com", browserAi: true };' });
	await browser.goto(site.url);
	await browser.getByRole("button", { name: "More ways to use this page" }).click();
	await expect(browser.getByText("Needs a download first")).toHaveCount(2);
	await browser.keyboard.press("Escape");
	const dialog = await choose(browser, "Key points of this page");
	await expect(dialog.getByText("About 4 GB")).toBeVisible();
	await expect(dialog.getByText("On-device AI")).toBeVisible();
	await expect(dialog.getByRole("link", { name: "Claude" })).toHaveAttribute("href", /claude/);
	await expect(dialog.getByRole("progressbar")).toHaveCount(0);
	await expect.poll(() => dialog.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0);
	const { violations } = await new AxeBuilder({ page: browser }).include(".pc-assist").analyze();
	expect(violations.map(({ id }) => id)).toEqual([]);
	await dialog.getByRole("button", { name: "No thanks" }).click();
	await expect(dialog).toBeHidden();
	expect(await browser.evaluate(() => (window as unknown as { made: number }).made)).toBe(0);
});

test("shows how far the download is, and goes on while the window is closed", async ({ page: browser, startBuilt }) => {
	await withModel(browser, { state: "downloadable" });
	const site = await startBuilt(files);
	await browser.goto(site.url);
	const dialog = await choose(browser, "Key points of this page");
	await dialog.getByRole("button", { name: "Download the AI model" }).click();
	await expect(dialog.getByText("Downloading the AI model: 50%")).toBeVisible();
	await expect(dialog.getByText("Reading…")).toBeHidden();
	await expect(dialog.getByText("It can be wrong")).toBeHidden();
	await browser.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await choose(browser, "Key points of this page");
	await expect(dialog.getByRole("listitem")).toHaveCount(3);
	await expect(dialog.getByRole("progressbar")).toHaveCount(0);
	await expect(dialog.getByText("It can be wrong")).toBeVisible();
	expect(await browser.evaluate(() => (window as unknown as { made: number }).made)).toBe(1);
});

test("a download that is already busy, or fails, says so without asking again", async ({ page: browser, startBuilt }) => {
	await withModel(browser, { state: "downloading", isBroken: true });
	const site = await startBuilt(files);
	await browser.goto(site.url);
	const dialog = await choose(browser, "Ask about these docs");
	await expect(dialog.getByText("Downloading the AI model: 50%")).toBeVisible();
	await expect(dialog.getByRole("paragraph").filter({ hasText: "Your browser could not get the AI model." })).toBeVisible();
	await expect(dialog.getByRole("progressbar")).toHaveCount(0);
});

test("a small addition to a model that is there needs no question", async ({ page: browser, startBuilt }) => {
	await withModel(browser, { state: "downloadable", hasBase: true });
	const site = await startBuilt(files);
	await browser.goto(site.url);
	const dialog = await choose(browser, "Key points of this page");
	await expect(dialog.getByRole("listitem")).toHaveCount(3);
});

test("a question can be stopped, and a failure says so", async ({ page: browser, startBuilt }) => {
	await withModel(browser, { isSlow: true, failures: 1 });
	const site = await startBuilt(files);
	await browser.goto(site.url);
	const dialog = await choose(browser, "Ask about these docs");
	const question = dialog.getByRole("textbox");
	await question.fill("lantern watts");
	await question.press("Enter");
	await expect(dialog.getByText("The AI in your browser gave no answer.")).toBeVisible();
	await question.fill("lantern watts");
	await question.press("Enter");
	await expect(dialog.getByText("It uses 5 watts")).toBeVisible();
	await dialog.getByRole("button", { name: "Stop" }).click();
	await expect(dialog.getByRole("button", { name: "Stop" })).toBeHidden();
	await expect(question).toBeFocused();
	await expect(dialog.getByRole("button", { name: "Ask", exact: true })).toBeVisible();
});
