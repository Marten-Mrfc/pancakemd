import type { Language, LanguageLink, VersionLink } from "../types";
import type { ResolvedVersion } from "./resolve";

/** What the pages of other editions need to know to link to this one. An edition is one language of one version. */
export interface EditionSummary {
	base: string;
	version: number;
	language: Language;
	/** Undefined while the edition is not loaded, as with old versions in dev. */
	routes?: string[];
	untranslated: string[];
}

export interface Editions {
	versions: ResolvedVersion[];
	list: EditionSummary[];
}

interface Known extends Omit<EditionSummary, "routes" | "untranslated"> {
	routes?: Set<string>;
	untranslated: Set<string>;
}

export interface PageLinks {
	versions: VersionLink[];
	languages: LanguageLink[];
}

const NONE: PageLinks = { versions: [], languages: [] };
const ALWAYS = new Set(["/", "/404/"]);

/** Finds a page in the other languages and versions of the site. */
export function editionLinks({ versions, list }: Editions): (index: number, route: string) => PageLinks {
	if (list.length < 2 && versions.length < 2) {
		return () => NONE;
	}
	const known = list.map((edition): Known => ({
		...edition,
		routes: edition.routes && new Set(edition.routes),
		untranslated: new Set(edition.untranslated),
	}));
	const find = (edition: Known, route: string) => {
		const exists = ALWAYS.has(route) || (edition.routes?.has(route) ?? true);
		return { exists, href: exists && route !== "/404/" ? `${edition.base}${route.slice(1)}` : edition.base };
	};
	return (index, route) => {
		const own = known[index];
		if (!own) {
			return NONE;
		}
		const siblings = known.filter(({ version }) => version === own.version);
		return {
			versions: versions.length < 2 ? [] : versions.flatMap(({ label, status, href }, i): VersionLink[] => {
				const link = { label, status, current: i === own.version };
				if (href) {
					return [{ ...link, href, exists: false, external: true }];
				}
				const editions = known.filter(({ version }) => version === i);
				const target = editions.find(({ language }) => language.code === own.language.code) ?? editions[0];
				return target ? [{ ...link, ...find(target, route) }] : [];
			}),
			languages: siblings.length < 2 ? [] : siblings.map((edition): LanguageLink => ({
				...edition.language,
				...find(edition, route),
				current: edition === own,
				translated: !edition.untranslated.has(route),
			})),
		};
	};
}
