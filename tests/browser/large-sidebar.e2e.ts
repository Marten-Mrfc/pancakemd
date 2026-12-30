import type { Page } from "@playwright/test";
import { expect, test } from "../support/dev-site";

const GROUPS = 10;
const PAGES = 100;

const files: Record<string, string> = { "content/index.md": "---\ntitle: Home\n---\n" };
for (let group = 0; group < GROUPS; group++) {
	for (let i = 0; i < PAGES; i++) {
		files[`content/guide/g${group}/p${i}.md`] = `---\ntitle: Page ${group}-${i}\n---\n\nText.\n`;
	}
}

const group = (page: Page, name: string) => page.locator("#pc-sidebar details", { has: page.locator("summary", { hasText: name }) });

test("a closed group of a large section gets its pages when it opens, and keeps them on the next page", async ({ page, startBuilt }) => {
	const site = await startBuilt(files);
	const requests: string[] = [];
	page.on("request", (request) => requests.push(request.url()));
	await page.goto(`${site.url}guide/g2/p5/`);
	await expect(group(page, "G2").getByRole("link")).toHaveCount(PAGES);
	await expect(group(page, "G5").locator("a")).toHaveCount(1);
	expect(requests.filter((url) => url.includes("sidebar"))).toEqual([]);

	await group(page, "G5").locator("summary").focus();
	await page.keyboard.press("Enter");
	await expect(group(page, "G5").getByRole("link")).toHaveCount(PAGES);
	await expect(group(page, "G5").locator("summary")).toBeFocused();
	await expect(group(page, "G6").locator("a")).toHaveCount(1);

	await group(page, "G2").getByRole("link", { name: "Page 2-6", exact: true }).click();
	await expect(page).toHaveURL(`${site.url}guide/g2/p6/`);
	await expect(group(page, "G5").getByRole("link")).toHaveCount(PAGES);
	await expect(page.locator('#pc-sidebar [aria-current="page"]')).toHaveText("Page 2-6");
	expect(requests.filter((url) => url.includes("sidebar"))).toHaveLength(1);
	await group(page, "G5").getByRole("link", { name: "Page 5-40", exact: true }).click();
	await expect(page).toHaveURL(`${site.url}guide/g5/p40/`);
});

test.describe("without JavaScript", () => {
	test.use({ javaScriptEnabled: false });
	test("a closed group leads to its first page, where it is open", async ({ page, startBuilt }) => {
		const site = await startBuilt(files);
		await page.goto(`${site.url}guide/g2/p5/`);
		await group(page, "G5").locator("summary").press("Enter");
		await group(page, "G5").getByRole("link").press("Enter");
		await expect(page).toHaveURL(`${site.url}guide/g5/p0/`);
		await expect(group(page, "G5").getByRole("link")).toHaveCount(PAGES);
	});
});

const flat: Record<string, string> = { "content/index.md": "---\ntitle: Home\n---\n", "content/list/index.md": "---\ntitle: List\n---\n" };
for (let i = 0; i < 1500; i++) {
	const number = String(i).padStart(4, "0");
	flat[`content/list/p${number}.md`] = `---\ntitle: Entry ${number}\n---\n\nText.\n`;
}

const more = (page: Page, name: string) => page.locator("#pc-sidebar").getByRole("link", { name, exact: true });

test("a long list has the links around the page, and gets the others at its ends", async ({ page, startBuilt }) => {
	const site = await startBuilt(flat);
	const requests: string[] = [];
	page.on("request", (request) => requests.push(request.url()));
	await page.goto(`${site.url}list/p0700/`);
	const links = page.locator("#pc-sidebar li:not(.pc-nav-more) a");
	const current = page.locator('#pc-sidebar [aria-current="page"]');
	await expect(current).toHaveText("Entry 0700");
	await expect(current).toBeInViewport();
	const before = await links.count();
	expect(before).toBeLessThan(200);
	expect(requests.filter((url) => url.includes("sidebar"))).toEqual([]);

	const first = more(page, "Entry 0650");
	await page.locator("#pc-sidebar").evaluate((nav) => (nav.scrollTop = 0));
	await expect(links).toHaveCount(before + 200);
	await expect(first).toBeInViewport();
	await expect(more(page, "Entry 0450")).toHaveCount(1);
	await expect(more(page, "Earlier pages")).toHaveAttribute("href", /p0449\/$/);

	await more(page, "More pages").focus();
	await expect(more(page, "Entry 0800")).toBeFocused();
	await expect(links).toHaveCount(before + 400);
	expect(requests.filter((url) => url.includes("sidebar"))).toHaveLength(1);

	const target = more(page, "Entry 0803");
	await target.scrollIntoViewIfNeeded();
	const top = (await target.boundingBox())?.y ?? 0;
	await target.click();
	await expect(current).toHaveText("Entry 0803");
	expect(Math.abs(((await current.boundingBox())?.y ?? 0) - top)).toBeLessThan(4);
});

test("a long list ends without a link to more", async ({ page, startBuilt }) => {
	const site = await startBuilt(flat);
	await page.goto(`${site.url}list/p1499/`);
	await expect(more(page, "More pages")).toHaveCount(0);
	await page.goto(`${site.url}list/p0100/`);
	await more(page, "Earlier pages").focus();
	await expect(more(page, "Earlier pages")).toHaveCount(0);
	await expect(more(page, "Entry 0000")).toHaveCount(1);
});

test.describe("a long list without JavaScript", () => {
	test.use({ javaScriptEnabled: false });
	test("leads to the pages further on", async ({ page, startBuilt }) => {
		const site = await startBuilt(flat);
		await page.goto(`${site.url}list/p0700/`);
		await more(page, "More pages").press("Enter");
		await expect(page).toHaveURL(`${site.url}list/p0800/`);
		await expect(more(page, "Entry 0850")).toHaveCount(1);
	});
});

const grouped: Record<string, string> = { "content/index.md": "---\ntitle: Home\n---\n" };
for (let i = 0; i < 400; i++) {
	const number = String(i).padStart(3, "0");
	grouped[`content/api/c${number}/one.md`] = `---\ntitle: One ${number}\n---\n\nText.\n`;
	grouped[`content/api/c${number}/two.md`] = `---\ntitle: Two ${number}\n---\n\nText.\n`;
}

test("many groups come in parts too, and a group from a later part opens", async ({ page, startBuilt }) => {
	const site = await startBuilt(grouped);
	await page.goto(`${site.url}api/c200/two/`);
	const groups = page.locator("#pc-sidebar details");
	await expect(groups).toHaveCount(150);
	await expect(page.locator("#pc-sidebar details[open]")).toHaveCount(1);
	await more(page, "Earlier pages").focus();
	await expect(groups).toHaveCount(300);
	await expect(more(page, "Earlier pages")).toHaveCount(0);
	await group(page, "C012").locator("summary").press("Enter");
	await more(page, "Two 012").click();
	await expect(page).toHaveURL(`${site.url}api/c012/two/`);
	await expect(page.locator('#pc-sidebar [aria-current="page"]')).toHaveText("Two 012");
});
