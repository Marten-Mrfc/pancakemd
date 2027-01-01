import { nearest } from "./suggest";

/** The names inside an option. A list has the same names in each item. */
export interface Shape {
	names: string[];
	required?: string[];
	inside?: Record<string, Shape>;
}

export interface Misfit {
	/** Such as "links[0]". */
	path: string;
	/** The name that is not known, or that is missing. */
	name: string;
	isMissing: boolean;
	hint?: string;
}

const link: Shape = { names: ["label", "href", "icon"], required: ["label", "href"] };
const entry: Shape = { names: ["label", "href", "items", "icon", "badge", "collapsed"], required: ["label"] };
entry.inside = { items: entry };

const headerLink: Shape = { names: ["label", "href", "icon", "items"], required: ["label"], inside: { items: link } };

/** Options that hold objects with names of their own. */
export const SHAPES: Record<string, Shape> = {
	links: headerLink,
	footer: { names: ["text", "columns"], inside: { columns: { names: ["title", "links"], required: ["title", "links"], inside: { links: link } } } },
	announcement: { names: ["text", "href"], required: ["text"] },
	assistants: { names: ["label", "href"], required: ["label", "href"] },
	logo: { names: ["light", "dark", "replacesTitle"], required: ["light", "dark"] },
	languages: { names: ["code", "label", "dir", "title", "description"], required: ["code"] },
	versions: { names: ["label", "ref", "path", "content", "href"], required: ["label"] },
	code: { names: ["light", "dark", "links", "run"] },
	covers: { names: ["files", "match", "types"], required: ["files"] },
	writing: { names: ["words", "sentence"] },
	aiCrawlers: { names: ["training", "search", "assistants", "bots"] },
	webmcp: { names: ["originTrial"], required: ["originTrial"] },
	analytics: { names: ["service", "id", "server"], required: ["service", "id"] },
	comments: { names: ["repo", "repoId", "category", "categoryId", "everywhere"], required: ["repo", "repoId", "category", "categoryId"] },
	cloudflare: { names: ["name", "domain", "search", "mcp", "feedback"] },
	browserAi: { names: ["summary", "ask"] },
	api: { names: ["console", "samples"] },
	search: { names: ["synonyms", "report"] },
	math: { names: ["macros"] },
	nav: entry,
};

/** Names that other tools use for the same thing. */
const MEANT: Record<string, string[]> = {
	href: ["url", "link", "to", "src", "address"],
	label: ["name", "title", "text"],
	title: ["label", "name", "text"],
	text: ["label", "title", "message", "content"],
	items: ["children", "pages", "links"],
	links: ["items"],
	code: ["lang", "locale", "language", "id"],
	ref: ["tag", "branch", "commit"],
	macros: ["commands"],
};

/** Names that an option does not know, and those it misses. */
export function misfits(value: unknown, shape: Shape, path: string): Misfit[] {
	if (Array.isArray(value)) {
		return value.flatMap((item, i) => misfits(item, shape, `${path}[${i}]`));
	}
	if (typeof value !== "object" || value === null) {
		return [];
	}
	const given = Object.keys(value);
	const open = shape.names.filter((name) => !given.includes(name));
	const unknown = given.filter((name) => !shape.names.includes(name));
	const guesses = new Map(unknown.map((name) => [name, open.find((known) => MEANT[known]?.includes(name)) ?? nearest(name, open)]));
	const meant = new Set(guesses.values());
	const missing = (shape.required ?? []).filter((name) => open.includes(name) && !meant.has(name));
	return [
		...unknown.map((name): Misfit => {
			const known = guesses.get(name);
			return { path, name, isMissing: false, hint: known ? `Did you mean ${known}?` : `It takes ${shape.names.join(", ")}` };
		}),
		...missing.map((name): Misfit => ({ path, name, isMissing: true })),
		...Object.entries(shape.inside ?? {}).flatMap(([name, inner]) => misfits((value as Record<string, unknown>)[name], inner, `${path}.${name}`)),
	];
}
