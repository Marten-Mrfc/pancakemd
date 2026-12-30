export type Dialect = "docusaurus" | "vitepress" | "starlight" | "mkdocs";

/** One entry of the old sidebar. */
export interface NavItem {
	label?: string;
	/** Page as a path in the old folder of pages, such as "guide/install.md". */
	file?: string;
	items?: NavItem[];
	/** Folder whose pages the old tool listed by itself. */
	auto?: string;
}

export interface OldSite {
	dialect: Dialect;
	name: string;
	/** Folder of the project. */
	root: string;
	/** Folder with the pages. */
	pages: string;
	/** Folder inside content that keeps the old addresses, such as "docs", or "". */
	place: string;
	/** Folders whose files were served from the root of the site. */
	statics: string[];
	config: Record<string, unknown>;
	/** Finds the sidebar once the pages are known. */
	nav: (pages: Page[]) => NavItem[];
	/** Folders where snippets are looked up. */
	snippets: string[];
	/** Whether the pages are posts, or belong to another folder of pages in another language. */
	kind?: "blog" | "translation";
	/** More folders with pages: a blog, a second set of docs or a translation. */
	more?: OldSite[];
	/** Folders inside `pages` that hold a translation of the other pages. */
	translations?: string[];
	/** The blog of Material for MkDocs, which lies between the other pages. */
	blog?: { folder: string; posts: string; isDefaultAddress: boolean };
	/** File that describes the authors of the blog. */
	authors?: string;
	/** Whether headings had the same ids as in PancakeMD. */
	hasOwnSlugs?: boolean;
}

export interface Page {
	/** Path in the old folder of pages. */
	file: string;
	fields: Record<string, unknown>;
	body: string;
	/** Frontmatter to write; undefined removes a field. */
	changes: Record<string, unknown>;
	/** Frontmatter lines as written. */
	head: string;
}

/** Collects what a person has to look at, with the pages it is about. */
export class Notes {
	readonly all = new Map<string, Set<string>>();

	add(text: string, file?: string): void {
		const files = this.all.get(text) ?? new Set();
		if (file) {
			files.add(file);
		}
		this.all.set(text, files);
	}
}

/** Tags for the head: `["meta", { … }]` in VitePress, `{ tag, attrs }` in Starlight, `{ tagName, attributes }` in Docusaurus. */
export function headTags(value: unknown): Record<string, Record<string, unknown>>[] {
	return list(value).flatMap((entry) => {
		const { tag, tagName, attrs, attributes } = record(entry);
		const [name, given, content] = Array.isArray(entry) ? entry : [tag ?? tagName, attrs ?? attributes, record(entry).content ?? record(entry).innerHTML];
		return typeof name === "string" && !content && Object.keys(record(given)).length > 0 ? [{ [name]: record(given) }] : [];
	});
}

export function text(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

export function record(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function list(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}
