export function median(values: number[]): number {
	const all = [...values].sort((a, b) => a - b);
	const half = all.length / 2;
	return Number.isInteger(half) ? ((all[half - 1] ?? 0) + (all[half] ?? 0)) / 2 : (all[Math.floor(half)] ?? 0);
}

const DRAWS = 5000;

/**
 * How many times as large the median of `a` is as that of `b`, with the ends between which 95% of the answers lie when
 * the runs are drawn again and again (a bootstrap). Always draws the same, so that a page made twice is the same page.
 */
export function ratio(a: number[], b: number[]): { middle: number; low: number; high: number } {
	let state = 1;
	const draw = (values: number[]) =>
		median(
			values.map(() => {
				state = (state * 48_271) % 2_147_483_647;
				return values[state % values.length] ?? 0;
			}),
		);
	const all = Array.from({ length: DRAWS }, () => draw(a) / draw(b)).sort((x, y) => x - y);
	return { middle: median(a) / median(b), low: all[Math.floor(DRAWS * 0.025)] ?? 0, high: all[Math.floor(DRAWS * 0.975)] ?? 0 };
}
