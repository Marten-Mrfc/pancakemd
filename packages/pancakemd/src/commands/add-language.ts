import { copyFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { type ConfigChange, code, ownConfig, setOptions } from "../config-edit";
import { type ResolvedConfig, loadConfig } from "../config";
import { fileLink } from "../file-link";
import { resolveLanguages } from "../i18n/languages";
import { banner, color, info, nextSteps, pathText, plural, success } from "../log";
import { displayPath } from "../paths";
import type { LanguageConfig } from "../types";
import { entries } from "./add";
import { pageFolders } from "./add-page";
import { BACK, erase } from "./ask";
import { type Group, type Item, choose } from "./choose";
import { lines, tree } from "./sketch";

/** Languages to choose from, those with interface texts of their own first. Any other code works when it is typed in the command. */
const COMMON = ["en", "nl", "de", "fr", "es", "it", "pt", "ja", "zh"];
const MORE = [
	"pt-BR", "zh-TW", "ar", "bg", "bn", "ca", "cs", "da", "el", "et", "eu", "fa", "fi", "ga", "gl", "he", "hi", "hr", "hu", "id",
	"is", "ka", "kk", "ko", "lt", "lv", "mk", "ms", "nb", "pl", "ro", "ru", "sk", "sl", "sq", "sr", "sv", "sw", "ta", "th",
	"tr", "uk", "ur", "uz", "vi",
];

interface Language {
	code: string;
	label: string;
	dir: string;
	/** Interface texts that show in English. */
	missing: number;
}

export interface AddedLanguage {
	code: string;
	label: string;
	/** The page to start with, as a path from the content folder. */
	home?: string;
	/** Pages that show the original text until they have a translation. */
	left: number;
}

function languageOf(code: string): Language {
	const [found] = resolveLanguages({ languages: [code] });
	return { code, label: found?.label ?? code, dir: found?.dir ?? "ltr", missing: found?.missing.length ?? 0 };
}

const englishName = (code: string) => new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;

/** Every page of the site, apart from those in a folder of a language. */
const countPages = (config: ResolvedConfig) => pageFolders(config).reduce((sum, { pages }) => sum + pages.length, 0);

const homeOf = ({ content }: ResolvedConfig) => entries(content).find(({ name }) => /^(?:index|readme)\.(?:mdx?|markdown)$/i.test(name))?.name;

interface Result {
	added: AddedLanguage[];
	languages: (string | LanguageConfig)[];
	/** Undefined when the writer has to put the list in the config. */
	change?: ConfigChange;
}

/** Adds languages to the config, and their folders with a copy of the home page to translate. `from` is the language that the site has now. */
export async function addLanguages(root: string, codes: string[], { from, quiet = false }: { from?: string; quiet?: boolean } = {}): Promise<AddedLanguage[]> {
	const config = await loadConfig(root);
	const result = await put(config, codes, from);
	if (!quiet) {
		banner("add language", root);
		print(config, result);
	}
	return result.added;
}

async function put(config: ResolvedConfig, codes: string[], from?: string): Promise<Result> {
	const listed = (await ownConfig(config.root)).languages ?? [];
	const now = config.languages.map(({ code }) => code);
	if (from && listed.length > 0 && from !== now[0]) {
		throw new Error(`The main language of this site is ${now[0]} already, so --from cannot make it ${from}`);
	}
	const main = languageOf(from ?? now[0] ?? "en").code;
	const wanted = [...new Set(codes)].map(languageOf);
	const twice = wanted.find(({ code }) => [main, ...now.slice(1)].some((other) => other.toLowerCase() === code.toLowerCase()));
	if (twice) {
		throw new Error(`This site is in ${twice.label} already${listed.length === 0 && !from ? `. Is it in another language now? Say so with ${color.bold("--from")}, such as --from nl` : ""}`);
	}
	const languages = [...(listed.length > 0 ? listed : [main]), ...wanted.map(({ code }) => code)];
	const change = await setOptions(config.root, { languages });
	const count = countPages(config);
	const home = homeOf(config);
	const added = wanted.map(({ code, label }): AddedLanguage => {
		const folder = join(config.content, code);
		mkdirSync(folder, { recursive: true });
		const isNew = home && entries(folder).length === 0;
		if (isNew) {
			copyFileSync(join(config.content, home), join(folder, home));
		}
		return { code, label, home: isNew ? `${code}/${home}` : undefined, left: Math.max(0, count - (isNew ? 1 : entries(folder).length)) };
	});
	return { added, languages, change };
}

function preview(config: ResolvedConfig, { code, label, dir, missing }: Language, width: number): string[] {
	const pages = countPages(config);
	const home = homeOf(config);
	const facts = [
		missing === 0 ? "Buttons and labels are translated already." : "Buttons and labels show in English, until you translate them with the option text.",
		...(dir === "rtl" ? ["Written from right to left. The whole layout turns around."] : []),
		...(pages > 1 ? [`${plural(pages - 1, "other page")} ${pages === 2 ? "shows" : "show"} the original text, until you translate ${pages === 2 ? "it" : "them"}.`] : []),
	];
	return [color.bold(label), color.dim(`/${code}/`), "", ...facts.flatMap((fact) => [...lines(fact, width), ""]), ...(home ? tree([`content/${code}/${home}`]) : [])];
}

function languageItem(config: ResolvedConfig, code: string): Item<string> {
	const names = [englishName(code), code];
	let language: Language | undefined;
	return { name: names[0] as string, note: names[1], value: code, preview: (width) => preview(config, (language ??= languageOf(code)), width) };
}

function languageGroups(codes: string[], item: (code: string) => Item<string>): Group<string>[] {
	const sorted = codes.filter((code) => !COMMON.includes(code)).sort((a, b) => englishName(a).localeCompare(englishName(b)));
	return [
		{ title: "Buttons and labels included", items: COMMON.filter((code) => codes.includes(code)).map(item) },
		{ title: "Others", items: sorted.map(item) },
	].filter(({ items }) => items.length > 0);
}

/** Asks which language, and for a site that does not say so, which one it has. */
export async function askLanguage(root: string, back = false): Promise<typeof BACK | undefined> {
	const config = await loadConfig(root);
	if (!back) {
		banner("add language", root);
	}
	const all = [...COMMON, ...MORE];
	const isListed = Boolean((await ownConfig(root)).languages?.length);
	for (;;) {
		const now = (code: string) => ({ ...languageItem(config, code), preview: (width: number) => lines(`Your pages are in ${englishName(code)}. They stay where they are, and keep their addresses.`, width) });
		const from = isListed ? undefined : await choose("What language is the site in now?", languageGroups(all, now), { back });
		if (from === BACK) {
			return BACK;
		}
		const taken = [from, ...(isListed ? config.languages.map(({ code }) => code) : [])];
		const to = await choose("Which language do you want to add?", languageGroups(all.filter((code) => !taken.includes(code)), (code) => languageItem(config, code)), { back: back || !isListed });
		if (to !== BACK) {
			console.log("");
			print(config, await put(config, [to], from));
			return undefined;
		}
		if (isListed) {
			return BACK;
		}
		erase(1);
	}
}

function print(config: ResolvedConfig, { added, languages, change }: Result): void {
	success(`Added ${added.map(({ label }) => color.bold(label)).join(" and ")} at ${added.map(({ code }) => color.accent(`${config.base}${code}/`)).join(" and ")}\n`);
	for (const { home } of added) {
		if (home) {
			console.log(`    ${fileLink(pathText(displayPath(join(config.content, home))), join(config.content, home))}  ${color.dim("your home page, to translate")}`);
		}
	}
	if (change) {
		console.log(`    ${fileLink(pathText(displayPath(change.file)), change.file)}  ${color.dim("the list of languages")}`);
	}
	console.log("");
	if (!change) {
		info(`Put this in ${basename(config.file ?? "pancakemd.config.ts")} yourself, because it is not clear where it goes:\n\n    ${color.accent(`languages: ${code(languages)},`)}\n`);
	}
	const left = added[0]?.left ?? 0;
	if (left > 0) {
		info(`${plural(left, "page")} ${left === 1 ? "shows" : "show"} the original text until ${left === 1 ? "it has" : "they have"} a translation. Give a translation the same file name\n`);
	}
	nextSteps(["pancakemd check --outdated"], "See what is left to translate");
}
