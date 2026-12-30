import { behavior } from "pancakemd/client";

const KEY = "pc-try";
const marks = new Map<string, { mark: HTMLElement; original: string; isFirst: boolean }[]>();

/** Uses .pc-try with input[data-name]. The values stay in this browser and are shared by all pages that ask for the same name. */
export default behavior(".pc-try", (root, { signal }) => {
	const inputs = [...root.querySelectorAll<HTMLInputElement>("input[data-name]")];
	const names = inputs.map((input) => input.dataset.name ?? "");
	const clear = root.querySelector<HTMLButtonElement>(".pc-try-clear");

	const paint = () => {
		const values = load();
		for (const [i, input] of inputs.entries()) {
			const value = values[names[i] ?? ""] ?? "";
			if (input.value !== value) {
				input.value = value;
			}
			fill(names[i] ?? "", value);
		}
		clear?.toggleAttribute(
			"hidden",
			inputs.every((input) => input.value === ""),
		);
	};
	const set = (changed: Record<string, string>) => {
		save({ ...load(), ...changed });
		document.dispatchEvent(new Event(KEY));
	};

	markAll(names, signal);
	for (const [i, input] of inputs.entries()) {
		input.addEventListener("input", () => set({ [names[i] ?? ""]: input.value }), { signal });
	}
	clear?.addEventListener(
		"click",
		() => {
			set(Object.fromEntries(names.map((name) => [name, ""])));
			inputs[0]?.focus();
		},
		{ signal },
	);
	document.addEventListener(KEY, paint, { signal });
	window.addEventListener("storage", (event) => event.key === KEY && paint(), { signal });
	paint();
	return () => {
		for (const name of names) {
			marks.delete(name);
		}
	};
});

/** Wraps every name in the code of the page. Highlighting can cut a name in pieces: the first piece then shows the value. */
function markAll(names: string[], signal: AbortSignal): void {
	const sorted = names.filter((name) => name && !marks.has(name)).sort((a, b) => b.length - a.length);
	if (sorted.length === 0) {
		return;
	}
	for (const name of sorted) {
		marks.set(name, []);
	}
	const pattern = new RegExp(sorted.map(exactly).join("|"), "g");
	for (const code of document.querySelectorAll(".pc-content code")) {
		if (code.closest(".pc-try") || !code.textContent) {
			continue;
		}
		for (const match of [...code.textContent.matchAll(pattern)].reverse()) {
			markRange(code, match.index, match[0], signal);
		}
	}
}

function markRange(code: Element, from: number, name: string, signal: AbortSignal): void {
	const to = from + name.length;
	const texts = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
	const pieces: { text: Text; start: number; end: number }[] = [];
	let at = 0;
	for (let text = texts.nextNode() as Text | null; text && at < to; text = texts.nextNode() as Text | null) {
		const end = at + text.data.length;
		if (end > from) {
			pieces.push({ text, start: Math.max(0, from - at), end: Math.min(end, to) - at });
		}
		at = end;
	}
	for (const [i, { text, start, end }] of pieces.entries()) {
		const piece = text.splitText(start);
		piece.splitText(end - start);
		const mark = document.createElement("span");
		mark.className = "pc-try-mark";
		piece.replaceWith(mark);
		mark.append(piece);
		marks.get(name)?.push({ mark, original: piece.data, isFirst: i === 0 });
		if (!mark.closest("a, button")) {
			mark.addEventListener("click", () => getSelection()?.isCollapsed && edit(name), { signal });
		}
	}
}

function edit(name: string): void {
	const input = document.querySelector<HTMLInputElement>(`.pc-try input[data-name="${CSS.escape(name)}"]`);
	input?.scrollIntoView({ block: "nearest" });
	input?.select();
}

function fill(name: string, value: string): void {
	for (const { mark, original, isFirst } of marks.get(name) ?? []) {
		mark.textContent = value === "" ? original : isFirst ? value : "";
		mark.toggleAttribute("data-filled", value !== "");
		const button = mark.closest<HTMLElement>("[data-copy]");
		if (button) {
			button.dataset.copy = button.textContent?.trim() ?? "";
		}
	}
}

/** The name on its own, so YOUR_HOST is not found in YOUR_HOSTNAME. */
function exactly(name: string): string {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return `${/^\w/.test(name) ? "(?<!\\w)" : ""}${escaped}${/\w$/.test(name) ? "(?!\\w)" : ""}`;
}

function load(): Record<string, string> {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>;
	} catch {
		return {};
	}
}

function save(values: Record<string, string>): void {
	const kept = Object.entries(values).filter(([, value]) => value !== "");
	try {
		kept.length > 0 ? localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept))) : localStorage.removeItem(KEY);
	} catch {
		return;
	}
}
