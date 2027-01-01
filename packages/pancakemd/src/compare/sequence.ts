/** Places in the old and the new list that are the same, or a gap between those. */
export interface Step {
	isSame: boolean;
	old: [from: number, to: number];
	now: [from: number, to: number];
}

/** With more pairs than this, everything that is not the same at the start and the end counts as replaced. */
const MOST = 4_000_000;

/** What two lists have in common, in order, and what stands between that. */
export function compareLists(old: string[], now: string[]): Step[] {
	const steps: Step[] = [];
	let a = 0;
	let b = 0;
	const gapTo = (i: number, j: number) => {
		if (i > a || j > b) {
			steps.push({ isSame: false, old: [a, i], now: [b, j] });
		}
	};
	for (const [i, j] of matches(old, now)) {
		const last = steps.at(-1);
		if (last?.isSame && i === a && j === b) {
			last.old[1]++;
			last.now[1]++;
		} else {
			gapTo(i, j);
			steps.push({ isSame: true, old: [i, i + 1], now: [j, j + 1] });
		}
		a = i + 1;
		b = j + 1;
	}
	gapTo(old.length, now.length);
	return steps;
}

/** The longest row of pairs that are the same. */
function matches(old: string[], now: string[]): [number, number][] {
	const shortest = Math.min(old.length, now.length);
	let head = 0;
	while (head < shortest && old[head] === now[head]) {
		head++;
	}
	let tail = 0;
	while (tail < shortest - head && old[old.length - 1 - tail] === now[now.length - 1 - tail]) {
		tail++;
	}
	const range = (length: number, a: number, b: number) => Array.from({ length }, (_, i): [number, number] => [a + i, b + i]);
	const middle = longest(old.slice(head, old.length - tail), now.slice(head, now.length - tail));
	return [...range(head, 0, 0), ...middle.map(([i, j]): [number, number] => [head + i, head + j]), ...range(tail, old.length - tail, now.length - tail)];
}

function longest(old: string[], now: string[]): [number, number][] {
	const width = now.length + 1;
	if (old.length * now.length === 0 || old.length * now.length > MOST) {
		return [];
	}
	const lengths = new Uint32Array((old.length + 1) * width);
	const at = (i: number, j: number) => lengths[i * width + j] as number;
	for (let i = old.length - 1; i >= 0; i--) {
		for (let j = now.length - 1; j >= 0; j--) {
			lengths[i * width + j] = old[i] === now[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
		}
	}
	const pairs: [number, number][] = [];
	for (let i = 0, j = 0; i < old.length && j < now.length; ) {
		if (old[i] === now[j]) {
			pairs.push([i++, j++]);
		} else if (at(i + 1, j) >= at(i, j + 1)) {
			i++;
		} else {
			j++;
		}
	}
	return pairs;
}
