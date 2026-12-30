import { DOCS_URL, docsRoutes } from "../support/kitchen-sink";
import { checkPages } from "../support/page-checks";
import { expect, test } from "../support/test";

test.use({ baseURL: DOCS_URL });

checkPages(docsRoutes());

test("the home page stays in place while it loads slowly", async ({ page }) => {
	const devtools = await page.context().newCDPSession(page);
	await devtools.send("Network.enable");
	await devtools.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 94_000 });
	await page.addInitScript(() => {
		const state = window as unknown as { moved: number };
		state.moved = 0;
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				state.moved += (entry as unknown as { value: number }).value;
			}
		}).observe({ type: "layout-shift", buffered: true });
	});
	await page.goto("/");
	await page.waitForLoadState("networkidle");
	expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBe(0);
});
