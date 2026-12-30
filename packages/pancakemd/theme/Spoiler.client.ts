import { behavior } from "pancakemd/client";
import { motion, remember } from "./client-tools";

const PREVIEW_BLOCKS = 5;

const opened = remember<boolean>();

/** Uses details.pc-spoiler around .pc-spoiler-gate (the summary) and .pc-spoiler-body. */
export default behavior<HTMLDetailsElement>(".pc-spoiler", (root, { signal }) => {
	const gate = root.querySelector<HTMLElement>(".pc-spoiler-gate");
	const body = root.querySelector<HTMLElement>(".pc-spoiler-body");
	if (!gate || !body) {
		return;
	}
	let resize: Animation | undefined;

	const update = () => {
		opened.set(root, root.open);
		if (!root.open) {
			preview(gate, body);
		}
	};
	const toggle = () => {
		const from = root.offsetHeight;
		resize?.cancel();
		root.open = !root.open;
		update();
		const to = root.offsetHeight;
		if (!root.open && root.getBoundingClientRect().top < 0) {
			root.scrollIntoView({ block: "center" });
		}
		resize = root.animate([{ height: `${from}px` }, { height: `${to}px` }], motion(root, "slow"));
		if (root.open) {
			body.animate([{ filter: "blur(7px)", opacity: 0.6 }, { filter: "blur(0)", opacity: 1 }], motion(root, "slow"));
		}
	};
	const reveal = () => {
		const id = decodeURIComponent(location.hash.slice(1));
		const target = id && document.getElementById(id);
		if (target && body.contains(target)) {
			root.open = true;
			update();
			target.scrollIntoView();
		}
	};

	root.open = opened.get(root) ?? root.open;
	update();
	reveal();
	root.addEventListener("toggle", update, { signal });
	document.addEventListener("pancakemd:update", update, { signal });
	addEventListener("hashchange", reveal, { signal });
	gate.addEventListener(
		"click",
		(event) => {
			event.preventDefault();
			toggle();
		},
		{ signal },
	);
	document.addEventListener(
		"click",
		(event) => {
			const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a[href*='#']");
			if (link && link.href === location.href) {
				reveal();
			}
		},
		{ signal },
	);
});

/**
 * A blurred copy of the start, behind the card. The section itself stays closed, so that a search in the page finds it and opens it.
 * The words of the copy are written backwards, because WebKit would find them instead.
 */
function preview(gate: HTMLElement, body: HTMLElement): void {
	const copy = document.createElement("div");
	copy.className = "pc-spoiler-preview";
	copy.inert = true;
	copy.setAttribute("aria-hidden", "true");
	copy.append(...[...body.children].slice(0, PREVIEW_BLOCKS).map((block) => block.cloneNode(true)));
	for (const media of copy.querySelectorAll("video, audio, iframe, script")) {
		media.remove();
	}
	for (const element of copy.querySelectorAll("[id], [name]")) {
		element.removeAttribute("id");
		element.removeAttribute("name");
	}
	const texts = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
	while (texts.nextNode()) {
		const text = texts.currentNode as Text;
		text.data = text.data.replace(/\S+/g, (word) => [...word].reverse().join(""));
	}
	gate.querySelector(".pc-spoiler-preview")?.remove();
	gate.append(copy);
}
