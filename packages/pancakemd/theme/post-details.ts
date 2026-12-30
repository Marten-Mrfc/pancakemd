import type { RenderContext } from "pancakemd";
import { slugify } from "./html";

export interface Author {
	name: string;
	/** As written on the page. */
	key?: string;
	/** Such as "Maintainer". */
	title?: string;
	url?: string;
	/** Address of a square picture. */
	image?: string;
	/** Profiles by site, such as `github: ada` or `website: https://…`. */
	socials?: Record<string, string>;
}

const PROFILES: Record<string, [label: string, start: string]> = {
	github: ["GitHub", "https://github.com/"],
	x: ["X", "https://x.com/"],
	linkedin: ["LinkedIn", "https://www.linkedin.com/in/"],
	bluesky: ["Bluesky", "https://bsky.app/profile/"],
};

/** The links of an author: a full address, or a name at one of the sites that are known. */
export function socialsOf({ socials = {} }: Author): { label: string; href: string }[] {
	return Object.entries(socials).flatMap(([site, value]) => {
		const [label, start] = PROFILES[site.toLowerCase()] ?? [site.charAt(0).toUpperCase() + site.slice(1), ""];
		const text = String(value);
		const href = /^(https?:|mailto:)/.test(text) ? text : start && `${start}${text.replace(/^@/, "")}`;
		return href ? [{ label, href }] : [];
	});
}

/** The label of a tag from `content/data/tags.yml`, or the tag as written. */
export function tagLabel(tag: string, { data }: RenderContext): string {
	const known = Object.entries((data.tags ?? {}) as Record<string, { label?: string } | undefined>);
	return known.find(([name]) => slugify(name) === slugify(tag))?.[1]?.label ?? tag;
}

const formats = new Map<string, Intl.DateTimeFormat>();

/** The month and day, for a list under a year. */
export function shortDate(value: string, language: string): string {
	const key = `short ${language}`;
	const format = formats.get(key) ?? new Intl.DateTimeFormat(language, { month: "short", day: "numeric", timeZone: "UTC" });
	formats.set(key, format);
	return format.format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

/** The day in the language of the page, such as "21 December 2026". Undefined for something else than a date. */
export function longDate(value: unknown, language: string): string | undefined {
	const date = new Date(`${String(value ?? "").slice(0, 10)}T00:00:00Z`);
	if (Number.isNaN(date.getTime())) {
		return undefined;
	}
	const format = formats.get(language) ?? new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" });
	formats.set(language, format);
	return format.format(date);
}

/** Names, objects with a name, or keys of `content/data/authors.yml`, with commas between them or as a list. */
export function authorsOf(value: unknown, { data, site }: RenderContext): Author[] {
	const known = (data.authors ?? {}) as Record<string, Author | undefined>;
	const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : value ? [value] : [];
	const people = list.flatMap((item): Author[] => {
		if (typeof item === "string") {
			const key = item.trim();
			return key ? [{ name: key, ...known[key], key }] : [];
		}
		return typeof item?.name === "string" ? [{ ...item, key: item.name }] : [];
	});
	return people.map((person) => ({ ...person, image: person.image && withBase(person.image, site.base) }));
}

/** Data files name a picture from the content folder, such as `/images/ada.png`. */
function withBase(path: string, base: string): string {
	return /^\/(?!\/)/.test(path) && !path.startsWith(base) ? `${base}${path.slice(1)}` : path;
}
