import { behavior } from "pancakemd/client";

/** Above this, comparing the two versions takes longer than a frame. */
const MOST_PAIRS = 250_000;

interface Place {
	text: string;
	left: number;
	top: number;
}

/** Slides the words that two versions of the code share, and fades the new ones in. Tabs.client.ts does the switching. */
export default behavior("[data-pc-morph]", (group, { signal, reducedMotion }) => {
	const frame = group.querySelector<HTMLElement>(":scope > .pc-panels");
	const list = group.querySelector<HTMLElement>(":scope > .pc-tablist");
	if (!frame || !list) {
		return;
	}
	let before: Place[] = [];
	let latest = 0;

	const measure = () => {
		before = reducedMotion() ? [] : places(words(frame), frame);
	};
	const move = () => {
		const old = before;
		before = [];
		if (old.length === 0) {
			return;
		}
		const now = words(frame);
		const next = places(now, frame);
		const partner = withoutStrays(pairs(old, next), old, next);
		const style = getComputedStyle(group);
		const timing = { duration: 380, easing: style.getPropertyValue("--pc-ease").trim() || "ease" };
		group.setAttribute("data-moving", "");
		const animations = now.flatMap((word, i) => {
			const [from, to] = [old[partner[i] ?? -1], next[i]];
			if (!from || !to) {
				return word.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], timing);
			}
			const [x, y] = [from.left - to.left, from.top - to.top];
			return x === 0 && y === 0 ? [] : word.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], timing);
		});
		const run = ++latest;
		Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
			if (run === latest) {
				group.removeAttribute("data-moving");
			}
		});
	};

	list.addEventListener("click", measure, { capture: true, signal });
	list.addEventListener("keydown", measure, { capture: true, signal });
	const observer = new MutationObserver(move);
	observer.observe(frame, { attributes: true, attributeFilter: ["hidden"], subtree: true });
	signal.addEventListener("abort", () => observer.disconnect());
});

/** The words of the open panel, each in an element of its own. Text without a colour has none yet. */
function words(frame: HTMLElement): HTMLElement[] {
	const found: HTMLElement[] = [];
	for (const line of frame.querySelectorAll(":scope > .pc-tab:not([hidden]) .pc-line")) {
		const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
		const texts: Text[] = [];
		while (walker.nextNode()) {
			texts.push(walker.currentNode as Text);
		}
		for (const text of texts) {
			const parent = text.parentElement as HTMLElement;
			if (parent.localName === "span" && parent !== line && parent.childNodes.length === 1) {
				found.push(parent);
				continue;
			}
			const parts = text.data.split(/(\s+)/).filter(Boolean).map((part) => {
				if (!part.trim()) {
					return part;
				}
				const word = document.createElement("span");
				word.textContent = part;
				found.push(word);
				return word;
			});
			text.replaceWith(...parts);
		}
	}
	return found;
}

function places(words: HTMLElement[], frame: HTMLElement): Place[] {
	const origin = frame.getBoundingClientRect();
	return words.map((word) => {
		const { left, top } = word.getBoundingClientRect();
		return { text: word.textContent.trim(), left: left - origin.left, top: top - origin.top };
	});
}

/** A lone dot or bracket that crosses the block is noise, so a sign moves with its neighbour or stays in its column. */
function withoutStrays(partner: (number | undefined)[], old: Place[], next: Place[]): (number | undefined)[] {
	return partner.map((from, i) => {
		if (from === undefined || old[from]?.left === next[i]?.left) {
			return from;
		}
		const isAlone = partner[i - 1] !== from - 1 && partner[i + 1] !== from + 1;
		return isAlone && !/[\p{L}\p{N}]/u.test(next[i]?.text ?? "") ? undefined : from;
	});
}

/** For every new word, the index of the same word in the old version: the longest run of words in the same order. */
function pairs(old: Place[], next: Place[]): (number | undefined)[] {
	const partner = new Array<number | undefined>(next.length);
	const same = (i: number, j: number) => old[i]?.text === next[j]?.text;
	let start = 0;
	while (start < old.length && start < next.length && same(start, start)) {
		partner[start] = start++;
	}
	let [oldEnd, nextEnd] = [old.length, next.length];
	while (oldEnd > start && nextEnd > start && same(oldEnd - 1, nextEnd - 1)) {
		partner[--nextEnd] = --oldEnd;
	}
	const [rows, columns] = [oldEnd - start, nextEnd - start];
	if (rows * columns > MOST_PAIRS) {
		return partner;
	}
	const width = columns + 1;
	const longest = new Uint16Array((rows + 1) * width);
	const at = (i: number, j: number) => longest[i * width + j] ?? 0;
	for (let i = rows - 1; i >= 0; i--) {
		for (let j = columns - 1; j >= 0; j--) {
			longest[i * width + j] = same(start + i, start + j) ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
		}
	}
	for (let i = 0, j = 0; i < rows && j < columns; ) {
		if (same(start + i, start + j)) {
			partner[start + j++] = start + i++;
		} else if (at(i + 1, j) >= at(i, j + 1)) {
			i++;
		} else {
			j++;
		}
	}
	return partner;
}
