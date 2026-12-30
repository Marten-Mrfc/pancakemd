import type { en } from "./en";

type Entry = keyof typeof en;
type Plural = Entry extends infer E ? (E extends `${infer Name}.other` ? Name : never) : never;

/** A key of the theme's own texts, or one that the site added under `text` in its config. */
export type TextKey = Entry | Plural | (string & {});
export type Texts = Record<string, string>;
export type Translate = (key: TextKey, values?: Record<string, string | number>) => string;

/** Looks up interface text. With a `count`, "blocks" finds "blocks.one" or "blocks.other", whichever the language needs. */
export function translator(texts: Texts, language: string): Translate {
	let plurals: Intl.PluralRules | undefined;
	const find = (key: string, count: unknown) => {
		if (typeof count !== "number") {
			return texts[key];
		}
		plurals ??= new Intl.PluralRules(language);
		return texts[`${key}.${plurals.select(count)}`] ?? texts[`${key}.other`] ?? texts[key];
	};
	return (key, values) => {
		const text = find(key, values?.count) ?? key;
		return values ? text.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match)) : text;
	};
}
