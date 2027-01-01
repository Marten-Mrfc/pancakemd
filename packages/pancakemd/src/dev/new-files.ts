import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, parse, relative } from "node:path";
import type { ResolvedConfig } from "../config";
import { slashes } from "../paths";
import { isOurs, yamlText } from "./page-text";

const PICTURE = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg"]);
/** What a browser calls a picture that was copied. */
const NAMELESS = /^(?:image|img|unknown|screenshot|blob)?$/i;
const PART = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;
const NUMBER = /^\d{1,3}[-_. ]+(?=\D)/;
/** Bytes. A larger one is a mistake more often than a picture for a page. */
const LARGEST = 30_000_000;

/** The file, from the content folder, that would be the page with an address. Undefined when it cannot be one. */
export function fileFor(path: string, { base, content, versions }: ResolvedConfig): string | undefined {
	if (!path.startsWith(base)) {
		return undefined;
	}
	const parts = path.slice(base.length).replace(/\/$/, "").replace(/\.(?:mdx?|html)$/, "").split("/");
	const isOther = versions.some((version) => version.path && version.path === parts[0]);
	if (isOther || /\.[a-z]\w{1,4}$/i.test(parts.at(-1) ?? "") || !parts.every((part) => PART.test(part))) {
		return undefined;
	}
	const folders = parts.slice(0, -1).reduce((folder, part) => join(folder, folderNamed(part, join(content, folder))), "");
	const file = join(folders, `${parts.at(-1)}.md`);
	return existsSync(join(content, file)) ? undefined : slashes(file);
}

/** The folder that gives an address this part, which can have a number in front. */
function folderNamed(part: string, parent: string): string {
	const names = existsSync(parent) ? readdirSync(parent) : [];
	return names.find((name) => name.replace(NUMBER, "") === part && statSync(join(parent, name)).isDirectory()) ?? part;
}

/** Makes an empty page for an address. Says which file it is. */
export function newPage(path: string, title: string, config: ResolvedConfig): string | undefined {
	const file = fileFor(path, config);
	if (!file) {
		return undefined;
	}
	const name = parse(file).name.replaceAll(/[-_]+/g, " ");
	const text = title.replace(/\s+/g, " ").trim() || name.charAt(0).toUpperCase() + name.slice(1);
	mkdirSync(dirname(join(config.content, file)), { recursive: true });
	writeFileSync(join(config.content, file), `---\ntitle: ${yamlText(text)}\n---\n\nWrite here.\n`, { flag: "wx" });
	return file;
}

/**
 * Keeps a picture that somebody put in a page, in the folder with pictures of the site or else beside the page. Gives
 * the address to write in the page.
 */
export function newPicture(page: string, name: string, bytes: Uint8Array, config: ResolvedConfig): string | undefined {
	const given = parse(basename(name.replaceAll("\\", "/")));
	const ending = given.ext.toLowerCase();
	if (!isOurs(page, config) || !PICTURE.has(ending) || bytes.length === 0 || bytes.length > LARGEST) {
		return undefined;
	}
	const shared = join(config.content, "images");
	const folder = existsSync(shared) ? shared : join(dirname(page), "images");
	const clean = given.name.normalize("NFC").toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, "-").replaceAll(/^-|-$/g, "");
	const start = NAMELESS.test(clean) ? parse(page).name.replace(NUMBER, "") : clean;
	const isFree = (candidate: string) => !existsSync(join(folder, candidate + ending));
	let free = start;
	for (let count = 2; !isFree(free); count++) {
		free = `${start}-${count}`;
	}
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, free + ending), bytes, { flag: "wx" });
	const path = slashes(relative(dirname(page), join(folder, free + ending)));
	return path.startsWith("../") ? path : `./${path}`;
}
