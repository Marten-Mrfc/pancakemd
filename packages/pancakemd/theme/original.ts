import type { LayoutProps } from "pancakemd";

/** Attributes for the text of a page in another language than the site, so it is read out and laid out in its own language. */
export function originalLanguage({ page, languages, site }: LayoutProps): { lang?: string; dir?: string } {
	const [original] = page.fallback ? languages : [];
	if (original) {
		return { lang: original.code, dir: original.dir };
	}
	return { lang: page.language, dir: page.rtl && site.language.dir !== "rtl" ? "rtl" : undefined };
}
