export interface Run {
	tool: string;
	scenario: string;
	round: number;
	/** Milliseconds, or bytes, or a number of things: the scenario tells. */
	value: number;
	/** Milliseconds of processor time. */
	cpu?: number;
	/** The file cache was emptied during this run, by something outside the benchmark. */
	disturbed?: true;
}

export interface Held {
	about: string;
	date: string;
	pages: number;
	rounds: number;
	/** Commit of the PancakeMD that was measured. */
	pancakemd: string;
	machine: { cores: number; processor: string; memory: number; system: string; node: string; npm: string };
	failures: string[];
	runs: Run[];
}

export interface Result {
	sessions: Record<string, Held>;
}
