import type { Page } from "pancakemd";

export interface PageLayout {
	name: string;
	sidebar: boolean;
	toc: boolean;
}

/** The values of `layout` in the frontmatter, and which columns they keep. */
const LAYOUTS: PageLayout[] = [
	{ name: "docs", sidebar: true, toc: true },
	{ name: "wide", sidebar: true, toc: false },
	{ name: "centered", sidebar: false, toc: true },
	{ name: "minimal", sidebar: false, toc: false },
	{ name: "home", sidebar: false, toc: false },
];

export function layoutOf(page: Page, warn: (message: string, hint?: string) => void): PageLayout {
	const name = page.frontmatter.layout ?? "docs";
	const layout = LAYOUTS.find((known) => known.name === name);
	if (!layout) {
		warn(`unknown layout "${name}"`, `Use ${LAYOUTS.map((known) => known.name).join(", ")}`);
	}
	const { sidebar, toc, name: used } = layout ?? (LAYOUTS[0] as PageLayout);
	return { name: used, sidebar, toc: toc && page.frontmatter.toc !== false };
}
