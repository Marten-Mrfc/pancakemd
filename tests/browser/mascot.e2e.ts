import { BASE_URL, DOCS_URL } from "../support/kitchen-sink";
import { expect, test } from "../support/test";

const PICTURE = /search-box[^/]*\.svg/;

test("the docs load the picture for an empty search only when nothing is found", async ({ page }) => {
	const pictures: string[] = [];
	page.on("request", (request) => PICTURE.test(request.url()) && pictures.push(request.url()));
	// A slow line shows a message while the index comes in, which is not the same as nothing found.
	await page.route("**/search/**", async (route) => {
		await new Promise((done) => setTimeout(done, 700));
		await route.continue();
	});
	await page.goto(`${DOCS_URL}guide/start/`);
	await page.keyboard.press("Control+k");
	await page.keyboard.type("install");
	await expect(page.getByRole("option").first()).toBeVisible();
	expect(pictures).toEqual([]);
	const loaded = page.waitForResponse(PICTURE);
	await page.getByRole("combobox").fill("qzxv");
	expect((await loaded).ok()).toBe(true);
});

test("the 404 page of the docs has the mascot in its number, which comes to rest", async ({ page }) => {
	await page.goto(`${DOCS_URL}404.html`);
	const picture = page.locator(".mascot-404 svg");
	await expect(picture).toBeVisible();
	const ends = await picture.evaluate((svg) => svg.getAnimations({ subtree: true }).map((motion) => Number(motion.effect?.getComputedTiming().endTime)));
	expect(ends.length).toBeGreaterThan(0);
	expect(Math.max(...ends)).toBeLessThanOrEqual(5000);
	await page.emulateMedia({ reducedMotion: "reduce" });
	expect(await picture.evaluate((svg) => svg.getAnimations({ subtree: true }).length)).toBe(0);
});

test("a site made with PancakeMD has no mascot", async ({ request }) => {
	const missing = await request.get(`${BASE_URL}no-such-page/`);
	expect(missing.status()).toBe(404);
	expect(await missing.text()).not.toContain("mascot");
});
