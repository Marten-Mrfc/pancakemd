export interface KnownProblem {
	/** Name of the check, the first argument of `check()` in the tests. */
	check: string;
	/** Route of the page, or a pattern for a group of pages. */
	route: string | RegExp;
	/** Where it will be fixed, such as the number of an issue. */
	id: string;
	reason: string;
}

/** Checks that may fail for now. Fix the problem, then delete its line. Never add one to get a new feature in. */
export const knownProblems: KnownProblem[] = [];
