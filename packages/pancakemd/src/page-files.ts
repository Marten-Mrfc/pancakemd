import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { LAYOUT_PARTS } from "./components";
import type { ResolvedConfig } from "./config";
import { sourceFiles } from "./files";
import { escape } from "./jsx-runtime";
import type { PageParts } from "./native";
import { readySelector } from "./ready-made";
import type { SiteInfo } from "./types";

/** A script or stylesheet that only the pages that need it load. */
export interface PageFile {
	name: string;
	kind: "js" | "css";
	/** The components it is for. */
	parts: string[];
	/** A page needs the file when its HTML has one of these texts. */
	triggers: string[];
}

/** Styles of what opens after a click. No page links them; a script gets them with `loadStyles("Name")`. */
export const LATER_STYLES = new Set(["AiBox", "MenuBox", "SearchBox", "SeenBox", "ZoomBox"]);

const SCRIPT_SELECTOR = /export default behavior(?:<[^(]*>)?\(\s*["'`](?:\.(pc-[\w-]+)|\[(data-pc-[\w-]+))/;
const STYLE_SELECTOR = /(?:\.|\[data-)(pc-[a-z-]+)/;

/** In the HTML of a sidebar that loads most of its groups later. */
export const LARGE_SIDEBAR = "<template data-pc-rest";

/** For files that are about more than one element of their own, so the first selector does not tell. */
const SCRIPT_TRIGGERS: Record<string, string> = { Details: "<details", Kbd: "pc-kbd", LargeSidebar: LARGE_SIDEBAR, Zoom: "<img" };
/** Other elements that a script is for as well. */
const MORE_TRIGGERS: Record<string, string[]> = { Table: ['class="pc-math', "pc-diagram-canvas"] };
/** The colours of code inside a sentence, which has no element of its own around it. */
const INLINE_CODE = [..."cpksnftyaebi"].map((kind) => `class="pc-${kind}"`);

const STYLE_TRIGGERS: Record<string, string[]> = {
	Code: ["pc-code", ...INLINE_CODE],
	Columns: ["pc-columns", "pc-column"],
	CopyButton: ['"pc-copy', "pc-wrap"],
	Details: ["<details"],
	Field: ["pc-field", "pc-fields"],
	FileTree: ["pc-file", "pc-files"],
	Glossary: ["pc-glossary"],
	Kbd: ["pc-kbd", "pc-combo"],
	Math: ["pc-math", "<math"],
	Posts: ["pc-post", "pc-posts"],
	RequestForm: ["pc-request"],
	Steps: ["pc-step", "pc-steps"],
	Switch: ["pc-switch", "pc-switches"],
};

/** Styles of one kind of page. They stay out of the shared stylesheet, however small, because all other pages would pay. */
const PAGE_KINDS: Record<string, string> = { Home: 'data-pc-layout="home"', NotFound: "pc-not-found", PrintPage: "pc-print", Comments: "pc-comments" };

/** Parts of the page layout that only some sites turn on. Their scripts stay out of the one that every page loads. */
const ON_SOME_SITES = new Set(["Analytics", "Comments"]);

/** Parts of the page layout that many pages or sites do not have. In a page itself their styles cost no request, so only pages that show them get them. */
const NOT_EVERYWHERE = new Set(["Announcement", "Byline", "Feedback", "PageNotice"]);

/** Styles for almost every page, and of what a script adds to any page, so the HTML does not show that it needs them. */
const ALWAYS = new Set(["Button", "Icon", "Peek"]);

/** Smaller styles cost less in the shared stylesheet than as a request of their own. */
const OWN_FILE_BYTES = 1000;

/**
 * What most guides use some of. Together it is about as much as one picture, and after the first guide the browser
 * has it, so this costs less than a request for each.
 */
const GUIDE = "Guide";
const GUIDE_PARTS = new Set(["Aside", "Card", "Code", "CopyButton", "Details", "Steps", "Table", "Tabs", "Zoom"]);

/** The files of theme components outside the page layout. Everything else, such as the user's own files, is on every page. */
export function pageFiles(config: ResolvedConfig): PageFile[] {
	const { clients, themeStyles } = sourceFiles(config);
	const scripts = [...clients].flatMap(([name, file]): PageFile[] => {
		if ((LAYOUT_PARTS.has(name) && !ON_SOME_SITES.has(name)) || !/^[A-Z]/.test(name) || dirname(file) !== config.theme) {
			return [];
		}
		const trigger = scriptTrigger(name, file);
		return trigger ? [{ name, kind: "js", parts: [name], triggers: [trigger, ...(MORE_TRIGGERS[name] ?? [])] }] : [];
	});
	const styles = themeStyles.flatMap(({ layer, file }): PageFile[] => {
		const name = basename(file, ".css");
		if (LATER_STYLES.has(name)) {
			return [{ name, kind: "css", parts: [name], triggers: [] }];
		}
		const kindOfPage = PAGE_KINDS[name];
		if (kindOfPage) {
			return [{ name, kind: "css", parts: [name], triggers: [kindOfPage] }];
		}
		const isAlone = config.inlineStyles
			? NOT_EVERYWHERE.has(name) || (layer === "components" && !ALWAYS.has(name))
			: layer === "components" && statSync(file).size >= OWN_FILE_BYTES;
		if (!isAlone) {
			return [];
		}
		const match = styleSelector(file);
		const own = STYLE_TRIGGERS[name] ?? (match ? [match] : []);
		// A script can add elements that are not in the HTML yet, also one of the user that builds on the default.
		const script = join(config.theme, `${name}.client.ts`);
		const added = existsSync(script) ? scriptTrigger(name, script) : undefined;
		return own.length > 0 ? [{ name, kind: "css", parts: [name], triggers: [...new Set([...own, ...(added ? [added] : [])])] }] : [];
	});
	return [...(config.inlineStyles ? guideFirst(styles) : withGuide(styles)), ...withGuide(scripts)];
}

function scriptTrigger(name: string, file: string): string | undefined {
	return SCRIPT_TRIGGERS[name] ?? scriptSelector(file);
}

export function scriptSelector(file: string): string | undefined {
	const ready = readySelector(file);
	if (ready !== undefined) {
		return ready || undefined;
	}
	const match = SCRIPT_SELECTOR.exec(readFileSync(file, "utf8"));
	return match?.[1] ?? match?.[2];
}

export function styleSelector(file: string): string | undefined {
	const ready = readySelector(file);
	return ready === undefined ? STYLE_SELECTOR.exec(readFileSync(file, "utf8"))?.[1] : ready || undefined;
}

/** The order of the rules is the same as with one file for guides. */
function guideFirst(files: PageFile[]): PageFile[] {
	const isGuide = ({ name }: PageFile) => GUIDE_PARTS.has(name);
	return [...files.filter(isGuide), ...files.filter((file) => !isGuide(file))];
}

function withGuide(files: PageFile[]): PageFile[] {
	const together = files.filter(({ name }) => GUIDE_PARTS.has(name));
	const [first] = together;
	if (!first) {
		return files;
	}
	const guide = { ...first, name: GUIDE, parts: together.map(({ name }) => name), triggers: [...new Set(together.flatMap(({ triggers }) => triggers))] };
	return [guide, ...files.filter((file) => !together.includes(file))];
}

/** What the build knows about its own files and pages need. */
export interface BuiltFiles {
	/** The styles by file name, and those of every page under "style". Empty when pages link to them. */
	styles: Record<string, string>;
	/** Scripts that a script imports besides `client.js`, by name. */
	imports: Record<string, string[]>;
}

/** A style element has its name, so that a preview of the page can tell which ones it lacks. */
function styleElement(name: string, css: string): string {
	return `<style data-pc-css="${name}">${css.replace(/<\/(?=style)/gi, "<\\/")}</style>`;
}

/**
 * What the page writer puts in pages. The browser hears about what a script imports right away, instead of after it has
 * that script.
 */
export function pageParts(files: PageFile[], site: SiteInfo, { styles, imports }: BuiltFiles, sidebar: string): PageParts {
	const folder = (site.scripts[0] ?? "").replace(/[^/]*$/, "");
	const { style } = styles;
	return {
		files: files.map(({ name, kind, triggers }) => {
			if (kind === "css") {
				return style === undefined ? { triggers, tag: `<link rel="stylesheet" href="${folder}${name}.css">` } : { triggers, style: styleElement(name, styles[name] ?? "") };
			}
			const preloads = (imports[name] ?? []).map((other) => `<link rel="modulepreload" href="${folder}${other}" fetchpriority="low">`);
			return { triggers, tag: `<script type="module" src="${folder}${name}.js" fetchpriority="low"></script>`, preloads };
		}),
		styles: style === undefined ? undefined : styleElement("style", style),
		link: `<link rel="stylesheet" href="${escape(site.styles[0] ?? "")}">`,
		sidebar,
	};
}
