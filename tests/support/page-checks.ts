import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { SCHEMES, WIDTHS } from "./kitchen-sink";
import { check, expect, test } from "./test";

const SETTLE = "*, *::before, *::after { transition: none !important; animation: none !important; }";

/** The accessibility scan reads every word of a code block, which takes over 10 s for a page full of them on GitHub. */
const LONG_PAGE_MS = 60_000;

/** What the scan leaves out unless you ask for it. */
const MORE_RULES = ["target-size", "css-orientation-lock", "p-as-heading", "table-fake-caption", "td-has-header"];

/** The space between letters, words and lines that a reader may set without losing anything (WCAG 1.4.12). */
const SPACED = "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-block-end: 2em !important; }";
const PHONE = { width: 390, height: 640 };

/** The checks that every page of a site has to pass, whatever is on it. */
export function checkPages(routes: string[]): void {
	for (const route of routes) {
		test(`${route} with JavaScript`, async ({ page }) => {
			test.setTimeout(LONG_PAGE_MS);
			const failures: string[] = [];
			const collect = (name: string, run: () => Promise<string[]>) =>
				check(name, route, async () => expect(await run()).toEqual([])).catch((error: Error) => {
					failures.push(`${name}\n${error.message}`);
				});

			await page.addInitScript(recordLayoutShifts);
			await page.goto(route, { waitUntil: "networkidle" });
			await collect("layout-shift", () => page.evaluate(() => (window as unknown as { shifts: string[] }).shifts));
			await collect("structure", () => structure(page));
			await page.addStyleTag({ content: SETTLE });
			await collect("keyboard", () => walk(page));
			for (const width of WIDTHS) {
				await page.setViewportSize({ width, height: 800 });
				await collect(`fits-${width}`, () => overflowing(page));
			}
			// The scan counts a link that lies half under the header as too small, so it starts at the top.
			await page.evaluate(() => scrollTo(0, 0));
			for (const colorScheme of SCHEMES) {
				await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
				await collect(`a11y-${colorScheme}`, () => accessibility(page));
			}
			await page.setViewportSize(PHONE);
			await page.goto(route);
			await page.addStyleTag({ content: SETTLE });
			await collect("keyboard-phone", () => walk(page));
			await page.setViewportSize({ width: 320, height: 640 });
			await page.addStyleTag({ content: SPACED });
			await collect("fits-spaced", () => overflowing(page));
			expect(failures.join("\n\n")).toBe("");
		});

		test.describe("no script", () => {
			test.use({ javaScriptEnabled: false });
			test(`${route} without JavaScript`, async ({ page }) => {
				await page.goto(route);
				await check("no-js", route, async () => expect(await hiddenText(page)).toEqual([]));
			});
		});
	}
}

interface Shift extends PerformanceEntry {
	value: number;
	hadRecentInput: boolean;
	sources: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[];
}

function recordLayoutShifts(): void {
	const state = window as unknown as { shifts: string[] };
	state.shifts = [];
	const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries() as Shift[]) {
			// On a busy machine the browser paints a page that it has read only half of. The rest then moves the header.
			const isParsed = Boolean(navigation?.domInteractive) && entry.startTime >= (navigation?.domInteractive ?? 0);
			if (isParsed && !entry.hadRecentInput && entry.value >= 0.0005) {
				const moved = entry.sources.map(({ node, previousRect: from, currentRect: to }) => {
					const element = node instanceof Element ? node : node?.parentElement;
					const name = element ? `${element.localName}.${element.classList.value.replaceAll(" ", ".")}` : "a removed element";
					return `${name} from ${from.x},${from.y} ${from.width}x${from.height} to ${to.x},${to.y} ${to.width}x${to.height}`;
				});
				state.shifts.push(`layout shift of ${entry.value.toFixed(4)}: ${moved.join("; ")}`);
			}
		}
	}).observe({ type: "layout-shift", buffered: true });
}

/** Unknown components, a missing or second title, double ids and links to a heading that is not there. */
function structure(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
		const titles = document.querySelectorAll("h1").length;
		const exists = (id: string) => document.getElementById(id) ?? document.getElementById(id.split("=")[0] ?? "");
		return [
			...(titles === 1 ? [] : [`${titles} h1 titles`]),
			...[...document.querySelectorAll<HTMLElement>("[data-pc-unknown]")].map((e) => `unknown: ${e.dataset.pcUnknown}`),
			...ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => `id used twice: ${id}`),
			...[...document.querySelectorAll('a[href^="#"]')]
				.map((a) => decodeURIComponent(a.getAttribute("href") ?? "").slice(1))
				.filter((id) => id !== "" && !exists(id))
				.map((id) => `link to nothing: #${id}`),
		];
	});
}

async function accessibility(page: Page): Promise<string[]> {
	const rules = Object.fromEntries(MORE_RULES.map((rule) => [rule, { enabled: true }]));
	const { violations } = await new AxeBuilder({ page }).options({ rules }).analyze();
	return violations.flatMap((v) => v.nodes.map((node) => `${v.id}: ${node.target.join(" ")} (${node.any[0]?.message ?? v.help})`));
}

/** Elements that stick out of the page on the right, unless a parent scrolls or clips them. */
function overflowing(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const width = document.documentElement.clientWidth;
		if (document.documentElement.scrollWidth <= width) {
			return [];
		}
		const contained = (element: Element) => {
			for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
				if (getComputedStyle(parent).overflowX !== "visible") {
					return true;
				}
			}
			return false;
		};
		const wide = [...document.body.querySelectorAll("*")].filter(
			(element) => element.getBoundingClientRect().right > width + 1 && !contained(element),
		);
		const names = wide.slice(-5).map((e) => `${e.localName}.${e.getAttribute("class") ?? ""} ${e.textContent?.trim().slice(0, 30)}`);
		return [`page is ${document.documentElement.scrollWidth} wide in ${width}`, ...names];
	});
}

/** Presses Tab through the page. Reports stops that cannot be seen, are off screen or lie under something else, and focus traps. */
async function walk(page: Page): Promise<string[]> {
	const LIMIT = 120;
	/** A card that opens or closes with the focus is there, or gone, well within this time. */
	const CARD_MS = 500;
	const problems: string[] = [];
	for (let i = 0; i < LIMIT; i++) {
		await page.keyboard.press("Tab");
		const stop = await page.evaluate(async (patience) => {
			const element = document.activeElement as HTMLElement | null;
			if (!element || element === document.body) {
				return undefined;
			}
			if (element.dataset.walked !== undefined) {
				return { again: true, name: "", ring: true, onScreen: true, isSeen: true, isCovered: false, same: element.dataset.walked === "last" };
			}
			document.querySelector("[data-walked=last]")?.setAttribute("data-walked", "");
			element.dataset.walked = "last";
			const look = (target: Element) => {
				const s = getComputedStyle(target);
				return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.backgroundColor, s.borderColor, s.color].join();
			};
			const isInView = () => {
				const box = element.getBoundingClientRect();
				return box.width > 0 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
			};
			const late = performance.now() + patience;
			// A frame of its own origin is another process, which asks this one to scroll.
			while (element.localName === "iframe" && !isInView() && performance.now() < late) {
				await new Promise(requestAnimationFrame);
			}
			const onScreen = isInView();
			const near = [element, element.parentElement as Element];
			const focused = near.map(look).join("|");
			const native = element.localName === "video" || element.localName === "iframe";
			// A slider or radio button can lie invisibly over what is drawn for it.
			const isDrawn = element.localName !== "input";
			const seen = () => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
			const covered = () => {
				const { left, top, width, height } = element.getBoundingClientRect();
				const places = [0.1, 0.5, 0.9].flatMap((x) => [0.2, 0.5, 0.8].map((y) => [left + width * x, top + height * y] as const));
				const found = places.map(([x, y]) => document.elementFromPoint(x, y)).filter((hit) => hit !== null);
				return found.length > 0 && found.every((hit) => !element.contains(hit) && !hit.contains(element));
			};
			const end = performance.now() + patience;
			while (isDrawn && (!seen() || covered()) && performance.now() < end) {
				await new Promise(requestAnimationFrame);
			}
			const isSeen = !isDrawn || seen();
			const isCovered = isDrawn && covered();
			element.blur();
			const ring = native || near.map(look).join("|") !== focused;
			element.focus({ preventScroll: true });
			// Tab can scroll the page, and the event for that comes a frame later. A card closes when the page moves, so no reader is this fast.
			await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
			return {
				again: false,
				same: false,
				name: `${element.localName}.${element.className} "${(element.textContent ?? "").trim().slice(0, 30)}"`,
				ring,
				isSeen,
				isCovered,
				onScreen,
			};
		}, CARD_MS);
		if (!stop || (stop.again && !stop.same)) {
			return problems;
		}
		if (stop.same) {
			continue;
		}
		if (!stop.ring) {
			problems.push(`no visible focus: ${stop.name}`);
		}
		if (!stop.isSeen) {
			problems.push(`focus on something invisible: ${stop.name}`);
		}
		if (stop.isCovered) {
			problems.push(`focus is covered: ${stop.name}`);
		}
		if (!stop.onScreen) {
			problems.push(`focus is off screen: ${stop.name}`);
		}
	}
	return problems;
}

/**
 * Text of the page body that is shown nowhere to a reader without JavaScript. Closed details are fine, they open without it.
 * The Mac version of a key combination is fine too, the other version is shown in its place. So are names below a chart that
 * have no room at this width: the table below the chart has all of them.
 */
function hiddenText(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const root = document.querySelector("main") ?? document.body;
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		const hidden: string[] = [];
		const shown = root.innerText.replace(/\s+/g, " ");
		while (walker.nextNode()) {
			const text = walker.currentNode.textContent?.trim();
			const parent = walker.currentNode.parentElement;
			if (!text || !parent || parent.closest("details:not([open]), summary, [popover], .pc-types, button, dialog, script, style, template, video, annotation, svg > title, svg > desc, .pc-keys-mac, .pc-choose, .pc-breadcrumbs-short, .pc-chart-names > [data-room]")) {
				continue;
			}
			if (shown.includes(text.replace(/\s+/g, " "))) {
				continue;
			}
			if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
				hidden.push(text.slice(0, 60));
			}
		}
		return hidden;
	});
}
