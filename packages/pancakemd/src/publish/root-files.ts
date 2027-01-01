import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ResolvedConfig } from "../config";
import type { LoadedEdition } from "../editions";
import type { Diagnostic } from "../types";
import { catalogFiles } from "./agent-catalog";
import { type HostOptions, hostFiles } from "./hosts";
import { indexNowFiles } from "./index-now";
import { openSearchFiles } from "./open-search";
import { type Redirect, readRedirects, redirectFile, redirectPage } from "./redirects";
import { PUBLIC } from "./names";
import { robotsTxt } from "./robots";

export interface RootFiles {
	files: Map<string, string>;
	host: HostOptions;
	problems: Diagnostic[];
}

/** Everything for hosts, crawlers and old links, once for all languages and versions. A file of the user in `public/` replaces ours, or adds to our host rules. */
export function rootFiles(config: ResolvedConfig, editions: LoadedEdition[]): RootFiles {
	const problems: Diagnostic[] = [];
	const redirects = editions.flatMap(({ engine, config: own, path, checkout }): Redirect[] => {
		const found = readRedirects(engine, own.base, checkout ? {} : own.redirects, own.file, config.redirectHtml);
		problems.push(...(path ? [] : found.problems));
		const [language] = own.languages;
		return found.redirects.map(({ from, to }) => ({ from: path ? `/${path}${from}` : from, to, language }));
	});
	const host: HostOptions = { base: config.base, redirects, markdown: config.llms, searchEngines: config.searchEngines, folders: editions.map(({ path }) => (path ? `${path}/` : "")) };
	const files = new Map([
		...redirects.map((redirect): [string, string] => [redirectFile(redirect), redirectPage(redirect, config.site)]),
		["robots.txt", robotsTxt(config.aiCrawlers, config.searchEngines, config.base, config.site)],
		...catalogFiles(config),
		...indexNowFiles(config),
		...openSearchFiles(config),
		...hostFiles(host),
	]);
	for (const [name, content] of files) {
		const own = join(config.content, PUBLIC, name);
		if (existsSync(own)) {
			files.set(name, name.startsWith("_") ? `${content}\n${readFileSync(own, "utf8")}` : readFileSync(own, "utf8"));
		}
	}
	return { files, host, problems };
}
