import { behavior } from "pancakemd/client";

/** A long list in a group that opens starts with this many entries, the same as on its first page. */
const FIRST = 100;
const LONG = 300;
/** How many entries come in at a time. */
const BATCH = 200;

/**
 * A page of a large section has a part of the sidebar. A closed group has only its first link until it opens, and a long
 * list only the entries around the page until the reader gets to the end of them. The others come from the whole list.
 */
export default behavior<HTMLTemplateElement>("[data-pc-rest]", (rest, { signal }) => {
	const nav = rest.parentElement;
	const address = rest.dataset.pcRest ?? "";
	let whole: Promise<Document> | undefined;
	const load = async () => {
		const response = await fetch(address);
		if (!response.ok) {
			throw new Error(`${address} gives ${response.status}`);
		}
		return new DOMParser().parseFromString(await response.text(), "text/html");
	};
	const wholeList = async (group: HTMLElement | null | undefined): Promise<ParentNode | null> => {
		whole ??= load();
		whole.catch(() => (whole = undefined));
		const list = await whole;
		return group ? list.querySelector(`[data-pc-group="${group.dataset.pcGroup}"]`) : list;
	};

	const fill = async (group: EventTarget | null) => {
		if (!(group instanceof HTMLDetailsElement) || !group.open || group.dataset.pcPart !== "") {
			return;
		}
		const list = ((await wholeList(group)) as Element | null)?.lastElementChild;
		if (list && group.dataset.pcPart === "") {
			group.dataset.pcPart = "filled";
			group.lastElementChild?.replaceWith(shortened(list, rest));
			watch(group);
		}
	};

	const grow = async (control: HTMLAnchorElement) => {
		const entry = control.parentElement;
		const isBefore = control.dataset.pcMore === "before";
		const group = control.closest<HTMLElement>("details");
		const list = await wholeList(group);
		const link = list?.querySelector(`a[href="${CSS.escape(control.getAttribute("href") ?? "")}"]`);
		let next = link?.closest("li");
		while (next && next.parentElement?.closest("details")?.dataset.pcGroup !== group?.dataset.pcGroup) {
			next = next.parentElement?.closest("li");
		}
		if (!entry?.isConnected || !next) {
			return;
		}
		const found: Element[] = [];
		for (let item: Element | null = next; item && found.length <= BATCH; item = isBefore ? item.previousElementSibling : item.nextElementSibling) {
			found.push(item);
		}
		const added = found.slice(0, BATCH).map(emptied);
		const nearest = added[0]?.querySelector("a");
		const hadFocus = document.activeElement === control;
		const beside = isBefore ? entry.nextElementSibling : null;
		const scroller = scrollerOf(beside);
		// Not every browser keeps the place itself, so none of them does.
		scroller?.style.setProperty("overflow-anchor", "none");
		const top = beside?.getBoundingClientRect().top ?? 0;
		if (isBefore) {
			entry.after(...added.reverse());
		} else {
			entry.before(...added);
		}
		const further = found[BATCH]?.querySelector("a")?.getAttribute("href");
		if (further) {
			control.setAttribute("href", further);
		} else {
			entry.remove();
		}
		if (scroller && beside) {
			scroller.scrollTop += beside.getBoundingClientRect().top - top;
		}
		if (hadFocus) {
			nearest?.focus();
		}
	};

	const growing = new WeakSet<Element>();
	const more = (control: HTMLAnchorElement) => {
		if (growing.has(control)) {
			return;
		}
		growing.add(control);
		grow(control)
			.catch(() => {})
			.finally(() => growing.delete(control));
	};
	const seen = new IntersectionObserver((entries) => {
		for (const { isIntersecting, target } of entries) {
			if (isIntersecting) {
				more(target as HTMLAnchorElement);
			}
		}
	});
	signal.addEventListener("abort", () => seen.disconnect());
	const watch = (inside: Element) => {
		for (const control of inside.querySelectorAll("a[data-pc-more]")) {
			seen.observe(control);
		}
	};

	nav?.addEventListener("toggle", (event) => void fill(event.target).catch(() => {}), { signal, capture: true });
	for (const group of nav?.querySelectorAll("details[open]") ?? []) {
		void fill(group).catch(() => {});
	}
	if (nav) {
		watch(nav);
	}
});

/** A copy in which closed groups have only their first link, as they have in the page. */
function emptied(entry: Element): Element {
	const copy = document.importNode(entry, true);
	for (const group of copy.querySelectorAll<HTMLElement>("details:not([open])")) {
		const first = group.lastElementChild?.querySelector("a");
		if (first) {
			const item = document.createElement("li");
			item.append(first);
			group.lastElementChild?.replaceChildren(item);
			group.dataset.pcPart = "";
		}
	}
	return copy;
}

function shortened(list: Element, { content }: HTMLTemplateElement): Element {
	const copy = emptied(list);
	const after = content.querySelector("[data-pc-more=after]")?.parentElement;
	const next = copy.children[FIRST]?.querySelector("a")?.getAttribute("href");
	if (after && next && copy.children.length >= LONG) {
		const control = document.importNode(after, true);
		control.firstElementChild?.setAttribute("href", next);
		copy.replaceChildren(...[...copy.children].slice(0, FIRST), control);
	}
	return copy;
}

function scrollerOf(element: Element | null): HTMLElement | undefined {
	for (let parent = element?.parentElement; parent; parent = parent.parentElement) {
		if (parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(getComputedStyle(parent).overflowY)) {
			return parent;
		}
	}
	return undefined;
}
