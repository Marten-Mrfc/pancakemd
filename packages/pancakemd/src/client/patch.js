/** Elements that scripts keep in step with each other, so they are only replaced together with their component. */
const CONTROLS = "button, input, select, textarea, label, summary, [role], [aria-controls]";

/**
 * Makes the live element match `next` and leaves everything that did not change alone, so open tabs, played videos and
 * the scroll position stay. `before` is what the server sent for `live`: differences between those two were made by
 * scripts and are kept. With `whole`, a component that changed is replaced as a whole, because its script looked at the
 * elements in it when it started. Returns the new elements.
 */
export function patch(live, before, next, whole) {
	const steps = [];
	if (plan(live, before, next, { isRoot: true, whole, steps })) {
		return steps.flatMap((step) => step());
	}
	live.replaceChildren(document.importNode(next, true));
	return [];
}

/**
 * Does the same for some of the blocks in a text: `at` blocks before them and `rest` blocks after them stay as they are.
 * Returns nothing when the live text has another number of blocks than the server knows.
 */
export function patchBlocks(live, { at, rest, before, after }, whole) {
	const { children } = live;
	if (children.length !== at + before.childElementCount + rest) {
		return undefined;
	}
	const nodes = [...live.childNodes];
	const placeOf = (index) => (index < children.length ? nodes.indexOf(children[index]) : nodes.length);
	const [from, to] = [placeOf(at), placeOf(children.length - rest)];
	const steps = [];
	if (plan(live, before, after, { isRoot: true, whole, steps, from, to })) {
		return steps.flatMap((step) => step());
	}
	for (const node of nodes.slice(from, to)) {
		node.remove();
	}
	live.insertBefore(document.importNode(after, true), nodes[to] ?? null);
	return [];
}

const SCRIPTS = 'script:not([type]), script[type="module"], script[type="text/javascript"]';
/** Scripts that this page has run. */
const ran = new Set(Array.from(document.querySelectorAll(SCRIPTS), (script) => script.outerHTML));

/** Runs the scripts that an edit brought, such as the one that comes with the first tabs of a page. A browser does not. */
export function runNewScripts(live) {
	for (const script of live.querySelectorAll(SCRIPTS)) {
		if (ran.has(script.outerHTML)) {
			continue;
		}
		ran.add(script.outerHTML);
		const copy = document.createElement("script");
		for (const { name, value } of script.attributes) {
			copy.setAttribute(name, value);
		}
		copy.textContent = script.textContent;
		script.replaceWith(copy);
	}
}

/**
 * Does what `patch` does for a whole page. Returns whether it worked. It does not when there is a new script, because scripts only run
 * in a page that opens.
 */
export function patchBody(live, before, next) {
	const scripts = (page) => Array.from(page.querySelectorAll("script"), (script) => script.outerHTML);
	const known = new Set(scripts(before));
	const steps = [];
	if (scripts(next).some((script) => !known.has(script)) || !plan(live, before, next, { isRoot: true, isPage: true, whole: true, steps })) {
		return false;
	}
	steps.forEach((step) => step());
	return true;
}

/** Collects the changes in the child nodes `from` up to `to`, or returns false when scripts changed the live element so much that it no longer lines up. */
function plan(live, before, next, { isRoot, isPage, whole, steps, from = 0, to }) {
	const [allNodes, oldNodes, newNodes] = [live, before, next].map((element) => [...element.childNodes]);
	// Scripts put their windows and messages at the end of the page.
	const liveNodes = allNodes.slice(from, isPage ? oldNodes.length : to);
	if (liveNodes.length !== oldNodes.length || liveNodes.some((node, i) => node.nodeName !== oldNodes[i].nodeName)) {
		return false;
	}
	let start = 0;
	while (start < oldNodes.length && start < newNodes.length && oldNodes[start].isEqualNode(newNodes[start])) {
		start++;
	}
	let end = 0;
	const most = Math.min(oldNodes.length, newNodes.length) - start;
	while (end < most && oldNodes[oldNodes.length - 1 - end].isEqualNode(newNodes[newNodes.length - 1 - end])) {
		end++;
	}
	const kept = match(oldNodes.slice(start, oldNodes.length - end), newNodes.slice(start, newNodes.length - end));
	let position = liveNodes[start] ?? null;
	const last = allNodes[from + liveNodes.length - end] ?? null;
	const reused = new Set();
	const replaced = new Set();
	const middle = [];
	for (const [offset, node] of newNodes.slice(start, newNodes.length - end).entries()) {
		const index = kept[offset];
		const liveNode = index === undefined ? undefined : liveNodes[start + index];
		const oldNode = index === undefined ? undefined : oldNodes[start + index];
		if (liveNode && (oldNode.isEqualNode(node) || (canEnter(oldNode, node) && plan(liveNode, oldNode, node, { whole, steps })))) {
			reused.add(liveNode);
			middle.push(liveNode);
			continue;
		}
		if (whole && oldNode && isSameComponent(oldNode, node)) {
			replaced.add(liveNode);
		} else if (!isRoot && (whole || isControl(node))) {
			return false;
		}
		middle.push(document.importNode(node, true));
	}
	const gone = liveNodes.slice(start, liveNodes.length - end).filter((node) => !reused.has(node));
	if (!isRoot && gone.some((node) => !replaced.has(node) && (whole || isControl(node)))) {
		return false;
	}
	steps.push(() => {
		for (const node of gone) {
			if (position === node) {
				position = node.nextSibling;
			}
			node.remove();
		}
		for (const node of middle) {
			if (node === position) {
				position = node.nextSibling;
			} else {
				live.insertBefore(node, position ?? last);
			}
		}
		return middle.filter((node) => !reused.has(node) && node.nodeType === Node.ELEMENT_NODE);
	});
	return true;
}

/** For each new node, the old node that it continues: an equal one, otherwise the next one of the same kind. In order. */
function match(oldNodes, newNodes) {
	const result = [];
	let from = 0;
	newNodes.forEach((node, i) => {
		let index = oldNodes.findIndex((old, j) => j >= from && old.isEqualNode(node));
		if (index < 0) {
			const later = newNodes.slice(i + 1);
			const comesBack = (old) => old.nodeType === Node.ELEMENT_NODE && later.some((other) => other.isEqualNode(old));
			const stop = oldNodes.findIndex((old, j) => j >= from && comesBack(old));
			const free = oldNodes.slice(0, stop < 0 ? oldNodes.length : stop);
			index = free.findIndex((old, j) => j >= from && (canEnter(old, node) || isSameComponent(old, node)));
		}
		if (index >= 0) {
			result[i] = index;
			from = index + 1;
		}
	});
	return result;
}

function canEnter(old, node) {
	return (
		old.nodeType === Node.ELEMENT_NODE &&
		old.childElementCount > 0 &&
		old.nodeName === node.nodeName &&
		old.cloneNode(false).isEqualNode(node.cloneNode(false))
	);
}

function isSameComponent(old, node) {
	const [before, name] = [old, node].map((element) => element.nodeType === Node.ELEMENT_NODE && element.dataset.pcComponent);
	return Boolean(name) && before === name && old.nodeName === node.nodeName;
}

function isControl(node) {
	return node.nodeType === Node.ELEMENT_NODE && (node.matches(CONTROLS) || node.querySelector(CONTROLS) !== null);
}

/** Shows for a moment what an edit changed. */
export function highlight(elements) {
	if (elements.length === 0 || elements.length > 5) {
		return;
	}
	const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
	for (const element of elements) {
		const glow = "0 0 0 6px color-mix(in srgb, var(--pc-accent, #2a7) 22%, transparent)";
		element.animate([{ boxShadow: glow }, { boxShadow: glow, offset: 0.4 }, { boxShadow: "0 0 0 6px transparent" }], {
			duration: 1000,
			easing: reduced ? "steps(1, end)" : "ease-out",
		});
	}
}
