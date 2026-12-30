import { join, relative, sep } from "node:path";
import type { ResolvedConfig } from "../config";
import { type Diagnostic, type Excerpt, diagnosticPath, excerpt, located } from "../diagnostics";
import { sourceFiles } from "../files";
import { decodePath } from "../listen";
import { PACKAGE } from "../package-dir";
import { slashes } from "../paths";
import { type PageChange, type PageParts, takeApart } from "./parts";

export type LiveMessage =
	/**
	 * What is different in the page that a tab shows. With `whole`, a component that changed is replaced as a whole.
	 */
	| ({ type: "page"; details: PageDetails; title: string; whole: boolean } & PageChange)
	/** A page or file in the content folder was saved. `path` is the address of the page. */
	| { type: "saved"; path?: string }
	| { type: "asset"; path: string }
	/** A stylesheet, by its address without the folder of the site. */
	| { type: "css"; path: string; css: string }
	| { type: "reload" };

/** What a tab sends: what it shows when it opens, or that the blocks in it are not the ones that the server knows. */
export type TabMessage = { path: string; version: string; assets: number } | { isLost: true };

/** Anything can send a message to the server, so this gives nothing for what is not one of a tab. */
export function readTabMessage(text: string): TabMessage | undefined {
	try {
		const { path, version, assets, isLost } = JSON.parse(text);
		if (isLost === true) {
			return { isLost };
		}
		const isOpening = typeof path === "string" && typeof version === "string" && typeof assets === "number";
		return isOpening ? { path: decodePath(new URL(path, "http://localhost").href) ?? path, version, assets } : undefined;
	} catch {
		return undefined;
	}
}

export const DEV_PREFIX = "/__pancakemd/";
export const LIVE_PATH = `${DEV_PREFIX}live`;
/** Errors in code, as opposed to those the engine finds in the content. */
const RENDERING = /^(component|render|components|scripts|styles)\//;
export const LIVE_SCRIPT = "live.js";
const LIVE_FILE = `${DEV_PREFIX}${LIVE_SCRIPT}`;
/** What a file with its version in the address gets, because that address never gives anything else. */
export const KEPT = "public, max-age=31536000, immutable";

/** By path from the root of the site. */
export type Versions = Map<string, string>;
const CLIENT_DIR = join(PACKAGE, "src/client");

interface PageProblem extends Pick<Diagnostic, "level" | "message" | "hint"> {
	/** Whether the page shows this over its text. */
	breaksPage: boolean;
	/** Relative to the project. */
	file?: string;
	excerpt?: Excerpt;
}

/** What the page knows in dev, read by the overlay and the toolbar. */
interface PageDetails {
	source: string;
	file: string;
	/** Changes with the page, so the browser can tell whether it has the newest one. */
	version: string;
	problems: PageProblem[];
}

interface PageOrigin {
	source: string;
	/** Found while the page was made. */
	problems: Diagnostic[];
	/** Code of the site that does not work now, in place of which the page has what worked before. */
	failures: Diagnostic[];
	config: ResolvedConfig;
}

/** A page as `dev` shows it. */
export class DevPage {
	readonly details: PageDetails;
	/** Whether part of the page could not be made, which keeps the last good version on screen. */
	readonly isIncomplete: boolean;
	private known?: PageParts;

	constructor(
		readonly html: string,
		readonly status: number,
		{ source, problems, failures, config }: PageOrigin,
	) {
		this.isIncomplete = problems.some(isBreaking);
		this.details = {
			source,
			file: join(config.content, source),
			version: Bun.hash(html).toString(36),
			problems: [...failures, ...problems].map((problem) => pageProblem(problem, config)),
		};
	}

	private get halves() {
		const end = Math.max(0, this.html.indexOf("</head>"));
		return { head: this.html.slice(0, end), rest: this.html.slice(end) };
	}

	/** Only made when something changed. */
	get parts(): PageParts {
		this.known ??= takeApart(this.html);
		return this.known;
	}

	/**
	 * `assets` counts the changes of styles, scripts and files so far. The styles and scripts in `versions` get their
	 * version in the address, so that the browser uses what it has of them without asking.
	 */
	response(assets: number, versions: Versions): Response {
		const json = JSON.stringify({ ...this.details, assets }).replaceAll("<", "\\u003c");
		const scripts =
			`<script type="application/json" id="pc-dev">${json}</script>` +
			`<script type="module" src="${versioned(LIVE_FILE, liveVersion)}"></script>`;
		const { head, rest } = this.halves;
		const html = [...versions].reduce((text, [path, version]) => text.replaceAll(`/${path}"`, `/${versioned(path, version)}"`), head) + rest;
		const end = html.lastIndexOf("</body>");
		const document = end < 0 ? html + scripts : html.slice(0, end) + scripts + html.slice(end);
		return new Response(document, { status: this.status, headers: { "content-type": "text/html; charset=utf-8" } });
	}
}

const isBreaking = ({ level, code }: Diagnostic) => level === "error" && RENDERING.test(code);

function pageProblem(problem: Diagnostic, config: ResolvedConfig): PageProblem {
	const found = located(problem, config.content);
	const file = found.file && diagnosticPath(found.file, config.content);
	return {
		level: found.level,
		breaksPage: isBreaking(found),
		message: found.message,
		hint: found.hint,
		file: file && (file.startsWith(config.root + sep) ? slashes(relative(config.root, file)) : file),
		excerpt: excerpt(found, config.content, 3),
	};
}

const versioned = (path: string, version?: string) => (version ? `${path}?v=${version}` : path);

/** Of a file that dev makes. It changes with the content. */
export const versionOf = (content: string) => Bun.hash(content).toString(36);

let liveScript: Promise<string> | undefined;
let liveVersion: string | undefined;

/** The script of the dev server itself, in one file: a browser finds out about an import only after reading what is before it. */
export async function devScript(version: string | null): Promise<Response> {
	liveScript ??= Bun.build({ entrypoints: [join(CLIENT_DIR, LIVE_SCRIPT)] }).then(({ outputs: [file] }) => file?.text() ?? "");
	const code = await liveScript;
	liveVersion ??= versionOf(code);
	return new Response(code, { headers: { "content-type": "text/javascript", "cache-control": version === liveVersion ? KEPT : "no-cache" } });
}

/** The components on this site with the file each comes from, for the toolbar. */
export function componentSources(config: ResolvedConfig): Record<string, { file: string; own: boolean }> {
	const { components, slots } = sourceFiles(config);
	const isOwn = (file: string) => file.startsWith(config.components + sep);
	return Object.fromEntries([...components, ...slots].map(([name, file]) => [name, { file, own: isOwn(file) }]));
}
