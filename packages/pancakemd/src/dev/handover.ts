import { type ResolvedConfig, workerConfig } from "../config";
import { sourceFiles } from "../files";
import type { EngineOptions, LoadStats, NativeEngine } from "../native";
import type { RenderPool, StandbyWorker } from "../pool";

/** What a site made, with a text that tells what it was made from. */
interface Made<T> {
	from: string;
	made: T;
}

export interface LoadedEngine {
	engine: NativeEngine;
	stats: LoadStats;
}

/**
 * What a site leaves to the one that follows it when the config changes. Most changes to a config are about the title,
 * the links or the look, so the pages do not have to be read again.
 */
export interface Handover {
	/** By what `engineFrom` makes of their options. */
	engines: Map<string, LoadedEngine>;
	/** Not there while a component is broken. */
	workers?: Made<{ pool: RenderPool; standby: StandbyWorker }>;
	/** Not there while a script is broken. */
	client?: Made<string>;
}

export function madeFrom({ from, made }: Partial<Made<unknown>> = {}, wanted: string): boolean {
	return made !== undefined && from === wanted;
}

/** Without the name of the project, which an engine can get later. */
export function engineFrom(options: EngineOptions): string {
	return JSON.stringify({ ...options, project: { ...options.project, name: undefined } });
}

export function workersFrom(config: ResolvedConfig): string {
	return JSON.stringify(workerConfig(config));
}

export function clientFrom(config: ResolvedConfig): string {
	return JSON.stringify([...sourceFiles(config).clients]);
}
