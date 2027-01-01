import { BLOCK_TAGS, KNOWN, aside, attributes, badge, block, icon, label } from "./blocks";
import type { Notes, Page } from "./types";

type Props = Record<string, string>;

/** Names with a part in front, such as `Cards.Card` of Nextra. */
const SHORT = /(<\/?)(?:Cards|Tabs|FileTree|Tree|Steps|Color|Accordions)\.(?=[A-Z])/g;
const TONES: Record<string, string> = { default: "tip", warn: "warning", destructive: "danger", idea: "tip", note: "note" };
/** Boxes around content that say nothing to a reader. */
const AROUND = ["AccordionGroup", "Accordions", "Fragment", "Panel", "View", "Visibility", "ClientOnly", "Listing"];

const ASIDE_TAGS = ["Note", "Info", "Tip", "Warning", "Caution", "Danger"];

/** What each component of Mintlify, Nextra and Fumadocs becomes. Without lines between colons it is only what was inside. */
const BLOCKS: Record<string, (props: Props, inner: string[], given: string) => string[]> = {
	...Object.fromEntries(ASIDE_TAGS.map((name) => [name, (props: Props, inner: string[]) => block("", aside(tone(name, props), props.title), inner)])),
	Check: ({ title }, inner) => block("", aside("success", title), inner),
	Callout: ({ type, intent, title }, inner) => block("", aside(toned(type ?? intent), title), inner),
	Admonition: ({ type, title }, inner) => block("", aside(toned(type), title), inner),
	Accordion: ({ title }, inner, given) => block("", `details[${label(title ?? "More")}]${/\bdefaultOpen\b(?!=\{false)/.test(given) ? "{open}" : ""}`, inner),
	Expandable: ({ title }, inner, given) => block("", `details[${label(title ?? "More")}]${/\bdefaultOpen\b(?!=\{false)/.test(given) ? "{open}" : ""}`, inner),
	Card: ({ title, href, icon: drawing, description }, inner) => {
		const marks = [href && `href="${href}"`, icon(drawing, (name) => `icon=${name}`)].filter(Boolean).join(" ");
		return block("", `card[${label(title ?? href ?? "")}]${marks && `{${marks}}`}`, description && inner.length === 0 ? [description] : inner);
	},
	...Object.fromEntries(["Cards", "CardGroup", "Columns"].map((name) => [name, cards])),
	Column: (_, inner) => block("", "column", inner),
	Tile: ({ title, href, description }, inner) => {
		const image = /!\[[^\]]*\]\(([^\s)]+)|<img\b[^>]*\bsrc="([^"]+)"/.exec(inner.join("\n"));
		const marks = [href && `href="${href}"`, image && `image="${image[1] ?? image[2]}"`].filter(Boolean).join(" ");
		return block("", `card[${label(title ?? "")}]${marks && `{${marks}}`}`, description ? [description] : []);
	},
	Prompt: ({ description }, inner) => [`\`\`\`\`text title="${(description ?? "Prompt").replaceAll('"', "'")}"`, ...inner, "````", ""],
	Tabs: ({ groupId, storageKey }, inner) => {
		const key = groupId ?? storageKey;
		return block("", `tabs${key ? `{syncKey="${key}"}` : ""}`, inner);
	},
	Tab: ({ title, label: name, value, icon: drawing }, inner) => block("", `tab[${label(title ?? name ?? value ?? "Tab")}]${icon(drawing, (known) => `{icon=${known}}`)}`, inner),
	...Object.fromEntries(["CodeGroup", "RequestExample", "ResponseExample"].map((name) => [name, (_: Props, inner: string[]) => (codeBlocks(inner) > 1 ? block("", "code-group", inner) : inner)])),
	Step: ({ title }, inner) => (title ? ["", `${STEP} ${title}`, "", ...inner] : ["", ...inner]),
	Steps: (_, inner) => block("", "steps", inner),
	Frame: ({ caption }, inner) => captioned(inner, caption),
	ParamField: ({ path, query, body, header, ...props }, inner, given) => field({ name: path ?? query ?? body ?? header ?? "", ...props }, inner, given),
	ResponseField: field,
	Update: ({ label: name, description }, inner) => ["", `## ${name ?? description ?? ""}`, "", ...(name && description ? [`**${description}**`, ""] : []), ...inner],
	...Object.fromEntries(AROUND.map((name) => [name, (_: Props, inner: string[]) => inner])),
};
/** Stands for the marks of a heading until it is known how deep it is. */
const STEP = "\uE110";
const NAMES = Object.keys(BLOCKS);
/** Components that PancakeMD has under the same name, or that a line above replaces. */
const LEFT = /^(?:Field|VideoPlayer|Details|Icon|Badge)$/;

/** Turns the components of other tools into PancakeMD's own Markdown. */
export function otherTags(source: string, page: Page, notes: Notes): string {
	const short = source.replace(SHORT, "$1");
	let text = pictures(tree(named(colors(short))))
		.replace(/<(?:Tooltip)\b([^>]*)>([\s\S]*?)<\/Tooltip>/g, (_all, given: string, inner: string) => {
			const { tip, headline } = attributes(given);
			return tip || headline ? `<abbr title="${tip ?? headline}">${inner.trim()}</abbr>` : inner;
		})
		.replace(/<Icon\b([^>]*?)\/>/g, (_all, given: string) => {
			const props = attributes(given);
			return icon(props.icon ?? props.name, (name) => `:icon[${name}]`);
		})
		.replace(/<Badge\b([^>]*)>([^<]*)<\/Badge>/g, (_all, given: string, inner: string) => badge(given, inner))
		.replace(/<(Check|Cross)\b[^<>]*\/>/g, (_all, name: string) => (name === "Check" ? "✓" : "✗"))
		.replace(/^([ \t]*)<Snippet\b((?:[^>"'{}]|"[^"]*"|'[^']*'|\{[^{}]*\})*?)\/>/gm, (all, indent: string, given: string) => snippet(given)?.map((line) => indent + line).join("\n") ?? all)
		.replace(new RegExp(`<(${NAMES.join("|")})\\b((?:[^>"'{}]|"[^"]*"|'[^']*'|\\{[^{}]*\\})*?)\\s*/>`, "g"), "<$1$2></$1>");
	for (let before = ""; before !== text; ) {
		before = text;
		text = text.replace(BLOCK_TAGS(NAMES), (...found) => inLine(found) ?? blockOf(found as string[]));
	}
	for (const [, hugo, liquid] of text.replace(/`[^`\n]+`/g, "").matchAll(/\{\{[<%]\s*([\w./-]+)|\{%-?\s*(?!end)(\w+)/g)) {
		notes.add(`The tag ${hugo ? `{{< ${hugo} >}}` : `{% ${liquid} %}`} stands in the text as it was. Write it in Markdown, or make a component for it`, page.file);
	}
	for (const [, name = ""] of text.matchAll(/^[ \t]*<([A-Z][\w.]*)\b/gm)) {
		if (!LEFT.test(name)) {
			notes.add(`PancakeMD has no <${name}>. Write it in Markdown, or make your own in components/${name.split(".").at(-1)}.tsx`, page.file);
		}
	}
	return steps(text);
}

/** A step gets a heading one level below the one above all steps. */
function steps(text: string): string {
	let depth = 1;
	return text
		.split("\n")
		.map((line) => {
			depth = /^(#{1,6}) /.exec(line)?.[1]?.length ?? depth;
			return line.replace(STEP, "#".repeat(Math.min(depth + 1, 4)));
		})
		.join("\n");
}

/** Pictures on a line of their own, written in HTML. Two that take turns for the dark theme become one. */
function pictures(text: string): string {
	const figures = text.replace(/<figure>\s*(<img\b[^>]*>)\s*<figcaption>([\s\S]*?)<\/figcaption>\s*<\/figure>/g, (all, image: string, given: string) => {
		const caption = given.replace(/<\/?p>/g, "").trim();
		return /[<\n]/.test(caption) ? all : captioned([picture(image) ?? image], caption).join("\n");
	});
	return figures
		.replace(/^([ \t]*)(<img\b[^>]*>)\s*(<img\b[^>]*>)[ \t]*$/gm, (all, indent: string, one: string, two: string) => {
			const [light, dark] = [one, two].toSorted((a, b) => Number(DARK.test(a)) - Number(DARK.test(b)));
			const shown = light && dark && DARK.test(dark) && !DARK.test(light) ? picture(light, attributes(dark).src) : undefined;
			return shown ? indent + shown : all;
		})
		.replace(/^([ \t]*)(<img\b[^>]*>)[ \t]*$/gm, (all, indent: string, image: string) => {
			const made = picture(image);
			return made ? indent + made : all;
		});
}

const DARK = /\b(?:hidden dark:block|dark:block hidden|dark:inline)\b/;

function picture(tag: string, dark?: string): string | undefined {
	const { src, alt = "", width } = attributes(tag);
	if (!src || /[\s<>{]/.test(src) || /\bstyle=/.test(tag)) {
		return undefined;
	}
	const marks = [dark && `dark=${dark}`, width && /^\d+(%|px)?$/.test(width) && `width=${width.replace("px", "")}`].filter(Boolean);
	return `![${label(alt)}](${src})${marks.length > 0 ? `{${marks.join(" ")}}` : ""}`;
}

/** Puts a caption behind the picture, or below when there is something else. */
function captioned(lines: string[], caption: string | undefined): string[] {
	if (!caption) {
		return lines;
	}
	const [only = "", ...others] = lines.filter((line) => line.trim() !== "");
	const image = others.length === 0 ? /^(!\[[^\]]*\]\([^\s)]+)(\).*)$/.exec(only.trim()) : undefined;
	return image ? [`${image[1]} "${caption.replaceAll('"', "'")}"${image[2]}`] : [...lines, "", `*${caption}*`];
}

/** A file of Mintlify, or commands of a shell. */
function snippet(given: string): string[] | undefined {
	const { file, text } = attributes(given);
	if (file) {
		return [`::include{file="/snippets/${file}"}`];
	}
	const several = /\btext=\{\s*\[([^\]]*)\]/.exec(given)?.[1];
	const commands = several ? [...several.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g)].map(([, a, b, c]) => a ?? b ?? c ?? "") : text ? [text] : [];
	return commands.length > 0 ? ["```bash", ...commands, "```"] : undefined;
}

/** A box in a table or a heading, where a block of its own would break the line. */
function inLine(found: unknown[]): string | undefined {
	const [all = "", indent = "", name = "", given = "", inner = ""] = found as string[];
	const [at, text] = found.slice(-2) as [number, string];
	const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
	if (!/^\s*(?:\||#{1,6} )/.test(before) || all.includes("\n")) {
		return undefined;
	}
	if (!ASIDE_TAGS.includes(name) && name !== "Callout" && name !== "Check") {
		return indent + inner.trim();
	}
	const kind = name === "Check" ? "success" : tone(name, attributes(given)).replace("caution", "warning");
	return inner.trim() && `${indent}:badge[${label(inner)}]{tone=${/^(?:example|bug|details)$/.test(kind) ? "info" : kind}}`;
}

/** Some sites write `<Note type="warning">`. */
function tone(name: string, { type, intent }: Props): string {
	const own = type ?? intent;
	return own || name === "Callout" ? toned(own) : name.toLowerCase();
}

function blockOf([, indent = "", name = "", given = "", inner = ""]: string[]): string {
	const lines = inner.replace(/^\s*\n|\s+$/g, "").split("\n");
	const own = Math.min(...lines.slice(/^\s*\n/.test(inner) ? 0 : 1).filter((line) => line.trim() !== "").map((line) => line.length - line.trimStart().length));
	const body = lines.map((line, i) => (i === 0 && !/^\s*\n/.test(inner) ? line.trim() : line.slice(Number.isFinite(own) ? own : 0).trimEnd()));
	const made = BLOCKS[name]?.(attributes(given), body.every((line) => line === "") ? [] : body, given) ?? body;
	const shown = made.map((line) => (line === "" ? "" : indent + line)).join("\n").trimEnd();
	return name === "Step" || name === "Update" ? `${shown}\n` : shown;
}

function toned(type = "note"): string {
	const name = type.toLowerCase();
	return TONES[name] ?? (KNOWN.test(name) ? name : aside(name));
}

function cards({ cols, num }: Props, inner: string[]): string[] {
	if (inner.some((line) => /^:{3,}column$/.test(line))) {
		return block("", "columns", inner);
	}
	const count = Number(cols ?? num);
	return block("", `cards${count > 0 ? `{cols=${count}}` : ""}`, inner);
}

/** A list of colours with their names. */
function colors(text: string): string {
	return text.replace(/^([ \t]*)<Color\b[^>]*>([\s\S]*?)<\/Color>/gm, (all, indent: string, inner: string) => {
		const lines = [...inner.matchAll(/<(Row|Item)\b([^>]*)>/g)].flatMap(([, kind, given = ""]) => {
			const { name, title, value } = attributes(given);
			const shown = /#[\da-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\([^)]*\)/i.exec(value ?? given)?.[0];
			return kind === "Row" ? (title ? [`- **${title}**`] : []) : shown ? [`- ${name ? `${name} ` : ""}:color[${shown}]`] : [];
		});
		return lines.length > 0 ? lines.map((line) => indent + line).join("\n") : all;
	});
}

function codeBlocks(lines: string[]): number {
	return lines.filter((line) => /^\s*\uE100\d+\uE101\s*$/.test(line)).length;
}

function field({ name, type, default: preset }: Props, inner: string[], given: string): string[] {
	const marks = ["required", "deprecated"].filter((mark) => new RegExp(`\\b${mark}\\b(?!=\\{false)`).test(given.replace(/"[^"]*"/g, '""')));
	const props = [`name="${name ?? ""}"`, type && `type="${type}"`, preset && `default="${preset}"`, ...marks].filter(Boolean);
	return [`<Field ${props.join(" ")}>`, "", ...inner, "", "</Field>", ""];
}

/** Nextra and Fumadocs write the names of tabs in a list on the group. */
function named(text: string): string {
	return text.replace(/<Tabs\b((?:[^>"'{}]|"[^"]*"|'[^']*'|\{[^{}]*\})*)>([\s\S]*?)<\/Tabs>/g, (all, given: string, inner: string) => {
		const names = [...(/\bitems=\{\s*\[([^\]]*)\]/.exec(given)?.[1] ?? "").matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g)].map(([, a, b, c]) => a ?? b ?? c ?? "");
		if (names.length === 0) {
			return all;
		}
		let next = 0;
		const tabs = inner.replace(/<Tab\b([^>]*)>/g, (tag, own: string) => {
			const name = names[next++];
			return /\b(?:title|label|value)=/.test(own) || name === undefined ? tag : `<Tab title="${name}"${own}>`;
		});
		return `<Tabs${given.replace(/\bitems=\{[^{}]*\}/, "").trimEnd()}>${tabs}</Tabs>`;
	});
}

/** A tree of files becomes a list. */
function tree(text: string): string {
	return text.replace(/^([ \t]*)<(FileTree|Files|Tree)\b[^>]*>([\s\S]*?)<\/\2>/gm, (_all, indent: string, _name, inner: string) => {
		const lines: string[] = [];
		let depth = 0;
		for (const [, close, kind, given = "", isEmpty] of inner.matchAll(/<(\/?)(Folder|File)\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)) {
			if (close) {
				depth -= kind === "Folder" ? 1 : 0;
				continue;
			}
			const name = attributes(given).name ?? "";
			const shown = /\s/.test(name) ? `\`${name}\`` : name.replace(/([*_[\]])/g, "\\$1");
			lines.push(`${"  ".repeat(depth)}- ${shown}${kind === "Folder" && !name.endsWith("/") ? "/" : ""}`);
			depth += kind === "Folder" && !isEmpty ? 1 : 0;
		}
		return block("", "files", lines).slice(0, -1).map((line) => indent + line).join("\n");
	});
}

/** What these tools write behind the language of a code block: `js one.js {1} lines`, or `js filename="one.js" copy`. */
export function otherInfo(info: string): string {
	const [, lang = "", rest = ""] = /^\s*([\w+#.-]*)(.*)$/.exec(info) ?? [];
	const title = /\b(?:title|filename|name)=(?:"([^"]*)"|'([^']*)')/.exec(rest);
	const marked = /(?:(?<!focus=)\{([\d,\s-]+)\})/.exec(rest)?.[1]?.replaceAll(/\s/g, "") ?? /\bhl_lines=\[([^\]]*)\]/i.exec(rest)?.[1]?.replaceAll(/["'\s]/g, "");
	const file = /\bfile="[^"]*"/.exec(rest)?.[0];
	const start = /\bstartLine=\{?(\d+)/.exec(rest)?.[1];
	const plain = rest
		.replace(/[\w-]+=(?:"[^"]*"|'[^']*'|\{[^}]*\}|\S+)|\{[^}]*\}|\/[^/\n]+\/|"[^"]*"/g, " ")
		.replace(/(?<!\S)(?:copy|wrap|lines|expandable|showLineNumbers|lineNumbers|nocopy|ignore|noWrap|twoslash)(?!\S)/g, " ")
		.trim();
	const isRust = lang === "rust" && plain.startsWith(",");
	const name = title?.[1] ?? title?.[2] ?? (isRust ? "" : plain.replace(/^,\S*/, "").trim());
	const numbers = /\blinenos=(?!false)/.test(rest) || /(?<!\S)(?:lines|showLineNumbers|lineNumbers)(?!=\{?false)/.test(rest);
	return [lang, file, name && `title="${name.replaceAll('"', "'").replaceAll("`", "")}"`, marked && `{${marked}}`, numbers && "showLineNumbers", start && `startLine=${start}`].filter(Boolean).join(" ");
}
