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
		const state = window as unknown as { moved: string[] };
		state.moved = [];
		const place = ({ x, y, width, height }: DOMRectReadOnly) => [x, y, width, height].map(Math.round).join(" ");
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) {
				const { sources } = entry as unknown as { sources: { node?: Element; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] };
				// Chrome also names text that is drawn again in the very same place. No reader sees that.
				if (sources.length > 0 && sources.every((source) => place(source.previousRect) === place(source.currentRect))) {
					continue;
				}
				state.moved.push(`after ${Math.round(entry.startTime)} ms: ${sources.map(({ node, previousRect, currentRect }) => `${node?.nodeName} ${node?.className ?? ""} from ${place(previousRect)} to ${place(currentRect)}`).join(", ")}`);
			}
		}).observe({ type: "layout-shift", buffered: true });
	});
	await page.goto("/");
	await page.waitForLoadState("networkidle");
	expect(await page.evaluate(() => (window as unknown as { moved: string[] }).moved)).toEqual([]);
});
