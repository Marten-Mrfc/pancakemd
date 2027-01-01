import { color, terminalWidth } from "../log";
import { hideCursor, showCursor } from "../terminal";
import { BACK, ENTER, ESCAPE, answered, asked, draw, erase, read } from "./ask";

export interface Item<T> {
	name: string;
	/** Stands behind the name, when the choices need more than one word. */
	note?: string;
	value: T;
	/** What the choice gives, beside the list. */
	preview: (width: number) => string[];
}

export interface Group<T> {
	title?: string;
	items: Item<T>[];
}

interface Options {
	/** Escape goes to the question before this one. */
	back?: boolean;
}

const UP = new Set(["\x1b[A", "\x1bOA"]);
const DOWN = new Set(["\x1b[B", "\x1bOB", "\t"]);
const ERASE = new Set(["\x7f", "\b"]);
/** Columns. Below this, the preview has no room beside the list. */
const WIDE = 76;
const LARGEST_PREVIEW = 64;

/** A line cut off at the width, with its colours. One that breaks would push the others out of their place. */
const fit = (line: string, width: number) => Bun.sliceAnsi(line, 0, Math.max(0, width), "…");
const pad = (line: string, width: number) => line + " ".repeat(Math.max(0, width - Bun.stringWidth(line)));

/** What the letters that somebody typed leave over. A name that starts with them comes before one that has them. */
export function matching<T>(groups: Group<T>[], typed: string): Group<T>[] {
	const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) {
		return groups;
	}
	const fits = ({ name, note = "" }: Item<T>) => words.every((word) => `${name} ${note}`.toLowerCase().includes(word));
	const isFirst = ({ name }: Item<T>) => Number(!name.toLowerCase().startsWith(words[0] as string));
	return groups.map((group) => ({ ...group, items: group.items.filter(fits).sort((a, b) => isFirst(a) - isFirst(b)) })).filter(({ items }) => items.length > 0);
}

interface Screen {
	question: string;
	typed: string;
	at: number;
	columns: number;
	rows: number;
	back?: boolean;
}

/** The lines of the whole question: the list with its preview beside it, or below it in a narrow terminal. */
export function chooserLines<T>(groups: Group<T>[], { question, typed, at, columns, rows, back }: Screen): string[] {
	const shown = matching(groups, typed);
	const items = shown.flatMap((group) => group.items);
	const names = groups.flatMap((group) => group.items);
	const nameWidth = Math.max(...names.map(({ name }) => Bun.stringWidth(name)));
	const list: string[] = [];
	let selected = 0;
	for (const { title, items: inGroup } of shown) {
		if (title) {
			list.push(...(list.length > 0 ? [""] : []), color.dim(title));
		}
		for (const item of inGroup) {
			const isAt = item === items[at];
			selected = isAt ? list.length : selected;
			const name = isAt ? color.accent(`› ${item.name}`) : `  ${item.name}`;
			list.push(item.note ? `${pad(name, nameWidth + 2)}  ${color.dim(item.note)}` : name);
		}
	}
	if (items.length === 0) {
		list.push(color.dim("Nothing with that name"));
	}
	const title = `${asked(question)} ${typed || color.dim("type to search")}`;
	const keys = `    ${color.dim(["↑↓ move", "Enter choose", back ? "Esc back" : "Esc stop"].join("   "))}`;
	const isWide = columns >= WIDE;
	const space = Math.max(5, rows - 5);
	const widest = Math.max(24, ...groups.flatMap(({ title = "" }) => Bun.stringWidth(title)), ...names.map(({ note }) => (note ? nameWidth + 4 + Bun.stringWidth(note) : nameWidth + 2)));
	const listWidth = Math.min(widest, columns >> 1);
	const previewWidth = isWide ? Math.min(LARGEST_PREVIEW, columns - listWidth - 11) : columns - 8;
	const preview = items[at]?.preview(previewWidth) ?? [];
	const below = isWide ? [] : preview.slice(0, Math.max(0, Math.min(6, space - 6)));
	const height = Math.min(list.length, space - (below.length > 0 ? below.length + 1 : 0));
	const from = Math.min(Math.max(0, selected - (height >> 1)), list.length - height);
	const seen = list.slice(from, from + height).map((line, i) => {
		const isCut = (i === 0 && from > 0) || (i === height - 1 && from + height < list.length);
		return isCut && from + i !== selected ? color.dim("  ⋮") : line;
	});
	if (!isWide) {
		const quiet = below.map((line) => `    ${color.dim("│")} ${line}`);
		return [title, "", ...seen.map((line) => `    ${line}`), ...(quiet.length > 0 ? ["", ...quiet] : []), "", keys].map((line) => fit(line, columns - 1));
	}
	// As high as the highest one that fits, so that the list stays in its place from one choice to the next.
	const all = Math.min(space, Math.max(height, ...names.slice(0, 20).map((item) => item.preview(previewWidth).length)));
	const both = Array.from({ length: all }, (_, i) => {
		const isCut = i === all - 1 && preview.length > all;
		const right = isCut ? color.dim("…") : fit(preview[i] ?? "", previewWidth);
		return `    ${pad(fit(seen[i] ?? "", listWidth), listWidth)}   ${color.dim("│")}  ${right}`.trimEnd();
	});
	return [title, "", ...both, "", keys].map((line) => fit(line, columns - 1));
}

/** A list with what each choice gives next to it. Letters make the list shorter. */
export async function choose<T>(question: string, groups: Group<T>[], options: Options = {}): Promise<T | typeof BACK> {
	let typed = "";
	let at = 0;
	let height = 0;
	const show = () => {
		const lines = chooserLines(groups, { question, typed, at, columns: Math.min(terminalWidth(), 200), rows: process.stdout.rows || 24, back: options.back });
		draw(lines, height);
		height = lines.length;
	};
	show();
	hideCursor();
	process.stdout.on("resize", show);
	const chosen = await read<Item<T> | typeof BACK>((key) => {
		const items = matching(groups, typed).flatMap((group) => group.items);
		if (ENTER.has(key)) {
			return items[at];
		}
		if (key === ESCAPE) {
			return BACK;
		}
		if (ERASE.has(key)) {
			typed = [...typed].slice(0, -1).join("");
			at = 0;
		} else if (UP.has(key) || DOWN.has(key)) {
			at = items.length > 0 ? (at + (UP.has(key) ? -1 : 1) + items.length) % items.length : 0;
		} else if (key >= " " && !key.startsWith(ESCAPE)) {
			typed += key;
			at = 0;
		}
		show();
		return undefined;
	}, options.back).finally(() => {
		process.stdout.off("resize", show);
		showCursor();
	});
	if (chosen === BACK) {
		erase(height);
		return BACK;
	}
	draw([fit(answered(question, chosen.name), terminalWidth() - 1)], height);
	return chosen.value;
}
