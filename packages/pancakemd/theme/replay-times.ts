export interface ReplayLine {
	/** Characters the reader sees being typed. Zero for output, which appears at once. */
	typed: number;
	text: string;
}

export interface ReplayTime {
	/** When the line appears, in milliseconds. */
	from: number;
	/** Between these two its characters appear. */
	typeFrom: number;
	typeTo: number;
}

const FIRST = 300;
const THINK = 550;
const KEY = 45;
const LONGEST = 1600;
const RUN = 450;
const OUTPUT = 90;
const BUSY = 1000;
const REST = 700;

/** Gives every line of a session its moment. A line of output that ends in "…" or "..." takes a while. */
export function replayTimes(lines: ReplayLine[]): { times: ReplayTime[]; length: number } {
	const times: ReplayTime[] = [];
	let at = FIRST;
	for (const [i, { typed, text }] of lines.entries()) {
		if (typed === 0) {
			times.push({ from: at, typeFrom: at, typeTo: at });
			at += /(?:…|\.\.\.)\s*$/.test(text) ? BUSY : text.trim() ? OUTPUT : 0;
			if ((lines[i + 1]?.typed ?? 0) > 0) {
				at += REST;
			}
			continue;
		}
		const isContinued = (lines[i - 1]?.typed ?? 0) > 0;
		const typeFrom = at + (isContinued ? 0 : THINK);
		const typeTo = typeFrom + Math.min(LONGEST, typed * KEY);
		times.push({ from: at, typeFrom, typeTo });
		at = typeTo + RUN;
	}
	return { times, length: at };
}
