import { paint, wordRanges } from "./search-ranges";

const NAME = "pc-search-preview";
const WAIT = 90;
const HEADING = /^H([1-6])$/;
const pages = new Map<string, Promise<Document | undefined>>();

let timer: ReturnType<typeof setTimeout> | undefined;
let latest = "";

/** Shows the section a result points to, taken from the page itself. Fetching it also makes opening it instant. */
export function preview(place: HTMLElement, href: string | undefined, matched: Set<string>): void {
	clearTimeout(timer);
	latest = href ?? "";
	if (!href || savesData() || !matchMedia("(min-width: 60rem)").matches) {
		place.replaceChildren();
		return;
	}
	timer = setTimeout(async () => {
		const url = new URL(href, location.href);
		const page = await fetchPage(url.pathname);
		if (latest !== href) {
			return;
		}
		const parts = page ? section(page, decodeURIComponent(url.hash.slice(1))) : [];
		const body = document.createElement("div");
		body.className = "pc-content pc-search-page";
		// It repeats the page of the selected result, so the keyboard has nothing to do here.
		body.inert = true;
		body.append(...parts);
		for (const element of body.querySelectorAll("[id], [name], [autofocus], script, video, audio, iframe")) {
			if (element.matches("script, video, audio, iframe")) {
				element.remove();
				continue;
			}
			for (const name of ["id", "name", "autofocus"]) {
				element.removeAttribute(name);
			}
		}
		for (const folded of body.querySelectorAll("details")) {
			folded.open = true;
		}
		if (page) {
			await addStyles(page);
		}
		if (latest !== href) {
			return;
		}
		place.replaceChildren(body);
		place.scrollTop = 0;
		paint(NAME, wordRanges(body, matched, 100));
	}, WAIT);
}

/** A preview downloads a whole page, which a reader with Data Saver on did not ask for. */
function savesData(): boolean {
	return (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

function fetchPage(path: string): Promise<Document | undefined> {
	let pending = pages.get(path);
	if (!pending) {
		pending = fetch(path)
			.then(async (response) => (response.ok ? new DOMParser().parseFromString(await response.text(), "text/html") : undefined))
			.catch(() => undefined);
		pages.set(path, pending);
		void pending.then((page) => page || pages.delete(path));
	}
	return pending;
}

/** A page has only the styles of its own components, so the section may need more than this page has. */
async function addStyles(page: Document): Promise<void> {
	for (const style of page.querySelectorAll<HTMLStyleElement>("style[data-pc-css]")) {
		if (!document.querySelector(`style[data-pc-css="${CSS.escape(style.dataset.pcCss ?? "")}"]`)) {
			document.head.append(document.importNode(style, true));
		}
	}
	const missing = [...page.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")].filter(
		(link) => !document.querySelector(`link[rel=stylesheet][href="${CSS.escape(link.getAttribute("href") ?? "")}"]`),
	);
	await Promise.all(
		missing.map((link) => {
			const copy = document.importNode(link);
			const loaded = new Promise((resolve) => {
				copy.addEventListener("load", resolve);
				copy.addEventListener("error", resolve);
			});
			document.head.append(copy);
			return loaded;
		}),
	);
}

/** The heading with everything under it, a whole field or update, or the title and introduction when there is no anchor. */
function section(page: Document, anchor: string): Node[] {
	const target = anchor ? page.getElementById(anchor) : null;
	const block = target?.closest(".pc-field, .pc-update");
	if (block) {
		return [document.importNode(block, true)];
	}
	const content = page.querySelector(".pc-content");
	const title = page.querySelector("h1");
	const start = target ?? content?.firstElementChild;
	const parts: Node[] = target || !title ? [] : [title];
	const depth = target ? level(target) : 3;
	for (let node: Element | null | undefined = start; node; node = node.nextElementSibling) {
		if (node !== start && level(node) <= depth) {
			break;
		}
		parts.push(document.importNode(node, true));
	}
	return parts;
}

function level(element: Element): number {
	return Number(HEADING.exec(element.tagName)?.[1] ?? 9);
}

/** Forgets the pages, so that a live edit shows up in the next preview. */
export function forgetPages(): void {
	pages.clear();
}
