import { extname, posix } from "node:path";
import { pancakemdSlug } from "./anchors";
import { titleOf } from "./frontmatter";
import { type Notes, type OldSite, type Page, list, record, text } from "./types";

/** Where a page was, and where it is now. */
export type Move = (page: Page, oldAddress: string) => void;

const DATED = /^(.*?)(\d{4})[-/](\d{1,2})[-/](\d{1,2})[-/]?(.*?)(?:\/index)?\.mdx?$/;

/** Posts of Docusaurus: `2021-08-26-lamps.md` or `2021/08-26-lamps/index.md` becomes `lamps.md` with a date. */
export function docusaurusPosts(pages: Page[], { place }: OldSite, renames: Map<string, string>, moved: Move, notes: Notes): void {
	const taken = new Set<string>();
	for (const page of pages) {
		const { file, fields, changes } = page;
		const [, folder = "", year, month = "", day = "", rest = ""] = DATED.exec(file) ?? [];
		const inName = year && `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
		const plain = file.replace(/(\/index)?\.mdx?$/, "");
		const slug = text(fields.slug);
		const date = dayOf(fields.date) ?? inName;
		const name = posix.basename(slug ?? (inName ? rest : plain)) || (date ?? "post");
		const end = extname(file);
		const next = taken.has(name) ? `${date}-${name}${end}` : `${name}${end}`;
		taken.add(name);
		if (next !== file) {
			renames.set(file, next);
		}
		if (!date) {
			notes.add("Posts without a date are left out of the list of posts", file);
		} else if (date !== fields.date) {
			changes.date = date;
		}
		const path = slug ?? (inName ? posix.join(folder, inName.replaceAll("-", "/"), rest) : plain);
		moved(page, `/${posix.join(place, path)}/`);
		plainLists(page);
		for (const field of ["title", "url", "image_url", "imageURL"]) {
			forget(page, `author_${field}`);
		}
		page.body = page.body.replace(/^(?:<!--\s*truncate\s*-->|\{\/\*\s*truncate\s*\*\/\})[ \t]*$/gm, "<!-- truncate -->");
	}
}

/** Posts of Material for MkDocs stay where they are, under `blog/posts/`. */
export function materialPosts(pages: Page[], { blog }: OldSite, moved: Move): Page[] {
	if (!blog) {
		return [];
	}
	const posts = pages.filter(({ file }) => file.startsWith(posix.join(blog.folder, blog.posts, "/")));
	for (const page of posts) {
		const { fields, changes } = page;
		const date = dayOf(fields.date) ?? dayOf(record(fields.date).created);
		if (date !== fields.date) {
			changes.date = date;
		}
		const tags = [...list(fields.categories), ...list(fields.tags)];
		if (tags.length > 0) {
			forget(page, "categories");
			changes.tags = [...new Set(tags)];
		}
		for (const field of ["links", "pin", "readtime", "slug"]) {
			forget(page, field);
		}
		const slug = text(fields.slug) ?? pancakemdSlug(titleOf(page) ?? "");
		if (date && slug && blog.isDefaultAddress) {
			moved(page, `/${posix.join(blog.folder, date.replaceAll("-", "/"), slug)}/`);
		}
		page.body = page.body.replace(/^<!--\s*more\s*-->[ \t]*$/gm, "<!-- truncate -->");
	}
	const front = pages.find(({ file }) => file === posix.join(blog.folder, "index.md"));
	if (front && posts.length > 0) {
		front.body = `${front.body.trimEnd()}\n\n::posts\n`;
	}
	return posts;
}

/** `authors.yml` of both tools, as `content/data/authors.yml`. */
export function readAuthors(source: string): Record<string, Record<string, unknown>> {
	const given = record(Bun.YAML.parse(source));
	const authors = Object.values(record(given.authors)).some((entry) => record(entry).name) ? record(given.authors) : given;
	return Object.fromEntries(
		Object.entries(authors).flatMap(([key, value]) => {
			const { name, title, description, url, avatar, image_url: image = avatar, socials } = record(value);
			const known: [string, unknown][] = Object.entries({ name, title: title ?? description, url, image }).flatMap(([field, entry]) => (text(entry) ? [[field, String(entry)]] : []));
			if (Object.keys(record(socials)).length > 0) {
				known.push(["socials", socials]);
			}
			return known.length > 0 ? [[key, Object.fromEntries(known)]] : [];
		}),
	);
}

export function writeAuthors(authors: Record<string, Record<string, unknown>>): string {
	const entries = Object.entries(authors).map(([key, fields]) => {
		const lines = Object.entries(fields).map(([field, value]) => `  ${field}: ${JSON.stringify(value)}`);
		return [`${/^[\w-]+$/.test(key) ? key : JSON.stringify(key)}:`, ...lines].join("\n");
	});
	return `${entries.join("\n")}\n`;
}

/** Authors and tags that are written out as objects become names. */
function plainLists({ fields, changes }: Page): void {
	const authors = [fields.authors ?? []].flat();
	if (authors.some((entry) => typeof entry === "object")) {
		changes.authors = authors.map((entry) => (typeof entry === "string" ? entry : (text(record(entry).key) ?? record(entry).name)));
	}
	const tags = list(fields.tags);
	if (tags.some((entry) => typeof entry === "object")) {
		changes.tags = tags.map((entry) => (typeof entry === "string" ? entry : record(entry).label));
	}
}

function dayOf(value: unknown): string | undefined {
	const written = value instanceof Date ? value.toISOString() : String(value ?? "");
	return /^\d{4}-\d{2}-\d{2}/.exec(written)?.[0];
}

function forget({ fields, changes }: Page, name: string): void {
	if (fields[name] !== undefined) {
		changes[name] = undefined;
	}
}
