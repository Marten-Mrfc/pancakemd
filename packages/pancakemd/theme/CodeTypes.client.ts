import { behavior, t } from "pancakemd/client";
import { close, isInCard, isOpen, later, leave, show } from "./hover-card";

const OPEN_MS = 220;
/** With a card open, the next name answers sooner, but not while the pointer only crosses it. */
const NEXT_MS = 90;

let count = 0;

/** Uses .pc-type[data-type] in the block before it: the place of the card among the children of this list. */
export default behavior(".pc-types", (list, { signal }) => {
	const block = list.parentElement;
	const pre = list.previousElementSibling;
	if (!block || !(pre instanceof HTMLElement)) {
		return;
	}
	const id = `pc-types-${++count}`;
	const cards = new Map<HTMLElement, HTMLElement>();
	const hint = document.createElement("span");
	hint.className = "pc-type-keys";
	hint.textContent = t("code.types.keys");
	hint.ariaHidden = "true";
	let active: HTMLElement | undefined;
	let isTouch = false;

	const nameAt = (event: Event) => (event.target instanceof Element ? event.target.closest<HTMLElement>(".pc-type") : null);
	const names = () => [...pre.querySelectorAll<HTMLElement>(".pc-type")].filter((name) => !name.closest("a") && name.checkVisibility());

	const cardOf = (name: HTMLElement) => {
		const text = list.children[Number(name.dataset.type)];
		if (!(text instanceof HTMLElement)) {
			return undefined;
		}
		const card = cards.get(text) ?? document.createElement("div");
		if (!cards.has(text)) {
			card.className = "pc-hover-card pc-type-card";
			card.popover = "manual";
			card.id = `${id}-${name.dataset.type}`;
			card.innerHTML = text.innerHTML;
			cards.set(text, card);
		}
		return card;
	};
	const explain = (name: HTMLElement, y?: number) => {
		const card = cardOf(name);
		if (card) {
			card.isConnected || block.append(card);
			show(name, card, y);
		}
	};

	/** Screen readers keep the arrow keys for themselves outside a toolbar. */
	const code = pre.querySelector("code");
	if (code && names().length > 0) {
		code.role = "toolbar";
		code.ariaLabel = t("code.types.keys");
	}

	/** The block is one stop for the Tab key, and only that name is a button, so the rest still reads as code. */
	const activate = (name: HTMLElement | undefined) => {
		if (!name || name === active) {
			return;
		}
		for (const attribute of ["role", "tabindex", "aria-describedby"]) {
			active?.removeAttribute(attribute);
		}
		active = name;
		name.role = "button";
		name.tabIndex = 0;
		const card = cardOf(name);
		if (card) {
			card.isConnected || block.append(card);
			name.setAttribute("aria-describedby", card.id);
		}
	};
	activate(names()[0]);

	pre.addEventListener(
		"pointerover",
		(event) => {
			const name = nameAt(event);
			if (name && event.pointerType === "mouse") {
				later(() => explain(name, event.clientY), isOpen() ? NEXT_MS : OPEN_MS);
			}
		},
		{ signal },
	);
	pre.addEventListener("pointerout", (event) => event.pointerType === "mouse" && nameAt(event) && leave(), { signal });
	pre.addEventListener("pointerdown", (event) => (isTouch = event.pointerType === "touch"), { signal });
	pre.addEventListener(
		"click",
		(event) => {
			const name = nameAt(event);
			if (!name || !getSelection()?.isCollapsed) {
				return;
			}
			if (name.closest("a")) {
				if (isTouch && !isOpen(name)) {
					event.preventDefault();
					explain(name, event.clientY);
				}
				return;
			}
			if (isOpen(name) && isTouch) {
				close();
				return;
			}
			activate(name);
			name.focus({ preventScroll: true });
			explain(name, event.clientY);
		},
		{ signal },
	);
	pre.addEventListener(
		"focusin",
		(event) => {
			const target = event.target as HTMLElement;
			if (!target.matches(".pc-type:focus-visible") || isTouch) {
				return;
			}
			const card = cardOf(target);
			if (card && !hint.isConnected) {
				card.append(hint);
			}
			explain(target);
		},
		{ signal },
	);
	pre.addEventListener("focusout", (event) => nameAt(event) && (isInCard(event.relatedTarget) || later(close, 0)), { signal });
	pre.addEventListener("keydown", (event) => {
		isTouch = false;
		const name = nameAt(event);
		if (!name || name !== active || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
			return;
		}
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			isOpen(name) ? close() : explain(name);
			return;
		}
		const all = names();
		const at = all.indexOf(name);
		const next = { ArrowRight: all[at + 1], ArrowLeft: all[at - 1], Home: all[0], End: all.at(-1) }[event.key];
		if (next) {
			event.preventDefault();
			activate(next);
			next.focus();
		}
	}, { signal });

	return () => {
		if (names().some((name) => isOpen(name))) {
			close();
		}
		hint.remove();
		for (const card of cards.values()) {
			card.remove();
		}
	};
});
