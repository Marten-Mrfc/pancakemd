import type { Category, HeadTag, LanguageLink, Page, SiteInfo } from "../types";

const NOT_FOUND = "/404/";
const HEAD_TAGS = new Set(["link", "meta", "script"]);
const ABSOLUTE = /^(?:[a-z][a-z\d+.-]*:)?\/\//i;

export interface PageMetadata {
	title: string;
	description?: string;
	/** Full address of the page that search engines should show. Only when the site has an address. */
	canonical?: string;
	/** Full address of the picture for links in chats and on social media. */
	image?: string;
	imageAlt?: string;
	noindex: boolean;
	/** Facts for search engines, as schema.org objects. */
	structured: object[];
}

export interface MetaAuthor {
	name: string;
	url?: string;
}

/** Everything the head says about a page. `seoTitle`, `seoDescription`, `description`, `image`, `canonical` and `noindex` in frontmatter win. */
export function pageMetadata(page: Page, site: SiteInfo, categories: Category[] = [], authors: MetaAuthor[] = []): PageMetadata {
	const own = page.frontmatter;
	const isHome = page.route === "/";
	const noindex = !site.searchEngines || page.route === NOT_FOUND || page.draft || own.noindex === true;
	const about = page.description ?? (isHome ? site.description : undefined) ?? page.excerpt;
	const description = text(own.seoDescription) ?? text(about) ?? `${page.title}. ${site.description || site.title}`;
	const canonical = noindex ? undefined : fullAddress(canonicalPath(page, site), site);
	const picture = text(own.image);
	const image = fullAddress(picture ? contentPath(picture, page.source, site.base) : (page.card ?? site.socialImage), site);
	return {
		title: text(own.seoTitle) ?? (isHome ? site.title : `${page.title} | ${site.title}`),
		description,
		canonical,
		image,
		imageAlt: picture ? page.title : site.title,
		noindex,
		structured: canonical ? structured(page, site, categories, canonical, { description, image, authors }) : [],
	};
}

/** Address of the page that this one is a copy of, or of the page itself. */
export function canonicalPath(page: Page, site: SiteInfo): string {
	const own = text(page.frontmatter.canonical);
	return own ? pageAddress(contentPath(own, page.source, site.base)) : (page.canonical ?? `${site.base}${page.route.slice(1)}`);
}

/** The same page in every language it is translated to, as [language, address]. Search engines need full addresses. */
export function translations(page: Page, site: SiteInfo, languages: LanguageLink[]): [string, string][] {
	const translated = languages.filter((language) => language.translated && language.exists);
	const isCopy = canonicalPath(page, site) !== `${site.base}${page.route.slice(1)}`;
	if (!site.origin || translated.length < 2 || isCopy || page.route === NOT_FOUND || !site.searchEngines || page.frontmatter.noindex === true) {
		return [];
	}
	const links = translated.map(({ code, href }): [string, string] => [code, `${site.origin}${href}`]);
	const [main] = languages;
	return main?.translated ? [...links, ["x-default", `${site.origin}${main.href}`]] : links;
}

/** Tags from `head` in the config and in the frontmatter of a page, as [name, attributes]. */
export function extraTags(page: Page, site: SiteInfo): [string, HeadTag[string]][] {
	const own = page.frontmatter.head;
	const tags = [...site.head, ...(Array.isArray(own) ? (own as HeadTag[]) : [])];
	return tags.flatMap((tag) => (tag && typeof tag === "object" ? Object.entries(tag) : [])).filter(([name]) => HEAD_TAGS.has(name));
}

interface Facts {
	description?: string;
	image?: string;
	authors: MetaAuthor[];
}

function structured(page: Page, site: SiteInfo, categories: Category[], url: string, { description, image, authors }: Facts): object[] {
	const root = `${site.origin}${site.base}`;
	const website = { "@type": "WebSite", name: site.title, url: root };
	if (page.route === "/") {
		return [{ "@context": "https://schema.org", ...website, description, inLanguage: site.language.code }];
	}
	const category = categories.find(({ id, href }) => id === page.category && href === `${site.base}${id}/`);
	const trail = [{ title: site.title, href: site.base }, ...(category ? [category] : [])]
		.map(({ title, href }) => ({ name: title, item: `${site.origin}${href}` }))
		.filter(({ item }) => item !== url);
	const crumbs = [...trail, { name: page.title, item: url }];
	return [
		{
			"@context": "https://schema.org",
			"@type": page.post ? "BlogPosting" : "TechArticle",
			headline: page.title,
			description,
			url,
			image: page.post ? image : undefined,
			author: authors.length > 0 ? authors.map(({ name, url }) => ({ "@type": "Person", name, url: fullAddress(url, site) })) : undefined,
			inLanguage: site.language.code,
			datePublished: text(page.frontmatter.date),
			dateModified: page.lastUpdated ? new Date(page.lastUpdated).toISOString() : undefined,
			isPartOf: website,
		},
		{
			"@context": "https://schema.org",
			"@type": "BreadcrumbList",
			itemListElement: crumbs.map((crumb, i) => ({ "@type": "ListItem", position: i + 1, ...crumb })),
		},
	];
}

/** Lets a page be named by its file, like in a link: "../02-setup.md" is "/setup/". */
function pageAddress(path: string): string {
	if (ABSOLUTE.test(path) || !/\.mdx?$/.test(path)) {
		return path;
	}
	const parts = path.replace(/\.mdx?$/, "").split("/");
	return `${parts.map((part) => part.replace(/^\d{1,3}[-_. ]+(?=\D)/, "")).join("/").replace(/\/index$/, "")}/`;
}

function text(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function fullAddress(path: string | undefined, site: SiteInfo): string | undefined {
	if (!path || ABSOLUTE.test(path)) {
		return path;
	}
	return site.origin ? `${site.origin}${path}` : undefined;
}

/** Turns a path as written in a page into the address on the site. */
function contentPath(path: string, source: string, base: string): string {
	if (ABSOLUTE.test(path)) {
		return path;
	}
	const { pathname } = new URL(path, `http://x/${source}`);
	const rooted = path.startsWith(base) ? pathname.slice(base.length) : pathname.slice(1);
	return `${base}${rooted.replace(/^public\//, "")}`;
}
