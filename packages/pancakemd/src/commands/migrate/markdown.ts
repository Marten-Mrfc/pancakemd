import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { slashes } from "../../paths";
import { upwards } from "../npm";
import { keepAnchors } from "./anchors";
import { ASIDES, BLOCK_TAGS, KNOWN, aside, attributes, badge, block, icon, label, tagBlock } from "./blocks";
import { titleOf } from "./frontmatter";
import { otherInfo, otherTags } from "./tags";
import { byAddress } from "./tools";
import type { Notes, OldSite, Page } from "./types";

export interface Context {
	site: OldSite;
	notes: Notes;
	/** Old pages of this folder. */
	files: Set<string>;
	/** Every old page by its full path, with its new path in the content folder. */
	places: Map<string, string>;
	/** New addresses of pages that had another one. */
	addresses: Map<string, string>;
	/** Files from outside the folder of pages, by their place in the new project. */
	extra: Map<string, string>;
}

export function convert(page: Page, context: Context): string {
	const { dialect } = context.site;
	const whole = include(page.body, join(context.site.pages, page.file), context);
	const blocks = dialect === "mkdocs" ? mkdocsBlocks(whole.split("\n")).join("\n") : whole;
	const { text, restore } = mask(blocks, page, context);
	const steps = [
		dialect === "docusaurus" && docusaurus,
		dialect === "vitepress" && vitepress,
		dialect === "starlight" && starlight,
		dialect === "mkdocs" && mkdocs,
		dialect === "other" && other,
		dialect !== "mkdocs" && html,
		relink,
	].filter((step) => step !== false);
	const done = steps.reduce((result, step) => step(result, page, context), text);
	const kept = context.site.hasOwnSlugs ? done : keepAnchors(done, dialect, restore);
	return restore(kept).replace(/\n{3,}/g, "\n\n");
}

/** Texts that the old tool put in place of a line, such as MkDocs snippets. */
function include(body: string, from: string, context: Context, depth = 0): string {
	if (depth > 5) {
		return body;
	}
	const { dialect, pages, root, snippets } = context.site;
	const source = dialect === "docusaurus" ? openMdx(body) : body;
	const insert = (line: string, indent: string, path: string, places: string[]) => {
		const file = places.map((place) => resolve(place, path)).find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
		if (!file) {
			context.notes.add(`Could not find the text to insert here: ${path}`, relative(pages, from));
			return line;
		}
		const text = readFileSync(file, "utf8").replaceAll("\r\n", "\n").replace(/^---\n[\s\S]*?\n---\n/, "").trimEnd();
		return include(text, file, context, depth + 1).replace(/^(?=.)/gm, indent);
	};
	if (dialect === "vitepress") {
		return body.replace(/^([ \t]*)<!--\s*@include:\s*(\S+?)((?:#[\w-]+)?(?:\{[\d,-]*\})?)\s*-->/gm, (line, indent: string, path: string, part: string) => {
			if (part) {
				context.notes.add("Only a part of another file was inserted here (@include with a region or lines)", relative(pages, from));
				return line;
			}
			return path.startsWith("@") ? insert(line, indent, path.replace(/^@\/?/, ""), [pages]) : insert(line, indent, path, [dirname(from)]);
		});
	}
	if (dialect === "mkdocs") {
		return body.replace(/^([ \t]*)-{1,}8<-{1,}\s+"([^"\n:]+)"[ \t]*$/gm, (line, indent: string, path: string) => insert(line, indent, path, snippets));
	}
	if (dialect === "docusaurus" || dialect === "starlight") {
		const parts = [...source.matchAll(/^import\s+([A-Z]\w*)\s+from\s+["']([^"']+\.mdx?)["'];?[ \t]*$/gm)];
		return parts.reduce((text, [statement, name = "", path = ""]) => {
			const place = path.startsWith("@site/") ? path.replace("@site/", `${root}/`) : path;
			const tag = new RegExp(`^([ \\t]*)<${name}\\s*/>`, "gm");
			return text.replace(statement, "").replace(tag, (line, indent: string) => insert(line, indent, place, [dirname(from)]));
		}, source);
	}
	return body;
}

/** Docusaurus runs what is in an `mdx-code-block`. The fence only keeps translators away from it. */
function openMdx(body: string): string {
	const out: string[] = [];
	let fence = "";
	let isMdx = false;
	for (const line of body.split("\n")) {
		const [, marks = "", info = ""] = /^\s*(`{3,}|~{3,})\s*([^`]*)$/.exec(line) ?? [];
		if (fence === "" && marks) {
			fence = marks;
			isMdx = info.trim() === "mdx-code-block";
		} else if (fence !== "" && marks.startsWith(fence) && info === "") {
			fence = "";
		} else {
			out.push(line);
			continue;
		}
		out.push(isMdx ? "" : line);
	}
	return out.join("\n");
}

/** Takes code out of the text, so that nothing in it is seen as Markdown. */
function mask(source: string, page: Page, context: Context): { text: string; restore: (text: string) => string } {
	const kept: string[] = [];
	/** Blocks without their indentation, because the lines around them can lose theirs. */
	const isBlock = new Set<number>();
	const keep = (code: string, isPlain = false) => {
		const place = kept.push(code) - 1;
		if (isPlain) {
			isBlock.add(place);
		}
		return `\uE100${place}\uE101`;
	};
	const out: string[] = [];
	const lines = source.split("\n");
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] ?? "";
		const open = /^((?:\s|>|[-*+] |\d+[.)] )*)(`{3,}|~{3,})(.*)$/.exec(line);
		if (!open || (open[2]?.startsWith("`") && open[3]?.includes("`"))) {
			out.push(line);
			continue;
		}
		const [, indent = "", fence = "", info = ""] = open;
		const end = lines.findIndex((other, j) => j > i && new RegExp(`^[\\s>]*${fence[0]}{${fence.length},}\\s*$`).test(other));
		const last = end < 0 ? lines.length : end;
		const code = codeBlock(info, lines.slice(i + 1, last), page, context);
		const all = [`${fence}${code.info}`, ...code.lines, ...(end < 0 ? [] : [lines[end] ?? ""])];
		const isPlain = /^[ \t]*$/.test(indent);
		out.push(indent + keep((isPlain ? all.map((line, j) => (j > 0 && line.startsWith(indent) ? line.slice(indent.length) : line.trimStart() === "" ? "" : line)) : all).join("\n"), isPlain));
		i = last;
	}
	const text = out.join("\n").replace(/(?<!`)(`+)(?!`)((?:(?!\n\n)[\s\S])*?[^`])\1(?!`)/g, (code) => keep(code));
	const restore = (result: string): string =>
		result.replace(/(^[ \t]*)?\uE100(\d+)\uE101/gm, (_all, indent: string | undefined, index: string) => {
			const code = restore(kept[Number(index)] ?? "");
			const space = indent ?? "";
			return isBlock.has(Number(index)) ? space + code.replace(/\n(?=[^\n])/g, `\n${space}`) : space + code;
		});
	return { text, restore };
}

const VITEPRESS_MARKS: Record<string, string> = { highlight: "", hl: "", focus: "focus=", "++": "ins=", "--": "del=", warning: "", error: "" };

function codeBlock(info: string, source: string[], page: Page, context: Context): { info: string; lines: string[] } {
	const { site, notes } = context;
	if (site.dialect === "other") {
		const made = otherInfo(info).replace(/\bfile="([^"#]+)/, (_all, path: string) => `file="${snippet(path, page, context)}`);
		const isBook = site.name === "mdBook" && /^rust\b/.test(made);
		return { info: made, lines: isBook ? source.filter((line) => !/^\s*#(?: |$)/.test(line)) : source };
	}
	const marks = new Map<string, number[]>();
	const mark = (kind: string, line: number) => marks.set(kind, [...(marks.get(kind) ?? []), line]);
	const lines: string[] = [];
	let isOpen = false;
	let next = false;
	for (const line of source) {
		const comment = /^\s*(?:\/\/|#|--|;|%|\/\*|\{\/\*|<!--)\s*highlight-(next-line|start|end)\s*(?:\*\/\}?|-->)?\s*$/.exec(line)?.[1];
		if (comment) {
			next = comment === "next-line";
			isOpen = comment === "start" || (isOpen && comment !== "end");
			continue;
		}
		const code = /\s*(?:\/\/|#|--|;|\/\*|<!--)\s*\[!code ([\w+-]+)(?::(\d+))?\]\s*(?:\*\/|-->)?\s*$/.exec(line);
		const kind = VITEPRESS_MARKS[code?.[1] ?? "none"];
		lines.push(code && kind !== undefined ? line.slice(0, code.index) : line);
		for (let i = 0; kind !== undefined && i < Number(code?.[2] ?? 1); i++) {
			mark(kind, lines.length + i);
		}
		if (isOpen || next) {
			mark("", lines.length);
		}
		next = false;
	}
	const extra = [...marks].map(([kind, numbers]) => `${kind}{${ranges(numbers)}}`);
	const words = site.dialect === "mkdocs" ? mkdocsInfo(info) : info;
	const cleaned = words
		.replace(/^(\s*)([\w+#.-]*)((?::[\w-]+(?:=\d+)?)+)/, (_all, space: string, lang: string, flags: string) => {
			const start = /:line-numbers=(\d+)/.exec(flags)?.[1];
			const numbers = /:line-numbers/.test(flags) ? ` showLineNumbers${start ? ` startLine=${start}` : ""}` : "";
			return `${space}${lang}${numbers} `;
		})
		.replace(/^(\s*[\w+#.-]+)\{/, "$1 {")
		.replace(/\s\[([^\]"]+)\]\s*$/, ' title="$1"')
		.replace(/^\s*vue-html\b/, "html")
		.replace(/^\s*(markdoc|mdoc)\b/, "md")
		.replace(/^(\s*)(?:bash|sh)?\s*npm2yarn\b.*$|^(\s*)(?:bash|sh)\s+npm2yarn\b.*$/, "$1npm")
		.replace(/\b(sync|twoslash|metastring)\b(?==|\s|$)(=\S+)?/g, "")
		.replace(/\{\s*\}/, "")
		.replace(/(\S)[ \t]{2,}/g, "$1 ");
	if (/^\s*\w+\s+live\b/.test(cleaned)) {
		notes.add("Live code blocks are normal code blocks now", page.file);
	}
	const result = [cleaned.replace(/\s+live\b/, "").trimEnd(), ...extra].filter((part) => part !== "").join(" ");
	return { info: result, lines: site.dialect === "mkdocs" ? lines.map((line) => line.replace(/\((\d+)\)!(?=\s*(?:\*\/|-->)?\s*$)/, "($1)")) : lines };
}

function ranges(numbers: number[]): string {
	const starts = numbers.filter((number) => !numbers.includes(number - 1));
	const ends = numbers.filter((number) => !numbers.includes(number + 1));
	return starts.map((start, i) => (start === ends[i] ? String(start) : `${start}-${ends[i]}`)).join(",");
}

/** `py title="a.py" linenums="1" hl_lines="2 4-5"`, or the same between braces. */
function mkdocsInfo(info: string): string {
	const inner = info.replace(/^\s*\{\s*(.*?)\s*\}\s*$/, "$1").trim();
	const lang = /^\.?([\w+#-]+)(?=\s|$)/.exec(inner)?.[1] ?? "";
	const title = /\btitle=("[^"]*"|'[^']*')/.exec(inner)?.[1];
	const start = /\blinenums="(\d+)/.exec(inner)?.[1];
	const marked = /\bhl_lines="([^"]+)"/.exec(inner)?.[1]?.trim().split(/[\s,]+/).join(",");
	return [lang, title && `title=${title}`, marked && `{${marked}}`, start && "showLineNumbers", start && start !== "1" && `startLine=${start}`].filter(Boolean).join(" ");
}

/** Blocks that MkDocs shows by indenting: `!!! note`, `??? note` and `=== "Tab"`. */
export function mkdocsBlocks(lines: string[]): string[] {
	const out: string[] = [];
	let fence = "";
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i] ?? "";
		const mark = /^\s*(?:[-*+] |\d+[.)] )?\s*(`{3,}|~{3,})/.exec(line)?.[1];
		if (mark && (fence === "" || (mark.startsWith(fence) && /^\s*[`~]+\s*$/.test(line)))) {
			fence = fence === "" ? mark : "";
		}
		const open = fence === "" ? /^(\s*)(!!!|\?\?\?\+?)\s+([\w-]+)([^"\n]*)(?:"(.*)")?\s*$/.exec(line) : null;
		const tab = fence === "" ? /^(\s*)===[!+]?\s+["'](.+)["']\s*$/.exec(line) : null;
		if (open) {
			const [, indent = "", marker = "", type = "note", , title] = open;
			const inner = indented(lines, i + 1, indent.length);
			out.push(...block(indent, asideHead(type.toLowerCase(), marker, title), mkdocsBlocks(inner.lines)));
			i = inner.next - 1;
		} else if (tab) {
			const indent = tab[1] ?? "";
			const tabs: string[] = [];
			let at = i;
			for (let match: RegExpExecArray | null = tab; match && match[1] === indent; ) {
				const inner = indented(lines, at + 1, indent.length);
				tabs.push(...block("", `tab[${label(match[2] ?? "")}]`, mkdocsBlocks(inner.lines)));
				at = inner.next;
				match = /^(\s*)===\+?\s+["'](.+)["']\s*$/.exec(lines[at] ?? "");
			}
			out.push(...block(indent, "tabs", tabs));
			i = at - 1;
		} else {
			out.push(line);
		}
	}
	return out;
}

function asideHead(type: string, marker: string, title: string | undefined): string {
	const shown = title === undefined && !KNOWN.test(type) ? type.charAt(0).toUpperCase() + type.slice(1) : title;
	if (marker.startsWith("???")) {
		return `details[${label(shown || type.charAt(0).toUpperCase() + type.slice(1))}]${marker.endsWith("+") ? "{open}" : ""}`;
	}
	return `${KNOWN.test(type) ? type : (ASIDES[type] ?? "note")}${shown ? `[${label(shown)}]` : ""}`;
}

/** The lines below a block opener that belong to it, without their indentation. */
function indented(lines: string[], from: number, indent: number): { lines: string[]; next: number } {
	let next = from;
	let last = from;
	while (next < lines.length) {
		const line = lines[next] ?? "";
		const isBlank = line.trim() === "";
		if (!isBlank && line.length - line.trimStart().length < indent + 4) {
			break;
		}
		next++;
		last = isBlank ? last : next;
	}
	return { lines: lines.slice(from, last).map((line) => line.slice(indent + 4)), next: skipBlank(lines, last) };
}

function skipBlank(lines: string[], from: number): number {
	const next = lines.findIndex((line, i) => i >= from && line.trim() !== "");
	return next < 0 ? lines.length : next;
}

/** `::: tip Title` and `:::tip Title` become `:::tip[Title]`. */
function containers(text: string): string {
	return text.replace(/^([ \t>]*)(:{3,})[ \t]*([a-zA-Z][\w-]*)([^\n]*)$/gm, (_line, indent: string, colons: string, name: string, rest: string) => {
		const type = name.toLowerCase();
		const attributes = /\s*(\{[^{}]*\})\s*$/.exec(rest)?.[1] ?? "";
		const title = rest.slice(0, rest.length - (attributes ? rest.length - rest.lastIndexOf(attributes) : 0)).trim();
		const known = KNOWN.test(type) || type === "code-group" ? type : (ASIDES[type] ?? name);
		const given = title.startsWith("[") ? title : title && `[${label(title)}]`;
		const own = given || (type === "important" ? "[Important]" : "");
		return `${indent}${colons}${known}${own}${attributes}`;
	});
}

function docusaurus(text: string, page: Page, context: Context): string {
	if (/^export\s+(const|function|default)\b/m.test(text)) {
		context.notes.add("Components written inside a page do not run. Make each one a file in components/, such as components/Highlight.tsx", page.file);
	}
	return tabs(containers(text), "groupId")
		.replace(/\brequire\(\s*(["'])([^"']+)\1\s*\)\.default/g, (_all, _quote, path: string) => JSON.stringify(path))
		.replace(/=\{(["'][^"'{}]+["'])\}/g, "=$1")
		.replace(/^(#{1,6} .*?)[ \t]*\{\/\*\s*(#[\w-]+)\s*\*\/\}[ \t]*$/gm, "$1 {$2}")
		.replace(/^<TOCInline\b[^>]*\/>\s*$/gm, "")
		.replace(/<Link\s+([^>]*?)\bto=/g, "<a $1href=")
		.replace(/<\/Link>/g, "</a>")
		.replace(BLOCK_TAGS(["Admonition", "admonition"]), (...found) => tagBlock(found, (props) => aside(props.type, props.title)));
}

function vitepress(text: string, page: Page, { notes }: Context): string {
	if (/^<script\b[^>]*>/m.test(text)) {
		notes.add("Script blocks (Vue) were removed. Browser code goes in components/name.client.ts", page.file);
	}
	const cleaned = containers(text)
		.replace(/^<script\b[^>]*>[\s\S]*?^<\/script>[ \t]*$/gm, "")
		.replace(/^:{3,}\s*(raw|v-pre)\s*$\n([\s\S]*?)^:{3,}\s*$/gm, "$2")
		.replace(/^\[\[toc\]\][ \t]*$/gim, "")
		.replace(/<Badge\b([^>]*?)\/>/g, (_all, props: string) => badge(props))
		.replace(/<Badge\b([^>]*)>([^<]*)<\/Badge>/g, (_all, props: string, inner: string) => badge(props, inner));
	if (/\{\{/.test(cleaned)) {
		notes.add("Text between {{ and }} is shown as written, because PancakeMD does not run Vue. Use :var[name] for values", page.file);
	}
	return cleaned.replace(
		/^([ \t]*)<<<\s*(\S+?)(#[\w-]+)?(?:\{([^}\n]*)\})?[ \t]*(?:\[([^\]\n]+)\])?[ \t]*$/gm,
		(_line, indent: string, path: string, region = "", options = "", title?: string) => {
			const marked = /^[\d,\s-]+/.exec(options)?.[0].trim();
			const lang = /[a-z][\w+-]*/i.exec(options.replace(/:.*$/, ""))?.[0] ?? posix.extname(path).slice(1);
			const info = [lang, `file="\uE102${path}\uE102${region}"`, marked && `{${marked}}`, title && `title="${title}"`];
			return `${indent}\`\`\`${info.filter(Boolean).join(" ")}\n${indent}\`\`\``;
		},
	);
}

function starlight(text: string, page: Page, context: Context): string {
	const tones: Record<string, string> = { caution: "warning", danger: "danger", success: "success", tip: "tip", note: "info" };
	const single = tabs(containers(text), "syncKey")
		.replace(/<LinkCard\b([^>]*?)\/>/g, (_all, given: string) => {
			const { title, href, description } = attributes(given);
			return `:::card[${label(title ?? href ?? "")}]{href="${href ?? ""}"}\n${description ?? ""}\n:::`;
		})
		.replace(/<LinkButton\b([^>]*)>([\s\S]*?)<\/LinkButton>/g, (_all, given: string, inner: string) => {
			const { href, variant } = attributes(given);
			return `:button[${label(inner)}]{href="${href ?? ""}"${variant && variant !== "primary" ? " quiet" : ""}}`;
		})
		.replace(/<Badge\b([^>]*?)\/>/g, (_all, given: string) => badge(given))
		.replace(/^[ \t]*<\/?Fragment\b[^>]*>[ \t]*$|<\/?Fragment\b[^>]*>/gm, "")
		.replace(/<Icon\b([^>]*?)\/>/g, (_all, given: string) => icon(attributes(given).name, (name) => `:icon[${name}]`));
	const heads: Record<string, (props: Record<string, string>) => string> = {
		Aside: ({ type, title }) => aside(tones[type ?? ""] && type !== "note" ? type : "note", title),
		Card: ({ title, icon: given }) => `card[${label(title ?? "")}]${icon(given, (name) => `{icon=${name}}`)}`,
		CardGrid: () => "cards{cols=2}",
		FileTree: () => "files",
	};
	const names = Object.keys(heads);
	let result = single;
	for (let before = ""; before !== result; ) {
		before = result;
		result = result.replace(BLOCK_TAGS(names), (...found) => tagBlock(found, (props, name) => heads[name]?.(props) ?? name));
	}
	return result;
}

/** The reader of PancakeMD already did the syntax of the tool. What is left are components and places of files. */
function other(text: string, page: Page, context: Context): string {
	const { site, places } = context;
	if (/^\s*\{\{#\w+/m.test(text)) {
		context.notes.add("Lines such as {{#include file}} outside of a code block were not filled in. Put the file in a code block with file=", page.file);
	}
	const titled = text.replace(/(?<!!)\[([^\]\n]*\.\w+|)\]\(<?([^)\s#>]+)>?\)/g, (all, name: string, path: string) => {
		const file = path.startsWith("/") ? path.slice(1) : posix.join(posix.dirname(page.file), path);
		const target = name === "" || name === posix.basename(path) ? site.given?.pages.find((other) => other.file === file) : undefined;
		const title = target && titleOf(target);
		return title ? `[${label(title)}](${path})` : all;
	});
	const spaced = otherTags(looseTabs(titled), page, context.notes).replace(/^([ \t]*:{3,}[ \t]*)\n(?=[ \t]*(?:[^\s:]|:{3,}[a-z]))/gm, "$1\n\n");
	return spaced.replace(/^([ \t]*:{2,3}include\{file=")([^"#]+)/gm, (all, open: string, path: string) => {
		const file = path.startsWith("/") ? join(site.pages, path) : resolve(dirname(join(site.pages, page.file)), path);
		const place = places.get(file);
		return place ? `${open}/${place}` : all;
	});
}

/** Sphinx has an extension for tabs without anything around them. Those that follow each other belong together. */
function looseTabs(text: string): string {
	const lines = text.split("\n");
	const out: string[] = [];
	const open: { colons: number; name: string }[] = [];
	let tabs: string[] | undefined;
	for (const [i, line] of lines.entries()) {
		const [, colons = "", name = ""] = /^(:{3,})([a-z][\w-]*)?/.exec(line) ?? [];
		const isLoose = name === "tab" && open.at(-1)?.name !== "tabs";
		if (isLoose && open.length === 0) {
			tabs ??= [];
		}
		(tabs ?? out).push(line);
		if (name) {
			open.push({ colons: colons.length, name });
		} else if (colons && open.at(-1)?.colons === colons.length) {
			open.pop();
		}
		const next = lines.slice(i + 1).find((other) => other.trim() !== "");
		if (tabs && open.length === 0 && colons && !name && !/^:{3,}tab\[/.test(next ?? "")) {
			out.push(...block("", "tabs", tabs));
			tabs = undefined;
		}
	}
	return [...out, ...(tabs ?? [])].join("\n");
}

function mkdocs(text: string, page: Page, { notes }: Context): string {
	if (/:(material|octicons|fontawesome|simple)-[\w-]+:/.test(text)) {
		notes.add("Icons such as :material-check: were removed. PancakeMD has the Lucide set: :icon[check]", page.file);
	}
	if (/^\*\[[^\]]+\]:/m.test(text)) {
		notes.add("Abbreviations (*[HTML]: …) were removed. A page in content/glossary does the same: see Glossary in the docs", page.file);
	}
	const { text: shown, isPartial } = shortcodes(text);
	if (isPartial) {
		notes.add("Comments such as <!-- md:version 9.2 --> are filled in by a Python hook of the old site. Only names of settings were kept", page.file);
	}
	return shown
		.replace(/^\*\[[^\]]+\]:.*$/gm, "")
		.replace(/^\[TOC\][ \t]*$/gm, "")
		.replace(/(\]\([^)\n]*\)|\][\w-]*\])\{:?\s*([^}\n]*)\}/g, (_all, target: string, given: string) => {
			const width = /\bwidth=["']?(\d+%?)/.exec(given)?.[1];
			const isButton = /\.md-button\b/.test(given);
			return isButton ? `${target}\uE103${given.includes("--primary") ? "" : " quiet"}\uE103` : `${target}${width ? `{width=${width}}` : ""}`;
		})
		.replace(/(?<!!)\[([^\]\n]*)\]\(([^)\n]*)\)\uE103([^\uE103]*)\uE103/g, (_all, words: string, href: string, quiet: string) => `:button[${icons(words).trim()}]{href="${href}"${quiet}}`)
		.replace(/^(#{1,6} .*?)[ \t]*\{:?[^}\n]*\bid=["']?([^"'\s}]+)["']?[^}\n]*\}[ \t]*$/gm, "$1 {#$2}")
		.replace(/^(#{1,6} .*?)[ \t]*\{:?\s*(#[\w:.-]+)[^}\n]*\}[ \t]*$/gm, "$1 {$2}")
		.replace(/[ \t]*\{:?\s*(?:[.#][\w:-]+|[\w-]+=(?:"[^"\n]*"|'[^'\n]*'|\S+))(?:\s+[^}\n]*)?\}/g, (all, offset: number, whole: string) => {
			const line = whole.slice(whole.lastIndexOf("\n", offset) + 1, offset);
			return /^#{1,6} /.test(line) || /^\s*:{3,}|:[a-z]+\[[^\]]*\]$|\]\([^)]*\)$/.test(line) ? all : "";
		})
		.replace(/\+\+([\w+ -]+?)\+\+/g, (_all, keys: string) => `:kbd[${keys.split("+").map(keyName).join("+")}]`)
		.replace(/\^\^([^^\n]+)\^\^/g, "<ins>$1</ins>")
		.split("\n")
		.map(icons)
		.join("\n");
}

/** The comments that Material uses in its own docs, and sites that copied its hook. A heading can have nothing else in it. */
function shortcodes(text: string): { text: string; isPartial: boolean } {
	const settings = [...text.matchAll(/^#{1,6} .*?<!-- md:setting (\S+) -->/gm)].map(([, name = ""]) => name);
	const last = (name: string) => name.split(/[.:*]/).at(-1);
	const named = text
		.replace(/^(#{1,6} .*?)<!-- md:setting (\S+) -->/gm, (_all, before: string, name: string) => `${before}\`${last(name)}\` {#${name}}`)
		.replace(/<!-- md:(?:setting|option) (\S+) -->/g, (_all, name: string) => `\`${last(name)}\``);
	const places = [...new Set(settings)].map((name) => `[${name}]: #${name}`);
	return { text: places.length > 0 ? `${named.trimEnd()}\n\n${places.join("\n")}\n` : named, isPartial: /<!-- md:\w+/.test(named) };
}

function icons(text: string): string {
	return text.replace(/:(?:material|octicons|fontawesome|simple)-[\w-]+:(?:\{[^}\n]*\})?[ \t]?/g, "");
}

function keyName(key: string): string {
	const names: Record<string, string> = { ctrl: "Ctrl", control: "Ctrl", cmd: "Cmd", command: "Cmd", del: "Del", esc: "Esc", "arrow-up": "Up", "arrow-down": "Down", "arrow-left": "Left", "arrow-right": "Right" };
	const name = key.trim();
	return names[name] ?? (name.length === 1 ? name.toUpperCase() : name.charAt(0).toUpperCase() + name.slice(1));
}

/** Attributes that only React understands, and comments of JSX. */
function html(text: string): string {
	return text
		.replace(/^import\s(?:[^"';]*?\sfrom\s*)?["'][^"'\n]+["'];?[ \t]*$/gm, "")
		.replace(/(<[a-z][\w-]*\b[^<>]*?)\bclassName=/g, "$1class=")
		.replace(/\bstyle=\{\{([^{}]*)\}\}/g, (_all, body: string) => {
			const rules = [...body.matchAll(/["']?([\w-]+)["']?\s*:\s*(?:"([^"]*)"|'([^']*)'|(-?[\d.]+))/g)];
			const css = rules.map(([, name = "", double, single, number]) => {
				const value = double ?? single ?? (number === "0" || /opacity|weight|index|flex|height$/i.test(name) && !/^(max|min)?height$/i.test(name) ? number : `${number}px`);
				return `${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}: ${value}`;
			});
			return `style="${css.join("; ").replaceAll('"', "'")}"`;
		});
}

function tabs(text: string, group: string): string {
	return text
		.replace(/<Tabs\b([^>]*(?:\{[^{}]*\}[^>]*)*)>/g, (all, given: string) => {
			if (/\bvalues=/.test(given)) {
				return all;
			}
			const key = attributes(given)[group];
			return key ? `<Tabs syncKey="${key}">` : "<Tabs>";
		})
		.replace(/<TabItem\b([^>]*)>/g, (_all, given: string) => {
			const { label: name, value, icon: drawing } = attributes(given);
			return `<Tab label="${name ?? value ?? "Tab"}"${icon(drawing, (known) => ` icon="${known}"`)}>`;
		})
		.replace(/<\/TabItem>/g, "</Tab>");
}

/** Makes links to pages and files work from their new place. */
function relink(text: string, page: Page, context: Context): string {
	const fix = (url: string) => newLink(url, page, context);
	return text
		.replace(/(\]\(\s*<)([^>\n]*[\s()][^>\n]*)(?=>)/g, (_all, open: string, url: string) => open + fix(url).replaceAll(" ", "%20"))
		.replace(/(\]\(\s*<?)([^\s)<>]+)/g, (_all, open: string, url: string) => open + fix(url))
		.replace(/^(\s*\[[^\]^\n]+\]:\s*<?)([^\s<>]+)/gm, (_all, open: string, url: string) => open + fix(url))
		.replace(/(\b(?:href|src|image|to|dark|poster)=")([^"\n]+)(")/g, (_all, open: string, url: string, close: string) => open + fix(url) + close)
		.replace(/\uE102([^\uE102]+)\uE102/g, (_all, path: string) => snippet(path, page, context));
}

export function newLink(url: string, page: Page, context: Context): string {
	const { site, files, places, extra, notes } = context;
	if (/^([a-z][a-z\d+.-]*:|\/\/|#|\{)/i.test(url)) {
		return url;
	}
	const [, path = "", rest = ""] = /^([^?#]*)(.*)$/.exec(url) ?? [];
	const plain = decode(path);
	const here = join(site.pages, page.file);
	const self = places.get(here) ?? posix.join(site.place, page.file);
	const file = fileOf(plain, dirname(here), context);
	const target = file && (places.get(file) ?? pageBefore(plain, file, context));
	if (target) {
		const next = posix.relative(posix.dirname(self), target);
		return next === posix.normalize(plain) ? url : `${next.startsWith(".") ? "" : "./"}${next}${rest}`;
	}
	if (file === undefined) {
		const old = `/${plain.slice(1).replace(/(^|\/)index\.html$|\.html$/, "$1").replace(/\/$/, "")}/`.replace("//", "/");
		const next = context.addresses.get(old) ?? (plain.endsWith(".html") && byAddress(plain, files) ? old.replace(/\/$/, "") || "/" : undefined);
		return next ? `${next}${rest}` : url;
	}
	const isFile = existsSync(file) && statSync(file).isFile();
	const inPages = slashes(relative(site.pages, file));
	if (!inPages.startsWith("..") || !isFile) {
		const hasMoved = posix.dirname(self) !== posix.dirname(posix.join(site.place, page.file));
		return isFile && hasMoved ? `${posix.relative(posix.dirname(self), posix.join(site.place, inPages))}${rest}` : url;
	}
	const served = site.statics.map((dir) => slashes(relative(dir, file))).find((place) => !place.startsWith(".."));
	if (served) {
		return `/${served}${rest}`;
	}
	if (/\.(mdx?|[cm]?[jt]sx?|vue|astro)$/.test(file) || slashes(relative(site.root, file)).startsWith("..")) {
		notes.add("Links to files outside the docs need an address, such as one on GitHub", page.file);
		return url;
	}
	const place = `assets/${slashes(relative(site.root, file)).replace(/^(src\/)?assets\//, "")}`;
	extra.set(file, `content/${place}`);
	return `/${place}${rest}`;
}

/** The file that a link points to. Undefined for an address on the site. */
function fileOf(path: string, from: string, { site, places }: Context): string | undefined {
	if (path.startsWith("@site/")) {
		return join(site.root, path.slice(6));
	}
	const inSource = /^[~@]\/(.+)$/.exec(path)?.[1];
	if (inSource && existsSync(join(site.root, "src", inSource))) {
		return join(site.root, "src", inSource);
	}
	const isPage = /\.mdx?$/.test(path);
	if (path.startsWith("/") || path.startsWith("@")) {
		const inPages = join(site.pages, path);
		return isPage && places.has(inPages) ? inPages : undefined;
	}
	const file = resolve(from, path);
	const fromTop = resolve(site.pages, path);
	return isPage && !places.has(file) && site.dialect === "docusaurus" && places.has(fromTop) ? fromTop : file;
}

/** The page behind a link that ends in .html. */
function pageBefore(path: string, file: string, { site, files, places }: Context): string | undefined {
	const inPages = slashes(relative(site.pages, file));
	const page = /\.html$/.test(path) && !inPages.startsWith("..") ? byAddress(inPages, files) : undefined;
	return page && places.get(join(site.pages, page));
}

/** Code that comes from a file moves to `snippets/`, next to `content/`. */
function snippet(path: string, page: Page, { site, extra, notes, places }: Context): string {
	const file = path.startsWith("@") ? join(site.pages, path.replace(/^@\/?/, "")) : resolve(dirname(join(site.pages, page.file)), path);
	if (!existsSync(file)) {
		notes.add(`Could not find the code to insert here: ${path}`, page.file);
		return path;
	}
	if (relative(upwards(site.root).find((folder) => existsSync(join(folder, ".git"))) ?? site.root, realpathSync(file)).startsWith("..")) {
		notes.add(`Code from outside of the project was not copied: ${path}`, page.file);
		return path;
	}
	const place = slashes(relative(site.root, file)).replace(/^(\.\.\/)+/, "").replace(/^snippets\//, "");
	extra.set(file, `snippets/${place}`);
	const self = places.get(join(site.pages, page.file)) ?? posix.join(site.place, page.file);
	return posix.relative(posix.join("content", posix.dirname(self)), `snippets/${place}`);
}

function decode(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}
