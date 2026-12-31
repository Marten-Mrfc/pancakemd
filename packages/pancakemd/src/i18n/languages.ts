import type { Language, LanguageConfig, UserConfig } from "../types";
import { en } from "./en";
import type { Texts } from "./text";

/** Read when a site is in that language, because every command would wait for them otherwise. */
const BUILT_IN: Record<string, () => Texts> = {
	de: () => (require("./de") as typeof import("./de")).de,
	en: () => en,
	es: () => (require("./es") as typeof import("./es")).es,
	fr: () => (require("./fr") as typeof import("./fr")).fr,
	it: () => (require("./it") as typeof import("./it")).it,
	ja: () => (require("./ja") as typeof import("./ja")).ja,
	nl: () => (require("./nl") as typeof import("./nl")).nl,
	pt: () => (require("./pt") as typeof import("./pt")).pt,
	zh: () => (require("./zh") as typeof import("./zh")).zh,
};
/** Chinese in traditional characters. The built-in texts have the simplified ones. */
const TRADITIONAL = /^zh-(?:.*\b)?(?:hant|tw|hk|mo)\b/i;
const RIGHT_TO_LEFT = new Set(["ar", "arc", "ckb", "dv", "fa", "he", "ks", "ps", "sd", "ug", "ur", "yi"]);

export interface ResolvedLanguage extends Language {
	/** The language of the content folder itself. */
	main: boolean;
	title?: string;
	description?: string;
	text: Texts;
	/** Interface texts that have no translation yet and show in English. */
	missing: string[];
}

/** The languages of a site, the main one first. A site that does not list any is in English. */
export function resolveLanguages(config: UserConfig): ResolvedLanguage[] {
	const list = config.languages?.length ? config.languages : ["en"];
	const languages = list.map((entry, i) => ({ ...resolveLanguage(entry, config.text ?? {}), main: i === 0 }));
	const twice = languages.find(({ code }, i) => languages.findIndex((other) => other.code.toLowerCase() === code.toLowerCase()) !== i);
	if (twice) {
		throw new Error(`"languages" lists "${twice.code}" twice. Remove one of them in pancakemd.config.ts.`);
	}
	const unused = Object.keys(config.text ?? {}).find((code) => !languages.some((language) => language.code === code));
	if (unused) {
		const known = languages.map((language) => `"${language.code}"`).join(", ");
		throw new Error(`"text" has the language "${unused}", but the site uses ${known}. Write text: { ${languages[0]?.code}: { … } }.`);
	}
	return languages;
}

function resolveLanguage(entry: string | LanguageConfig, texts: NonNullable<UserConfig["text"]>): Omit<ResolvedLanguage, "main"> {
	const config = typeof entry === "string" ? { code: entry } : entry;
	const { code } = config;
	const label = languageName(code);
	if (label === undefined) {
		throw new Error(`"${code}" in "languages" is not a language code. Use codes such as "en", "nl" or "pt-BR".`);
	}
	const own: Texts = { ...builtIn(code), ...texts[code] };
	return {
		...config,
		label: config.label ?? label,
		dir: config.dir ?? (RIGHT_TO_LEFT.has(baseOf(code)) ? "rtl" : "ltr"),
		text: { ...en, ...own },
		missing: Object.keys(en).filter((key) => !(key in own)),
	};
}

/** Asking the system for a name takes a few milliseconds. */
const NAMES: Record<string, string> = { en: "English", nl: "Nederlands", de: "Deutsch", fr: "Français", es: "Español" };

/** The name of a language in that language, such as "Nederlands". Undefined when the code is not valid. */
function languageName(code: string): string | undefined {
	const known = NAMES[code];
	if (known) {
		return known;
	}
	try {
		const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
		return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
	} catch {
		return undefined;
	}
}

function builtIn(code: string): Texts | undefined {
	return TRADITIONAL.test(code) ? undefined : BUILT_IN[baseOf(code)]?.();
}

function baseOf(code: string): string {
	return code.split("-")[0]?.toLowerCase() ?? code;
}
