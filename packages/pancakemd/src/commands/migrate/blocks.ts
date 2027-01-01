import { newIcon } from "./icons";

export const ASIDES: Record<string, string> = {
	important: "info",
	secondary: "note",
	abstract: "info",
	summary: "info",
	tldr: "info",
	todo: "info",
	hint: "tip",
	check: "success",
	done: "success",
	question: "info",
	help: "info",
	faq: "info",
	attention: "warning",
	failure: "danger",
	fail: "danger",
	missing: "danger",
	error: "danger",
	snippet: "example",
	quote: "note",
	cite: "note",
};
export const KNOWN = /^(info|note|tip|success|warning|caution|danger|example|bug|details)$/;

/** A directive with one colon more than any directive inside it. */
export function block(indent: string, head: string, inner: string[]): string[] {
	const deepest = Math.max(2, ...inner.map((line) => /^\s*(:{3,})/.exec(line)?.[1]?.length ?? 0));
	const colons = ":".repeat(deepest + 1);
	const body = inner.map((line) => (line === "" ? "" : indent + line));
	return [`${indent}${colons}${head}`, ...body, `${indent}${colons}`, ""];
}

export function label(text: string): string {
	return text.replace(/(?<!\\)[[\]]/g, "\\$&").trim();
}

export function attributes(given: string): Record<string, string> {
	const found = given.matchAll(/([\w:-]+)=(?:"([^"]*)"|'([^']*)'|\{\s*["'`]([^"'`]*)["'`]\s*\}|\{([^{}]*)\})/g);
	return Object.fromEntries([...found].map(([, name = "", ...values]) => [name, values.find((value) => value !== undefined) ?? ""]));
}

/** Writes an icon when PancakeMD has it. */
export function icon(name: string | undefined, write: (name: string) => string): string {
	const known = name && newIcon(name);
	return known ? write(known) : "";
}

export function badge(given: string, inner?: string): string {
	const { text = inner ?? "", type, variant } = attributes(given);
	const tones: Record<string, string> = { caution: "warning", default: "", note: "note" };
	const kind = type ?? variant ?? "";
	const tone = tones[kind] ?? kind;
	return `:badge[${label(text)}]${tone ? `{tone=${tone}}` : ""}`;
}

export function aside(type = "note", title?: string): string {
	return `${KNOWN.test(type) ? type : (ASIDES[type] ?? "note")}${title ? `[${label(title)}]` : ""}`;
}

/** An element without another of the same kind inside it. */
export function BLOCK_TAGS(names: string[]): RegExp {
	const any = names.join("|");
	return new RegExp(`([ \\t]*)<(${any})\\b((?:[^>"']|"[^"]*"|'[^']*')*)>((?:(?!<(?:${any})\\b)[\\s\\S])*?)</\\2>`, "g");
}

export function tagBlock(found: unknown[], head: (props: Record<string, string>, name: string) => string): string {
	const [, indent = "", name = "", given = "", inner = ""] = found as string[];
	const lines = inner.replace(/^\s*\n|\s+$/g, "").split("\n");
	const own = Math.min(...lines.filter((line) => line.trim() !== "").map((line) => line.length - line.trimStart().length));
	const body = lines.map((line) => line.slice(Number.isFinite(own) ? own : 0).trimEnd());
	return block(indent, head(attributes(given), name), body).slice(0, -1).join("\n");
}
