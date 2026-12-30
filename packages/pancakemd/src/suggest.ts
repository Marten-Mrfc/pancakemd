import type { Edit } from "./types";

/** The candidate closest to a misspelled name, if one is close enough to be what was meant. */
export function nearest(input: string, candidates: Iterable<string>): string | undefined {
	const wanted = input.toLowerCase();
	const limit = Math.max(1, Math.min(3, Math.floor(wanted.length / 3)));
	let best: string | undefined;
	let bestScore = Number.POSITIVE_INFINITY;
	for (const candidate of candidates) {
		const typos = distance(wanted, candidate.toLowerCase());
		const score = candidate.length === input.length ? typos - 0.5 : typos;
		if (typos <= limit && score < bestScore) {
			best = candidate;
			bestScore = score;
		}
	}
	return best;
}

/**
 * Whether a name can only be a misspelling of `meant`: one or two mistakes, no other number, and no other candidate that
 * is as close. The same as `is_clear` in crates/core/src/diagnostic.rs.
 */
export function isClear(input: string, meant: string, candidates: Iterable<string>): boolean {
	const typos = (other: string) => distance(input.toLowerCase(), other.toLowerCase());
	const digits = (text: string) => text.replace(/\D/g, "");
	const found = typos(meant);
	if (found > (input.length < 5 ? 1 : 2) || digits(input) !== digits(meant)) {
		return false;
	}
	return ![...candidates].some((other) => other !== meant && typos(other) <= found);
}

/** The edit for a name that is clearly misspelled. */
export function renamed(input: string, meant: string | undefined, candidates: Iterable<string>, write = (name: string) => name): Edit[] | undefined {
	return meant !== undefined && isClear(input, meant, candidates) ? [{ find: write(input), replace: write(meant) }] : undefined;
}

/** Counts wrong, missing, extra and swapped letters. */
function distance(a: string, b: string): number {
	let beforePrevious: number[] = [];
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			const isSwap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
			const swapped = isSwap ? (beforePrevious[j - 2] ?? 0) + 1 : Number.POSITIVE_INFINITY;
			current[j] = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost, swapped);
		}
		beforePrevious = previous;
		previous = current;
	}
	return previous[b.length] ?? 0;
}
