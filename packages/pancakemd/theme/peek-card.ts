import { close, isOpen, later, leave as leaveCard, show } from "./hover-card";

const OPEN_MS = 450;
const MOST_CHARS = 240;

const pages = new Map<string, Promise<Document | undefined>>();
let hovered: HTMLAnchorElement | undefined;

document.addEventListener("pancakemd:update", () => pages.clear());

export function enter(link: HTMLAnchorElement, y?: number): void {
	hovered = link;
	later(() => void open(link, y), isOpen() ? 0 : OPEN_MS);
}

export function leave(): void {
	hovered = undefined;
	leaveCard();
}

async function open(link: HTMLAnchorElement, y?: number): Promise<void> {
	const card = await cardFor(link);
	if (hovered !== link || !link.isConnected) {
		return;
	}
	if (card) {
		show(link, card, y);
	} else {
		close();
	}
}

async function cardFor(link: HTMLAnchorElement): Promise<HTMLElement | undefined> {
	const isHere = link.pathname === location.pathname;
	const page = isHere ? document : await load(link.pathname);
	const id = decodeURIComponent(link.hash.slice(1));
	const target = id ? page?.getElementById(id) : page?.querySelector("h1");
	if (!page || !target || (isHere && isInView(target))) {
		return undefined;
	}
	const text = id ? startOf(target, page) : (page.querySelector<HTMLMetaElement>("meta[name=description]")?.content ?? startOf(target, page));
	const title = page.querySelector("h1")?.textContent ?? "";
	const isHeading = /^H\d$/.test(target.tagName);
	const card = document.createElement("span");
	card.className = "pc-hover-card pc-peek";
	card.popover = "manual";
	const parts: [string, string][] = [
		["page", id && !isHere ? title : ""],
		["title", isHeading ? textOf(target) : ""],
		["text", text],
	];
	for (const [name, content] of parts.filter(([, content]) => content)) {
		const part = document.createElement("span");
		part.className = `pc-peek-${name}`;
		part.textContent = content;
		card.append(part);
	}
	card.addEventListener("toggle", () => card.matches(":popover-open") || card.remove());
	return text ? card : undefined;
}

function load(path: string): Promise<Document | undefined> {
	const known = pages.get(path);
	if (known) {
		return known;
	}
	const page = fetch(path)
		.then(async (response) => (response.ok ? new DOMParser().parseFromString(await response.text(), "text/html") : undefined))
		.catch(() => undefined);
	pages.set(path, page);
	void page.then((found) => found || pages.delete(path));
	return page;
}

/** The first paragraph below a heading, or the text of any other element. */
function startOf(target: Element, page: Document): string {
	if (!/^H\d$/.test(target.tagName)) {
		return textOf(target);
	}
	const blocks = [...page.querySelectorAll("h1, .pc-content :is(h2, h3, h4, h5, h6, p)")];
	const next = blocks[blocks.indexOf(target) + 1];
	return next?.tagName === "P" ? textOf(next) : "";
}

function textOf(element: Element): string {
	const copy = element.cloneNode(true) as Element;
	for (const hidden of copy.querySelectorAll("[popover], script, style, svg, button")) {
		hidden.remove();
	}
	const text = (copy.textContent ?? "").replace(/\s+/g, " ").trim();
	return text.length > MOST_CHARS ? `${text.slice(0, text.lastIndexOf(" ", MOST_CHARS))}…` : text;
}

function isInView(element: Element): boolean {
	const { top, bottom } = element.getBoundingClientRect();
	return bottom > 0 && top < innerHeight;
}
