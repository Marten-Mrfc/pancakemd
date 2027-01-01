import { color } from "../log";

/** Breaks a text between words, each line no longer than the width. */
export function lines(text: string, width: number): string[] {
	const found = [""];
	for (const word of text.split(" ")) {
		const line = found.at(-1) as string;
		if (line && Bun.stringWidth(line) + 1 + Bun.stringWidth(word) > width) {
			found.push(word);
		} else {
			found[found.length - 1] = line ? `${line} ${word}` : word;
		}
	}
	return found;
}

/** Files below each other as in a file manager. Those in `isNew` get a plus in front. */
export function tree(files: string[], isNew: (file: string) => boolean = () => true): string[] {
	const seen = new Set<string>();
	return files.flatMap((file) => {
		const parts = file.split("/");
		return parts.flatMap((part, depth) => {
			const path = parts.slice(0, depth + 1).join("/");
			if (seen.has(path)) {
				return [];
			}
			seen.add(path);
			const isFile = depth === parts.length - 1;
			const mark = isFile && isNew(file) ? color.green("+ ") : "  ";
			const name = isFile ? part : color.dim(`${part}/`);
			return [`${mark}${"  ".repeat(depth)}${isFile && isNew(file) ? color.green(part) : name}`];
		});
	});
}

/** How a page of Markdown is built up, drawn with what a terminal has. */
export function sketch(markdown: string, width: number): string[] {
	const [, front = "", body = ""] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(markdown) ?? [];
	const field = (name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(front)?.[1];
	const about = field("description");
	const drawn = [color.bold(field("title") ?? ""), ...(about ? lines(about, width).map(color.dim) : []), ""];
	let isCode = false;
	for (const line of body.trim().split("\n")) {
		const text = line.trim();
		if (text.startsWith("```")) {
			isCode = !isCode;
			continue;
		}
		if (isCode) {
			drawn.push(`  ${color.accent(line.trimEnd())}`);
			continue;
		}
		const box = /^:::[\w-]+(?:\[(.+)\])?/.exec(text);
		if (box?.[1]) {
			drawn.push(color.bold(box[1]));
		} else if (/^#+ /.test(text)) {
			drawn.push(color.bold(text.replace(/^#+ /, "")));
		} else if (text && !text.startsWith("<") && !text.startsWith(":::")) {
			const indent = /^\s*(?:- |\d+\. )?/.exec(line)?.[0].length ?? 0;
			const [first = "", ...rest] = lines(text.replaceAll("`", ""), width - line.search(/\S/));
			drawn.push(line.slice(0, line.search(/\S/)) + first, ...rest.map((more) => " ".repeat(indent) + more));
		} else if (!text && drawn.at(-1) !== "") {
			drawn.push("");
		}
	}
	return drawn;
}
