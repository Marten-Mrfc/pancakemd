import { element, mount, openFile } from "./panel.js";

/** What can be changed on its own. Of a list only the item, and of a table the whole row. */
const PARTS = "h1, h2, h3, h4, h5, h6, p, li, tr, pre, dt, dd, summary";
const TEXT = '[data-pc-region="main"]';
/** Added by us, and not in the file. */
const EXTRA = "ul, ol, button, svg, script, style, template, [aria-hidden='true']";
const ADDRESS = "/__pancakemd/text";

const STYLE = `
	.frame { position: fixed; z-index: 2147483001; pointer-events: none; border: 2px solid var(--focus); border-radius: 6px; }
	.bar, .box { background: var(--bg); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 12px 40px rgb(0 0 0 / 0.25); }
	.bar {
		position: fixed; inset: auto 12px 12px 12px; margin-inline: auto; width: fit-content; max-width: calc(100vw - 24px); z-index: 2147483001;
		display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 10px 14px;
	}
	.muted { color: var(--muted); }
	.box { position: absolute; z-index: 2147483002; display: grid; gap: 10px; padding: 10px; }
	textarea {
		width: 100%; min-height: 2.9em; max-height: 60vh; resize: vertical; field-sizing: content; padding: 8px 10px; color: inherit; background: var(--raised);
		border: 1px solid transparent; border-radius: 8px; font: 14px/1.6 ui-monospace, "SF Mono", Menlo, Consolas, monospace; tab-size: 2;
	}
	.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
	.row span { flex: 1; min-width: 12ch; overflow-wrap: anywhere; }
	.save { color: #fff; background: var(--solid); border-color: transparent; }
	.save:hover { background: var(--solid); filter: brightness(1.12); }
	.wrong { color: var(--error); }
`;

let stop;
let isReady = false;

export function stopWriting() {
	stop?.();
}

/** Point at a text of the page and click to change its Markdown, which goes in the file. Escape to leave. */
export function startWriting(getFile) {
	stopWriting();
	const { host, root } = mount("pancakemd-write", STYLE);
	const frame = element("div", { class: "frame", hidden: true });
	const close = element("button", { type: "button", textContent: "Stop" });
	const bar = element("div", { class: "bar" }, element("strong", { textContent: "Click a text to change it" }), element("span", { class: "muted", textContent: "It is saved in your file. Escape to stop" }), close);
	bar.setAttribute("role", "status");
	root.append(frame, bar);
	const controller = new AbortController();
	const { signal } = controller;
	let isOpen = false;

	const point = (event) => {
		const part = isOpen ? undefined : partOf(event.target);
		frame.hidden = !part;
		if (part) {
			const { x, y, width, height } = part.getBoundingClientRect();
			Object.assign(frame.style, { left: `${x - 6}px`, top: `${y - 4}px`, width: `${width + 12}px`, height: `${height + 8}px` });
		}
	};
	document.addEventListener("pointermove", point, { signal, passive: true });
	document.addEventListener("scroll", () => { frame.hidden = true; }, { signal, passive: true, capture: true });
	document.addEventListener(
		"click",
		async (event) => {
			const part = event.target === host || isOpen ? undefined : partOf(event.target);
			if (!part) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			frame.hidden = true;
			isOpen = true;
			await editor(part, getFile(), root, () => {
				isOpen = false;
			});
		},
		{ signal, capture: true },
	);
	document.addEventListener("keydown", (event) => event.key === "Escape" && !isOpen && stopWriting(), { signal });
	close.addEventListener("click", stopWriting);
	stop = () => {
		controller.abort();
		host.remove();
		stop = undefined;
	};
}

/** Alt and a click changes one text without the bar. */
export function writeWithAlt(getFile) {
	if (isReady) {
		return;
	}
	isReady = true;
	document.addEventListener(
		"click",
		async (event) => {
			const part = event.altKey && !stop ? partOf(event.target) : undefined;
			if (!part || !getFile()) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			const { host, root } = mount("pancakemd-write", STYLE);
			await editor(part, getFile(), root, () => host.remove());
		},
		{ capture: true },
	);
}

function partOf(target) {
	const part = target instanceof Element ? target.closest(PARTS) : undefined;
	return part?.closest(TEXT) && textOf(part) ? part : undefined;
}

function textOf(part) {
	const copy = part.cloneNode(true);
	copy.querySelectorAll(part.matches("pre") ? "button, style, script" : EXTRA).forEach((node) => node.remove());
	// Without this, the words of two cells or blocks would become one.
	copy.querySelectorAll("td, th, p, br, div").forEach((node) => node.append(" "));
	return copy.textContent.replace(/\s+/g, " ").trim();
}

/** Nothing when the server does not know the text, or did not answer. */
async function send(body) {
	try {
		const answer = await fetch(ADDRESS, { method: "POST", body: JSON.stringify(body) });
		return answer.status === 403 ? { isRefused: true } : answer.ok ? await answer.json() : undefined;
	} catch {
		return undefined;
	}
}

/** Puts a picture in a folder of the site, and gives its address for the page. */
async function keep(page, picture) {
	try {
		const answer = await fetch(`/__pancakemd/picture?${new URLSearchParams({ page, name: picture.name })}`, { method: "POST", body: picture });
		return answer.ok ? (await answer.json()).path : undefined;
	} catch {
		return undefined;
	}
}

async function editor(part, file, root, done) {
	const text = textOf(part);
	const tag = part.localName;
	const before = [...document.querySelectorAll(`${TEXT} ${tag}`)].filter((other) => other.compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING && textOf(other) === text).length;
	const found = await send({ file, text, tag, before });
	const { left, top, width } = part.getBoundingClientRect();
	const wide = Math.min(Math.max(width + 22, 340), innerWidth - 24);
	const box = element("div", { class: "box" });
	box.setAttribute("role", "dialog");
	box.setAttribute("aria-label", "Change this text");
	Object.assign(box.style, { width: `${wide}px`, left: `${Math.max(12, Math.min(left - 11, innerWidth - wide - 12)) + scrollX}px`, top: `${Math.max(12, top - 11) + scrollY}px` });
	const focused = document.activeElement;
	const end = () => {
		done();
		box.remove();
		focused?.focus?.({ preventScroll: true });
	};
	let isWarned = false;
	let isChanged = () => false;
	let say = () => {};
	const cancel = element("button", { type: "button", textContent: "Cancel" });
	cancel.addEventListener("click", end);
	box.addEventListener("keydown", (event) => {
		if (event.key !== "Escape") {
			return;
		}
		event.stopPropagation();
		if (isChanged() && !isWarned) {
			isWarned = true;
			say("Your change is not saved. Press Escape again to throw it away.");
			return;
		}
		end();
	});
	if (found?.isRefused) {
		box.append(element("div", { class: "row" }, element("span", { textContent: "Files can only be changed from a browser on the computer that runs pancakemd dev." }), cancel));
		root.append(box);
		cancel.focus();
		return;
	}
	if (!found) {
		const open = element("button", { type: "button", textContent: "Open the file" });
		open.addEventListener("click", () => openFile({ file }, open));
		box.append(element("div", { class: "row" }, element("span", { textContent: "This text is not in the file of the page as it stands here. A component or another file may make it." }), open, cancel));
		root.append(box);
		open.focus();
		return;
	}
	const area = element("textarea", { value: found.markdown, spellcheck: true });
	area.setAttribute("aria-label", "Markdown");
	const note = element("span", { class: "muted", textContent: `${found.name}:${found.line}. You can paste a picture` });
	note.setAttribute("role", "status");
	isChanged = () => area.value !== found.markdown;
	say = (text) => {
		note.className = "wrong";
		note.textContent = text;
	};
	const save = element("button", { type: "button", class: "save", textContent: "Save", title: "Ctrl or ⌘ with Enter" });
	let isSaving = false;
	const write = async () => {
		if (isSaving) {
			return;
		}
		if (!isChanged()) {
			end();
			return;
		}
		isSaving = true;
		const answer = await send({ ...found, next: area.value });
		if (answer?.isWritten) {
			end();
			return;
		}
		isSaving = false;
		say(answer ? "The file changed in the meantime. Copy your text, and click the text on the page again." : "The dev server does not answer. Copy your text before you close this.");
	};
	save.addEventListener("click", write);
	const addPictures = async (event, files) => {
		const pictures = [...(files ?? [])].filter(({ type }) => type.startsWith("image/"));
		if (pictures.length === 0) {
			return;
		}
		event.preventDefault();
		for (const picture of pictures) {
			const path = await keep(found.file, picture);
			if (!path) {
				say(`${picture.name} could not be saved. It can be a PNG, JPEG, GIF, WebP, AVIF or SVG of up to 30 MB.`);
				return;
			}
			const at = area.selectionStart;
			area.setRangeText(`![](${path})`, at, area.selectionEnd, "end");
			// What the picture shows is the next thing to write.
			area.setSelectionRange(at + 2, at + 2);
			note.textContent = "Say between the brackets what the picture shows.";
		}
	};
	area.addEventListener("paste", (event) => addPictures(event, event.clipboardData?.files));
	area.addEventListener("dragover", (event) => event.dataTransfer?.types.includes("Files") && event.preventDefault());
	area.addEventListener("drop", (event) => addPictures(event, event.dataTransfer?.files));
	area.addEventListener("keydown", (event) => {
		if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
			event.preventDefault();
			void write();
		}
	});
	area.addEventListener("input", () => {
		isWarned = false;
	});
	box.append(area, element("div", { class: "row" }, note, cancel, save));
	root.append(box);
	area.focus({ preventScroll: true });
	area.setSelectionRange(area.value.length, area.value.length);
}
