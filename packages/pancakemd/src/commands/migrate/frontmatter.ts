import type { Page } from "./types";

export function readPage(file: string, source: string): Page {
	const text = source.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
	const match = /^---[ \t]*\n([\s\S]*?)\n?---[ \t]*(?:\n|$)/.exec(text);
	const head = match?.[1] ?? "";
	return { file, head, fields: parse(head), body: match ? text.slice(match[0].length) : text, changes: {} };
}

export function writePage({ head, body, changes }: Page): string {
	const kept = Object.keys(changes).reduce(without, head.split("\n").filter((line) => line.trim() !== ""));
	const added = Object.entries(changes).flatMap(([key, value]) => (value === undefined ? [] : [`${key}: ${yaml(value)}`]));
	const lines = [...kept, ...added];
	const text = body.replace(/^\n+/, "").trimEnd();
	return lines.length > 0 ? `---\n${lines.join("\n")}\n---\n\n${text}\n` : `${text}\n`;
}

export function titleOf(page: Page): string | undefined {
	const title = page.changes.title ?? page.fields.title ?? /^#\s+(.+?)\s*(?:\{[^}]*\}\s*)?$/m.exec(page.body)?.[1];
	return title === undefined ? undefined : String(title);
}

function parse(head: string): Record<string, unknown> {
	try {
		const value = Bun.YAML.parse(head);
		return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

/** The lines without one field and everything indented below it. */
function without(lines: string[], key: string): string[] {
	const start = lines.findIndex((line) => new RegExp(`^["']?${key}["']?\\s*:`).test(line));
	if (start < 0) {
		return lines;
	}
	const rest = lines.slice(start + 1);
	const length = rest.findIndex((line) => !/^(\s|- |#)/.test(line));
	return [...lines.slice(0, start), ...(length < 0 ? [] : rest.slice(length))];
}

function yaml(value: unknown): string {
	const isPlain = typeof value === "string" && /^[\p{L}][\p{L}\p{N} _./()'-]*$/u.test(value) && !/^(true|false|null|yes|no|on|off)$|\s$/i.test(value);
	return isPlain ? value : JSON.stringify(value);
}
