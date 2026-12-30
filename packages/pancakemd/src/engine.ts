import { join } from "node:path";
import { cacheFolder } from "./cache-folder";
import type { ResolvedConfig } from "./config";
import { en } from "./i18n/en";
import type { Texts } from "./i18n/text";
import { type EngineOptions, type NativeEngine, createEngine } from "./native";

type Use = { images: boolean; drafts: boolean } & Pick<EngineOptions, "history" | "fallback">;

export function openEngine(config: ResolvedConfig, use: Use): NativeEngine {
	return createEngine(engineOptions(config, use));
}

/** Everything in the config that makes a difference to the engine. */
export function engineOptions(config: ResolvedConfig, use: Use): EngineOptions {
	return {
		contentDir: config.content,
		base: config.base,
		variables: config.variables,
		git: config.lastUpdated || config.contributors,
		gitCache: gitCache(config.root),
		fields: config.fields,
		api: { ...config.api, words: generatedWords(config.languages[0]?.text ?? {}) },
		codeLinks: config.code.links,
		math: config.math ? (config.math === true ? {} : (config.math.macros ?? {})) : undefined,
		typography: config.typography ? config.languages[0]?.code : undefined,
		autoTerms: config.autoTerms,
		exclude: [...config.contentIgnore, ...config.translations, ...(config.outline ? [config.outline] : [])],
		elsewhere: [...config.translations, ...config.versions.map(({ path }) => path).filter(Boolean)],
		mediaOnly: config.contentIsProject,
		project: config.project,
		...use,
	};
}

/** Where the engine keeps the dates and authors from git. */
export function gitCache(root: string): string {
	return join(cacheFolder(root), "git");
}

/** What the engine writes on pages it makes itself. It looks a text up by the English one, so English needs nothing. */
function generatedWords(texts: Texts): Texts {
	const titles = ["posts.archive", "posts.tags", "posts.authors"];
	const own = Object.entries(en).filter(([key, english]) => (key.startsWith("api.") || titles.includes(key)) && texts[key] !== english);
	return Object.fromEntries(own.map(([key, english]) => [english, texts[key] ?? english]));
}
