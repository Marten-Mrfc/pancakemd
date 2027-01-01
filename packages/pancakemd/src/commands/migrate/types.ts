export type Dialect = "docusaurus" | "vitepress" | "starlight" | "mkdocs" | "other";

/** One entry of the old sidebar. */
export interface NavItem {
	label?: string;
	/** Page as a path in the old folder of pages, such as "guide/install.md". */
	file?: string;
	/** Address on another site. */
	href?: string;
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
	/** More files for the new project, by their path there. */
	files?: Map<string, string>;
	/** Pages that were read already, because PancakeMD's own reader knows the tool. */
	given?: GivenPages;
}

export interface GivenPages {
	pages: Page[];
	/** Files that are no page. */
	others: string[];
	/** New paths of pages and files that need another one. */
	renames: Map<string, string>;
	/** Where pages were on the old site. */
	addresses: Map<string, string>;
	/** Texts that pages take in, which are no pages themselves. */
	parts: Set<string>;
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

/** A link for the header, with the name of a well-known site as it is written. */
export function link(label: unknown, href: unknown): { label: string; href: string }[] {
	const url = text(href);
	if (!url || !/^https?:/.test(url)) {
		return [];
	}
	const name = text(label) ?? URL.parse(url)?.hostname ?? url;
	return [{ label: ICONS.test(name) ? (NAMES[name.toLowerCase()] ?? name.charAt(0).toUpperCase() + name.slice(1)) : name, href: url }];
}

const NAMES: Record<string, string> = { github: "GitHub", gitlab: "GitLab", youtube: "YouTube", npm: "npm", linkedin: "LinkedIn" };

const ICONS = /^(github|gitlab|discord|slack|youtube|npm|mastodon|bluesky|linkedin|x|twitter)$/i;
