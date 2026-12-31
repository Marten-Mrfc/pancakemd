import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Page } from "@playwright/test";
import { BASE_URL, DOCS_URL } from "../support/kitchen-sink";
import { expect, test } from "../support/test";

const FROM = "/layout/long-page/";
const TO = "/layout/prose/";
const PAUSE = 120;

/** As in a browser that cannot take over the step to another page, so each page is a new document. */
const wholeLoads = (page: Page) => page.addInitScript(() => Reflect.deleteProperty(window, "NavigationPrecommitController"));

/** Where a page is cut: the browser gets it in parts, with a pause between them. */
type Cuts = (html: string) => number[];

const inHeaderAndText: Cuts = (html) => [html.indexOf('<div class="pc-shell"'), html.indexOf('id="pc-main"') + 700];

/** Serves the site as a slow line does. */
async function slowSite(cutsOf: Cuts): Promise<{ url: string; server: Server; prefetched: string[] }> {
	const prefetched: string[] = [];
	const server = createServer(async (request, response) => {
		if (request.headers["sec-purpose"]?.includes("prefetch")) {
			prefetched.push(request.url ?? "");
		}
		const answer = await fetch(new URL(request.url ?? "/", BASE_URL));
		const type = answer.headers.get("content-type") ?? "";
		response.writeHead(answer.status, { "content-type": type });
		if (!type.includes("text/html")) {
			response.end(Buffer.from(await answer.arrayBuffer()));
			return;
		}
		const html = await answer.text();
		const cuts = [0, ...cutsOf(html), html.length];
		for (let i = 1; i < cuts.length; i++) {
			response.write(html.slice(cuts[i - 1], cuts[i]));
			await new Promise((resolve) => setTimeout(resolve, PAUSE));
		}
		response.end();
	});
	await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
	return { url: `http://localhost:${(server.address() as AddressInfo).port}`, server, prefetched };
}

/** Where the frame of the page is, now and at the moment the browser first showed the page. */
const watch = () => {
	const place = (selector: string) => {
		const box = document.querySelector(selector)?.getBoundingClientRect();
		return box && [box.left, box.top, box.width].map(Math.round).join(" ");
	};
	const frame = () => [".pc-theme", ".pc-sidebar", ".pc-main", ".pc-toc"].map(place);
	Object.assign(window, { frame });
	addEventListener("pagereveal", (event) => Object.assign(window, { shown: frame(), moved: Boolean((event as Event & { viewTransition?: unknown }).viewTransition) }));
};
const frames = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { shown: string[]; moved: boolean }), now: (window as unknown as { frame(): string[] }).frame() }));

test("a page that arrives slowly is shown when its text is there, and nothing moves", async ({ page }) => {
	await wholeLoads(page);
	const { url, server } = await slowSite(inHeaderAndText);
	await page.addInitScript(watch);
	await page.goto(url + FROM);
	const before = (await frames(page)).now;
	await page.locator(`.pc-sidebar a[href="${TO}"]`).click();
	await page.waitForURL(url + TO);
	await page.waitForLoadState();
	const after = await frames(page);
	expect(after.moved).toBe(true);
	expect(after.shown).toEqual(before);
	expect(after.now).toEqual(before);
	server.closeAllConnections();
	server.close();
});

/** The browser may paint a page that it has read only half of. Each of these places once moved something when the rest came. */
const HALVES: { name: string; route: string; after: string }[] = [
	{ name: "in the footer", route: "/glossary/fade/", after: '<footer class="pc-footer"><div class="pc-footer-inner">' },
	{ name: "before the name of a code block", route: "/code/code-blocks/", after: 'data-titled="">' },
	{ name: "in the first row of a table", route: "/blocks/keys-and-commands/", after: "<tbody>\n<tr><td>" },
	{ name: "below the title of a post", route: "/blog/dimming/", after: '<div class="pc-byline pc-byline-stacked" data-zoom="false">' },
];

for (const { name, route, after } of HALVES) {
	test(`nothing moves on a page that was cut ${name}`, async ({ page }) => {
		let at = -1;
		const { url, server } = await slowSite((html) => {
			at = html.indexOf(after);
			return [at + after.length];
		});
		await page.addInitScript(() => {
			const state = window as unknown as { moved: number };
			state.moved = 0;
			new PerformanceObserver((list) => {
				for (const entry of list.getEntries()) {
					state.moved += (entry as unknown as { value: number }).value;
				}
			}).observe({ type: "layout-shift", buffered: true });
		});
		await page.goto(url + route, { waitUntil: "networkidle" });
		expect(at, `${route} has no ${after}`).toBeGreaterThan(0);
		expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBeLessThan(0.0003);
		server.closeAllConnections();
		server.close();
	});
}

test("the old page stays whole under the new one, so the screen is never empty between two pages", async ({ page }) => {
	await wholeLoads(page);
	await page.addInitScript(() => {
		addEventListener("pagereveal", async (event) => {
			const transition = (event as Event & { viewTransition?: ViewTransition }).viewTransition;
			await transition?.ready;
			const animations = document.getAnimations() as CSSAnimation[];
			const of = (part: string) => animations.filter((a) => (a.effect as KeyframeEffect).pseudoElement === part).map((a) => a.animationName);
			const style = getComputedStyle(document.documentElement, "::view-transition-old(root)");
			Object.assign(window, { fades: { old: of("::view-transition-old(root)"), next: of("::view-transition-new(root)"), opacity: style.opacity, display: style.display } });
		});
	});
	await page.goto(FROM);
	await page.locator(`.pc-sidebar a[href="${TO}"]`).click();
	await page.waitForURL(`**${TO}`);
	await expect.poll(() => page.evaluate(() => (window as unknown as { fades?: unknown }).fades)).toEqual({ old: [], next: ["pc-page-in"], opacity: "1", display: "block" });
});

test("the landing page lifts off the docs as one solid sheet, and comes back down over them", async ({ page }) => {
	await wholeLoads(page);
	await page.addInitScript(() => {
		addEventListener("pagereveal", async (event) => {
			const transition = (event as Event & { viewTransition?: ViewTransition }).viewTransition;
			await transition?.ready;
			const root = document.documentElement;
			const animations = document.getAnimations() as CSSAnimation[];
			const parts = animations.map((a) => (a.effect as KeyframeEffect).pseudoElement ?? "");
			const nameOf = (part: string) => animations[parts.indexOf(part)]?.animationName;
			const opacity = ["old", "new"].map((side) => getComputedStyle(root, `::view-transition-${side}(root)`).opacity);
			const hasSidebar = parts.some((part) => part.includes("(pc-sidebar)"));
			Object.assign(window, { sheet: { old: nameOf("::view-transition-old(root)"), next: nameOf("::view-transition-new(root)"), opacity, hasSidebar } });
		});
	});
	const sheet = () => page.evaluate(() => (window as unknown as { sheet?: unknown }).sheet);
	const lifts = { old: "pc-sheet", next: undefined, opacity: ["1", "1"], hasSidebar: false };
	const lands = { ...lifts, old: undefined, next: "pc-sheet" };
	await page.goto(DOCS_URL);
	await page.locator('.pc-main a[href="/guide/start/"]').first().click();
	await page.waitForURL("**/guide/start/");
	await expect.poll(sheet).toEqual(lifts);
	await page.locator(".pc-header-start > .pc-brand").click();
	await page.waitForURL(DOCS_URL);
	await expect.poll(sheet).toEqual(lands);
	await page.goBack();
	await page.waitForURL("**/guide/start/");
	await expect.poll(sheet).toEqual(lifts);
	await page.locator('.pc-sidebar a[href="/guide/writing/"]').click();
	await page.waitForURL("**/guide/writing/");
	await expect.poll(sheet).toMatchObject({ next: "pc-page-in" });
});

test("the theme spreads from the button, and a second click at once ends in the first theme", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	await page.goto(FROM);
	const root = page.locator("html");
	const button = page.getByRole("button", { name: "Dark theme" });
	await button.click();
	await expect(root).toHaveAttribute("data-pc-switching", "dark");
	const animations = () => page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
	await expect.poll(animations).toContain("pc-eclipse");
	await button.click();
	await expect(button).toHaveAttribute("aria-pressed", "false");
	await expect(root).not.toHaveAttribute("data-pc-switching");
	await expect(root).not.toHaveAttribute("data-pc-theme");
	await expect(root).not.toHaveAttribute("style", /--pc/);
});

/** Until a page is painted the browser shows an empty one in the colour of this tag, as it was when it was added. */
test("a page in the light theme is never announced as dark on a dark system", async ({ page }) => {
	await page.addInitScript(() => {
		const state = window as unknown as { schemes: string[] };
		state.schemes = [];
		new MutationObserver(() => {
			const now = document.querySelector<HTMLMetaElement>("meta[name=color-scheme]")?.content;
			if (now && now !== state.schemes.at(-1)) {
				state.schemes.push(now);
			}
		}).observe(document, { childList: true, subtree: true, attributes: true });
	});
	const schemes = () => page.evaluate(() => (window as unknown as { schemes: string[] }).schemes);
	await page.emulateMedia({ colorScheme: "dark" });
	await page.goto(FROM);
	expect(await schemes()).toEqual(["light dark"]);
	await page.getByRole("button", { name: "Dark theme" }).click();
	await expect(page.locator("html")).toHaveAttribute("data-pc-theme", "light");
	await page.goto(TO);
	expect(await schemes()).toEqual(["light"]);
	expect(await (await page.request.get(TO)).text()).not.toMatch(/<meta name="color-scheme"(?![^>]*><\/noscript>)/);
});

test("with less motion the theme changes at once", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
	await page.goto(FROM);
	await page.getByRole("button", { name: "Dark theme" }).click();
	await expect(page.locator("html")).toHaveAttribute("data-pc-theme", "dark");
	await expect(page.locator("html")).not.toHaveAttribute("data-pc-switching");
});

test("the sidebar keeps its place on the next page, from its first frame", async ({ page }) => {
	await wholeLoads(page);
	await page.setViewportSize({ width: 1280, height: 420 });
	await page.addInitScript(() => {
		addEventListener("pagereveal", () => requestAnimationFrame(() => Object.assign(window, { first: document.getElementById("pc-sidebar")?.scrollTop })));
	});
	await page.goto(FROM);
	const link = page.locator(`.pc-sidebar a[href="${TO}"]`);
	await page.locator("#pc-sidebar").evaluate((nav) => (nav.scrollTop += 60));
	await link.hover();
	const before = await page.locator("#pc-sidebar").evaluate((nav) => nav.scrollTop);
	expect(before).toBeGreaterThan(0);
	await link.click();
	await page.waitForURL(`**${TO}`);
	await expect.poll(() => page.evaluate(() => (window as unknown as { first?: number }).first)).toBe(before);
	expect(await page.locator("#pc-sidebar").evaluate((nav) => nav.scrollTop)).toBe(before);
});

/** Otherwise Chrome works out the styles of every element again when the root changes, which it does twice for each step to another page. */
test("the root has no colour of its own for selected text", async ({ page }) => {
	await page.goto(FROM);
	const colorOf = (selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element, "::selection").backgroundColor);
	expect(await colorOf("html")).toBe("rgba(0, 0, 0, 0)");
	expect(await colorOf(".pc-content p")).not.toBe("rgba(0, 0, 0, 0)");
});

/** Which links Chrome may fetch ahead. When it does so differs per version: 159 does it while it imitates a phone, 153 does not. */
async function fetchedAhead(page: Page, route: string): Promise<string[]> {
	const session = await page.context().newCDPSession(page);
	let routes: string[] = [];
	session.on("Preload.preloadingAttemptSourcesUpdated", ({ preloadingAttemptSources }) => {
		routes = preloadingAttemptSources.filter(({ key }) => key.action === "Prefetch").map(({ key }) => new URL(key.url).pathname);
	});
	await session.send("Preload.enable");
	await page.goto(route);
	await expect.poll(() => routes).not.toEqual([]);
	await session.detach();
	return routes;
}

test("links in the text can be fetched before a tap, and not the menu, a list of cards or links within the page", async ({ page }) => {
	const text = await fetchedAhead(page, TO);
	expect(text).toContain("/layout/headings/");
	expect(text).not.toContain(TO);
	expect(text.length).toBeLessThan(5);
	expect(await fetchedAhead(page, `${DOCS_URL}components/`)).not.toContain("/components/steps/");
});

test("the sidebar also gets its place back on a page that is shown before it was read", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 420 });
	const { url, server } = await slowSite((html) => {
		const header = html.indexOf('<div class="pc-shell"');
		return [header, header, header, header];
	});
	await page.goto(url + FROM);
	const sidebar = page.locator("#pc-sidebar");
	const place = (await sidebar.evaluate((nav) => nav.scrollTop)) - 30;
	await sidebar.evaluate((nav, top) => (nav.scrollTop = top), place);
	await page.reload();
	await expect.poll(() => sidebar.evaluate((nav) => nav.scrollTop)).toBe(place);
	server.closeAllConnections();
	server.close();
});

/** Marks the document, so that a whole load is seen. */
const mark = (page: Page) => page.evaluate(() => Object.assign(window, { isMarked: true }));
const isMarked = (page: Page) => page.evaluate(() => "isMarked" in window);
/** The script that does this comes after the page. */
const followsLinks = (page: Page) => expect.poll(() => page.evaluate(() => document.querySelector("script[type=speculationrules]")?.textContent?.includes("prerender"))).toBe(false);

test("the next page comes in without a new document, and back goes to the same place", async ({ page }) => {
	await page.goto(FROM);
	await followsLinks(page);
	await mark(page);
	await page.evaluate(() => scrollTo(0, 700));
	await page.locator(`.pc-sidebar a[href="${TO}"]`).click();
	await page.waitForURL(`**${TO}`);
	await expect(page.locator(`.pc-sidebar a[href="${TO}"]`)).toHaveAttribute("aria-current", "page");
	expect(await page.evaluate(() => [scrollY, document.querySelectorAll("head > title").length, document.querySelectorAll("body").length])).toEqual([0, 1, 1]);
	const title = await page.title();
	expect(title).toContain(await page.locator("h1").innerText());
	await page.getByRole("button", { name: "Dark theme" }).click();
	await page.locator(".pc-search-open").click();
	await expect(page.locator(".pc-search")).toBeVisible();
	await page.keyboard.press("Escape");
	await page.goBack();
	await page.waitForURL(`**${FROM}`);
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(700);
	expect(await isMarked(page)).toBe(true);
});

test("a page with a script from elsewhere, and one that is not there, load whole", async ({ page, pageErrors }) => {
	await page.route(`**${TO}`, async (route) => {
		const answer = await route.fetch();
		await route.fulfill({ response: answer, body: (await answer.text()).replace("</head>", '<script src="https://example.test/count.js"></script></head>') });
	});
	await page.route("https://example.test/**", (route) => route.fulfill({ contentType: "text/javascript", body: "window.visits = 1" }));
	await page.goto(FROM);
	await followsLinks(page);
	// What the browser fetches ahead does not pass through the route above.
	await page.evaluate(() => document.querySelector("script[type=speculationrules]")?.remove());
	await mark(page);
	await page.locator(`.pc-sidebar a[href="${TO}"]`).click();
	// Unlike a poll, this goes on when the page makes place for the next one.
	await page.waitForFunction(() => (window as unknown as { visits?: number }).visits === 1);
	expect(await isMarked(page)).toBe(false);
	await page.goto(FROM);
	await followsLinks(page);
	await mark(page);
	await page.evaluate(() => location.assign("/not-a-page/"));
	await page.waitForURL("**/not-a-page/");
	await expect(page.locator("h1")).toBeVisible();
	expect(await isMarked(page)).toBe(false);
	expect(pageErrors.splice(0).filter((error) => !error.includes("404"))).toEqual([]);
});

test("the counter that Cloudflare adds to a page does not make the next one load whole", async ({ page }) => {
	await page.route(`**${FROM}`, async (route) => {
		const answer = await route.fetch();
		await route.fulfill({ response: answer, body: (await answer.text()).replace("</body>", '<script type="module" src="https://example.test/beacon.js" data-cf-beacon="{}" crossorigin="anonymous"></script></body>') });
	});
	await page.route("https://example.test/**", (route) => route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: "window.visits = 1" }));
	await page.goto(FROM);
	await page.waitForFunction(() => (window as unknown as { visits?: number }).visits === 1);
	await followsLinks(page);
	await mark(page);
	await page.locator(`.pc-sidebar a[href="${TO}"]`).click();
	await page.waitForURL(`**${TO}`);
	expect(await isMarked(page)).toBe(true);
});

/** Notes what is on the screen in the first frame of each transition. */
const noteSteps = (page: Page) =>
	page.evaluate(() => {
		const start = document.startViewTransition.bind(document);
		const steps: unknown[] = [];
		Object.assign(window, { steps });
		document.startViewTransition = (options) => {
			const transition = start(options);
			void transition.ready.then(() => {
				const nameOf = (part: string) => (document.getAnimations() as CSSAnimation[]).find((a) => (a.effect as KeyframeEffect).pseudoElement === part)?.animationName;
				const opacity = ["old", "new"].map((side) => getComputedStyle(document.documentElement, `::view-transition-${side}(root)`).opacity);
				steps.push({ old: nameOf("::view-transition-old(root)"), next: nameOf("::view-transition-new(root)"), covers: opacity[0], sidebar: document.getElementById("pc-sidebar")?.scrollTop });
			});
			return transition;
		};
	});
const lastStep = (page: Page) => page.evaluate(() => (window as unknown as { steps: unknown[] }).steps.at(-1));

test("without a new document, the old page is whole in the first frame and the sidebar has its place", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 420 });
	await page.goto(FROM);
	await followsLinks(page);
	await noteSteps(page);
	const sidebar = page.locator("#pc-sidebar");
	await sidebar.evaluate((nav) => (nav.scrollTop += 60));
	const link = page.locator(`.pc-sidebar a[href="${TO}"]`);
	await link.hover();
	const place = await sidebar.evaluate((nav) => nav.scrollTop);
	await link.click();
	await page.waitForURL(`**${TO}`);
	await expect.poll(() => lastStep(page)).toEqual({ next: "pc-page-in", covers: "1", sidebar: place });
});

test("without a new document, the landing page also lifts off and comes back", async ({ page }) => {
	await page.goto(DOCS_URL);
	await followsLinks(page);
	await noteSteps(page);
	await page.locator('.pc-main a[href="/guide/start/"]').first().click();
	await expect.poll(() => lastStep(page)).toMatchObject({ old: "pc-sheet", covers: "1" });
	await page.locator(".pc-header-start > .pc-brand").click();
	await expect.poll(() => lastStep(page)).toMatchObject({ next: "pc-sheet", covers: "1" });
});

for (const width of [1440, 2752, 3440]) {
	test(`the logo of our landing page takes the links along before the page moves, ${width} wide`, async ({ page }) => {
		await page.setViewportSize({ width, height: Math.round(width * 0.42) });
		await page.goto(DOCS_URL);
		await followsLinks(page);
		await page.evaluate(() => {
			const start = document.startViewTransition.bind(document);
			document.startViewTransition = (options) => {
				const transition = start(options);
				void transition.ready.then(() => {
					const parts = (document.getAnimations() as CSSAnimation[]).filter(({ effect }) => (effect as KeyframeEffect).pseudoElement?.startsWith("::view-transition"));
					const place = (part: string) => new DOMMatrix(getComputedStyle(document.documentElement, `::view-transition-${part}`).transform);
					const logo = document.querySelector(".pc-header .pc-brand")?.getBoundingClientRect().width ?? 0;
					const steps = Array.from({ length: 71 }, (_, index) => {
						for (const part of parts) {
							part.pause();
							part.currentTime = index * 10;
						}
						return { logo: place("group(pc-brand)").e, links: place("group(pc-categories)").e, page: place("old(root)").f };
					});
					Object.assign(window, { glide: { steps, logo } });
					for (const part of parts) {
						part.finish();
					}
				});
				return transition;
			};
		});
		await page.locator('.pc-main a[href="/guide/start/"]').first().click();
		const { steps, logo } = await page.waitForFunction(() => (window as unknown as { glide?: { logo: number; steps: { logo: number; links: number; page: number }[] } }).glide).then((glide) => glide.jsonValue() as Promise<{ logo: number; steps: { logo: number; links: number; page: number }[] }>);
		const way = (part: "logo" | "links", index: number) => (steps[index][part] - steps[0][part]) / (steps[70][part] - steps[0][part]);
		expect(way("logo", 12)).toBeGreaterThan(way("links", 12));
		expect(way("logo", 28)).toBeGreaterThan(0.9);
		expect(steps[28].page).toBe(0);
		expect(steps[70].page).toBeLessThan(0);
		expect(Math.min(...steps.map((step) => step.links - step.logo - logo))).toBeGreaterThan(8);
	});
}
