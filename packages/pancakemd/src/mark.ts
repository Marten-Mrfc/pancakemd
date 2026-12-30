/** The pancake of our logo, with butter as a hat and two text cursors as eyes. Two rows of dots fit in one line. */
const DOTS = [
	"...BBBB...",
	".PPPPPPPP.",
	"PPPEPPEPPP",
	"PPPEPPEPPP",
	".RRRRRRRR.",
	"..........",
];

export const LOGO_WIDTH = 10;

/** Butter, pancake, rim and eyes: exact, of 256 colours and of 16. The nearest of 256 by numbers makes the pancake pink. */
const COLORS: Record<string, [exact: string, indexed: number, plain: number]> = {
	B: ["79;125;245", 69, 94],
	P: ["246;177;60", 214, 93],
	R: ["208;124;28", 172, 33],
	E: ["20;22;27", 233, 30],
};

/** The code for a dot as the colour of a character, or of what is behind it. */
function code(dot: string, isBehind: boolean): string {
	const [exact, indexed, plain] = COLORS[dot] as [string, number, number];
	const depth = Bun.color("#4f7df5", "ansi") ?? "";
	const layer = isBehind ? 48 : 38;
	if (depth.includes("[38;2;")) {
		return `\x1b[${layer};2;${exact}m`;
	}
	return depth.includes("[38;5;") ? `\x1b[${layer};5;${indexed}m` : `\x1b[${plain + (isBehind ? 10 : 0)}m`;
}

function cell(above: string, below: string): string {
	if (above === below) {
		return above === "." ? " " : `${code(above, true)} \x1b[49m`;
	}
	if (above === "." || below === ".") {
		return `${code(above === "." ? below : above, false)}${above === "." ? "▄" : "▀"}\x1b[39m`;
	}
	return `${code(above, false)}${code(below, true)}▀\x1b[39;49m`;
}

/** The logo as three lines, each of the same width. */
export function logo(): string[] {
	return [0, 2, 4].map((row) => [...(DOTS[row] as string)].map((above, x) => cell(above, DOTS[row + 1]?.[x] ?? ".")).join(""));
}
