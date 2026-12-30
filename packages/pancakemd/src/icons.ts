export interface IconShape {
	viewBox: string;
	/** The drawing inside the svg element. */
	body: string;
	/** Line icons from the built-in set take the text colour as stroke; the user's own icons bring their own paint. */
	custom: boolean;
}

const VIEW_BOX = /\bviewBox="([^"]+)"/;
const MAX_TYPOS = 2;

/** Where icons come from. Reading them is up to the caller, because this file is part of what users type-check. */
export interface IconFiles {
	set(): string;
	ownNames(): string[];
	own(name: string): string | undefined;
}

let files: IconFiles = { set: () => "", ownNames: () => [], own: () => undefined };
let set: string | undefined;
let shapes = new Map<string, IconShape | undefined>();

export function useIcons(from: IconFiles): void {
	files = from;
	set = undefined;
	shapes = new Map();
}

/** An icon by name: components/icons/<name>.svg when there is one, otherwise the built-in set. */
export function iconShape(name: string): IconShape | undefined {
	if (!shapes.has(name)) {
		shapes.set(name, /^[\w-]+$/.test(name) ? (userIcon(name) ?? builtInIcon(name)) : undefined);
	}
	return shapes.get(name);
}

/** The icon name closest to a misspelled one. */
export function similarIcon(name: string): string | undefined {
	const wanted = name.toLowerCase();
	let best: string | undefined;
	let bestScore = MAX_TYPOS + 1;
	for (const known of iconNames()) {
		const score = known.startsWith(`${wanted}-`) ? 1 : distance(wanted, known, bestScore);
		if (score < bestScore) {
			best = known;
			bestScore = score;
		}
	}
	return best;
}

export function iconNames(): string[] {
	return [...files.ownNames(), ...iconSet().split("\n").flatMap((line) => line.split("\t")[0] || [])];
}

function userIcon(name: string): IconShape | undefined {
	const source = files.own(name);
	if (source === undefined) {
		return undefined;
	}
	const start = source.indexOf("<svg");
	const open = source.indexOf(">", start);
	const end = source.lastIndexOf("</svg>");
	if (start < 0 || open < 0 || end < open) {
		return undefined;
	}
	const root = source.slice(start, open);
	const paint = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"].flatMap(
		(key) => new RegExp(`\\s${key}="[^"]*"`).exec(root)?.[0] ?? [],
	);
	const size = (key: string) => new RegExp(`\\s${key}="([\\d.]+)`).exec(root)?.[1] ?? "24";
	return {
		viewBox: VIEW_BOX.exec(root)?.[1] ?? `0 0 ${size("width")} ${size("height")}`,
		body: `<g${paint.join("")}>${source.slice(open + 1, end).trim()}</g>`,
		custom: true,
	};
}

function builtInIcon(name: string): IconShape | undefined {
	const icons = iconSet();
	const start = icons.indexOf(`\n${name}\t`);
	if (start < 0) {
		return undefined;
	}
	const from = start + name.length + 2;
	const body = icons.slice(from, icons.indexOf("\n", from));
	return body.startsWith("@") ? builtInIcon(body.slice(1)) : { viewBox: "0 0 24 24", body, custom: false };
}

function iconSet(): string {
	set ??= files.set();
	return set;
}

function distance(a: string, b: string, limit: number): number {
	if (Math.abs(a.length - b.length) >= limit) {
		return limit;
	}
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let j = 1; j <= b.length; j++) {
			const change = (row[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1);
			next.push(Math.min(change, (row[j] as number) + 1, (next[j - 1] as number) + 1));
		}
		row = next;
	}
	return row[b.length] as number;
}
