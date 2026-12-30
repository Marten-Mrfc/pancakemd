/** The pancake of the logo. Its eyes are two text cursors, so they blink like one. The colour of the butter comes from the styles. */
export const PANCAKE =
	'<svg class="cake" viewBox="0 0 100 92" aria-hidden="true"><g class="cake-body"><rect class="rim" x="2" y="37" width="96" height="54" rx="27"/><rect class="top" x="2" y="28" width="96" height="52" rx="26"/><g class="cake-eyes"><rect x="34" y="42" width="9" height="23" rx="4.5"/><rect x="57" y="42" width="9" height="23" rx="4.5"/></g></g><g class="cake-butter"><rect x="35" y="13" width="30" height="20" rx="4" transform="rotate(-9 50 23)"/></g></svg>';

const STEP = 5.4;
const HEIGHT = 10;

/** A stack seen from the side, one pancake for each time. What is left over is a piece of one, on top. */
export function stack(times: number, id: string): string {
	const count = Math.ceil(times);
	const part = times - Math.floor(times);
	const tall = (count - 1) * STEP + HEIGHT;
	const cakes = Array.from({ length: count }, (_, i) => {
		const isPart = part > 0.04 && part < 0.96 && i === count - 1 && count > 1;
		return `<use href="#${id}" x="${(3 + 2.6 * Math.sin(i * 2.4 + times)).toFixed(1)}" y="${(tall - HEIGHT - i * STEP).toFixed(1)}"${isPart ? ` clip-path="url(#${id}-part)"` : ""}/>`;
	});
	const clip = `<clipPath id="${id}-part"><rect y="-1" width="${(3 + part * 96).toFixed(1)}" height="${tall + 2}"/></clipPath>`;
	const cake = `<g id="${id}"><rect class="rim" width="94" height="${HEIGHT}" rx="5"/><rect class="top" width="94" height="7.4" rx="3.7"/></g>`;
	return `<svg class="stack" viewBox="0 0 100 ${tall.toFixed(1)}" aria-hidden="true"><defs>${cake}${clip}</defs>${cakes.join("")}</svg>`;
}
