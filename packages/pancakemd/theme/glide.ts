import { motion } from "./client-tools";

const NAME = "pc-glide";
/** With more rows than this nobody can follow one, and measuring them takes too long. */
const MOST = 100;

/**
 * Runs a change that moves rows, and lets the ones that stay glide from their old place to the new one. Rows that
 * appear fade in. A change halfway starts from where the rows are at that moment. Reduced motion changes it at once.
 * `paper` is the colour behind the rows, so that one that passes over another hides it.
 */
export function glide(rows: HTMLElement[], reducedMotion: boolean, change: () => void, paper = "var(--pc-bg)"): void {
	if (reducedMotion || rows.length > MOST) {
		change();
		return;
	}
	const before = rows.map(top);
	for (const row of rows) {
		for (const animation of row.getAnimations()) {
			if (animation.id === NAME) {
				animation.cancel();
			}
		}
	}
	change();
	const after = rows.map(top);
	rows.forEach((row, i) => {
		const from = before[i];
		const to = after[i];
		if (to === undefined || from === to || to > innerHeight) {
			return;
		}
		if (from === undefined) {
			row.animate({ opacity: [0, 1] }, { ...motion(row, "normal"), id: NAME });
			return;
		}
		const own = getComputedStyle(row).backgroundColor;
		const sheet = `linear-gradient(${own}, ${own}) ${paper}`;
		const frames: PropertyIndexedKeyframes = { translate: [`0 ${from - to}px`, "none"], background: [sheet, sheet] };
		row.animate(frames, { ...motion(row, "normal"), id: NAME });
	});
}

/** Where a row is on screen now, or undefined when it is not shown. */
function top(row: HTMLElement): number | undefined {
	const box = row.getBoundingClientRect();
	return box.height > 0 ? box.top : undefined;
}
