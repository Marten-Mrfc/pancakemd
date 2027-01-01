import type { Child } from "pancakemd";

type Tone = "line" | "strong" | "accent" | "soft" | "box" | "sunk" | "tip" | "warning" | "danger" | "success" | "special" | "on";

/** A line of text, drawn as a bar. */
const text = (x: number, y: number, width: number, tone: Tone = "line", height = 4) => <rect class={`s-${tone}`} x={x} y={y} width={width} height={height} rx={height / 2} />;
const box = (x: number, y: number, width: number, height: number, tone: Tone = "box", round = 5) => (
	<rect class={`s-${tone} s-area`} x={x} y={y} width={width} height={height} rx={round} />
);
const dot = (x: number, y: number, radius: number, tone: Tone = "accent") => <circle class={`s-${tone}`} cx={x} cy={y} r={radius} />;
const path = (d: string, tone: Tone | "ink" = "accent") => <path class={`s-stroke s-${tone}`} d={d} />;
const word = (x: number, y: number, value: string, tone: Tone = "strong", size = 9) => (
	<text class={`s-${tone}`} x={x} y={y} font-size={size}>
		{value}
	</text>
);
const code = (x: number, y: number, ...parts: [width: number, tone?: Tone][]) => {
	let at = x;
	return parts.map(([width, tone]) => {
		const bar = text(at, y, width, tone);
		at += width + 4;
		return bar;
	});
};
const tick = (x: number, y: number, tone: Tone = "on") => path(`M${x - 3} ${y}l2.2 2.4 4-4.6`, tone);
const down = (x: number, y: number) => path(`M${x - 3} ${y - 1.5}l3 3 3-3`, "ink");
const right = (x: number, y: number) => path(`M${x - 1.5} ${y - 3}l3 3-3 3`, "ink");

/** What a component looks like at a glance, by the name of its page. 160 by 90. */
export const SKETCHES: Record<string, () => Child> = {
	asides: () => [
		box(24, 14, 112, 28, "tip"),
		dot(35, 24, 4, "tip"),
		text(44, 22, 34, "tip"),
		text(44, 31, 78, "tip", 3),
		box(24, 48, 112, 28, "warning"),
		dot(35, 58, 4, "warning"),
		text(44, 56, 26, "warning"),
		text(44, 65, 66, "warning", 3),
	],
	tabs: () => [
		box(24, 16, 112, 58),
		path("M24 34h112", "line"),
		text(34, 24, 22, "accent"),
		path("M32 34h26"),
		text(66, 24, 20),
		text(96, 24, 24),
		text(34, 44, 86),
		text(34, 53, 72),
		text(34, 62, 48),
	],
	steps: () => [
		path("M37 24v44", "line"),
		...[18, 45, 72].map((y, i) => [dot(37, y, 7.5, i === 0 ? "accent" : "box"), word(34.6, y + 3.1, String(i + 1), i === 0 ? "on" : "strong", 8.5)]),
		...[18, 45, 72].map((y, i) => [text(54, y - 6, [44, 32, 52][i] ?? 0, "strong"), text(54, y + 3, [76, 84, 66][i] ?? 0)]),
	],
	"code-blocks": () => [
		box(24, 14, 112, 62),
		box(24.5, 36, 111, 11, "soft", 0),
		code(34, 24, [16, "accent"], [30, "strong"], [12]),
		code(42, 39.5, [22, "special"], [36, "success"]),
		code(42, 53, [14, "accent"], [24, "strong"], [18]),
		code(34, 64, [8, "strong"]),
	],
	cards: () =>
		[24, 63, 102].flatMap((x) => [
			box(x, 20, 34, 50),
			box(x + 6, 27, 9, 9, x === 24 ? "accent" : "soft", 2.5),
			text(x + 6, 43, 20, "strong"),
			text(x + 6, 52, 22, "line", 3),
			text(x + 6, 58, 15, "line", 3),
		]),
	tables: () => [
		text(26, 17, 22, "strong"),
		text(66, 17, 18, "strong"),
		path("M88 20.5l2.5-3 2.5 3z", "ink"),
		text(108, 17, 24, "strong"),
		...[28, 43, 58, 73].map((y) => path(`M24 ${y}h112`, "line")),
		...[34, 49, 64].flatMap((y, i) => [text(26, y, [28, 20, 25][i] ?? 0), text(66, y, [16, 24, 12][i] ?? 0), text(108, y, [22, 14, 26][i] ?? 0)]),
	],
	details: () => [
		box(24, 14, 112, 62),
		down(35, 24),
		text(44, 22, 48, "strong"),
		text(44, 32, 80, "line", 3),
		text(44, 38, 62, "line", 3),
		path("M24 47h112M24 61.5h112", "line"),
		right(35, 54),
		text(44, 52, 38, "strong"),
		right(35, 69),
		text(44, 67, 54, "strong"),
	],
	columns: () =>
		[24, 86].flatMap((x) => [text(x, 20, 28, "strong", 5), ...[32, 41, 50, 59, 68].map((y, i) => text(x, y, [50, 46, 50, 42, 24][i] ?? 0))]),
	"badges-and-icons": () => [
		box(26, 20, 34, 14, "soft", 4),
		text(33, 25, 20, "accent"),
		box(66, 20, 30, 14, "warning", 4),
		text(73, 25, 16, "warning"),
		box(102, 20, 32, 14, "danger", 4),
		text(109, 25, 18, "danger"),
		path("M32 62l8-14 8 14z"),
		<circle class="s-stroke s-accent" cx="71" cy="55" r="8" />,
		path("M71 55v4M71 51v.1"),
		path("M96 47h14v16h-14zM96 52h14"),
		path("M126 47l2.6 5.2 5.8.8-4.2 4 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4 5.8-.8z"),
	],
	"keys-and-commands": () => [
		box(30, 18, 34, 24),
		word(34.6, 33.5, "Ctrl", "strong", 10),
		word(70, 34, "+", "strong", 11),
		box(82, 18, 24, 24),
		word(90, 33.8, "K", "strong", 11),
		box(30, 52, 100, 20),
		word(38, 65.2, "$", "accent", 9),
		code(48, 60, [18, "strong"], [30]),
		path("M117 58h6v8h-6z", "ink"),
	],
	"quotes-and-buttons": () => [
		path("M28 16v26", "accent"),
		text(36, 18, 88, "strong"),
		text(36, 27, 66, "strong"),
		text(36, 37, 30, "line", 3),
		box(28, 54, 50, 20, "accent"),
		text(45, 62, 24, "on"),
		path("M36 60v6M33.5 64l2.5 2.5 2.5-2.5", "on"),
		...(["success", "warning", "special"] as const).map((tone, i) => dot(98 + i * 16, 64, 7, tone)),
	],
	files: () => [
		path("M35 26v46M35 38h8M35 54h8M35 70h8M55 46", "line"),
		path("M29 16h5l2 3h8v8h-15z", "accent"),
		text(50, 20, 32, "strong"),
		...[38, 54, 70].flatMap((y, i) => [path(`M47 ${y - 5}h5l3 3v7h-8z`, "ink"), text(62, y - 2, [44, 30, 52][i] ?? 0, i === 1 ? "accent" : "line")]),
	],
	"code-groups": () => [
		box(24, 14, 112, 62),
		box(24.5, 14.5, 111, 17, "sunk", 4.5),
		path("M24 32h112", "line"),
		text(33, 21, 20, "accent"),
		path("M30 32h26"),
		text(64, 21, 18),
		text(92, 21, 18),
		code(34, 42, [8, "special"], [24, "strong"], [32, "success"]),
		code(34, 52, [8, "special"], [18, "strong"], [22]),
		code(34, 62, [8, "special"], [30, "strong"]),
	],
	"tested-code": () => [
		box(24, 14, 112, 36),
		code(34, 24, [16, "accent"], [30, "strong"], [14]),
		code(34, 34, [10, "special"], [26, "strong"], [22, "success"]),
		box(24, 56, 112, 20, "sunk"),
		text(34, 64, 46, "strong"),
		dot(122, 66, 6, "success"),
		tick(122, 66),
	],
	playground: () => [
		box(24, 12, 112, 66),
		code(33, 21, [16, "special"], [26, "strong"], [14, "success"]),
		code(33, 31, [12, "special"], [20, "strong"]),
		path("M58 29v8", "accent"),
		path("M24 43h112", "line"),
		box(33, 52, 40, 17, "accent", 4),
		text(43, 58.5, 20, "on"),
	],
	tour: () => [
		box(18, 14, 72, 62),
		box(18.5, 32, 71, 19, "soft", 0),
		path("M18.5 32v19"),
		code(27, 22, [14, "accent"], [26]),
		code(27, 35.5, [20, "special"], [28, "strong"]),
		code(27, 43.5, [32, "strong"], [12, "success"]),
		code(27, 57, [18], [24]),
		code(27, 65.5, [12]),
		dot(106, 41, 7.5),
		word(103.6, 44.1, "2", "on", 8.5),
		text(118, 34, 26, "strong"),
		text(118, 43, 24, "line", 3),
		text(118, 49, 18, "line", 3),
	],
	diagrams: () => [
		box(22, 34, 34, 22, "soft"),
		text(30, 43, 18, "accent"),
		path("M56 45h12M80 27h20M80 63h20M68 45v-13q0-5 5-5h7M68 45v13q0 5 5 5h7", "ink"),
		path("M97 24l3 3-3 3M97 60l3 3-3 3", "ink"),
		box(102, 16, 36, 22),
		text(110, 25, 20, "strong"),
		box(102, 52, 36, 22),
		text(110, 61, 16, "strong"),
	],
	try: () => [
		text(26, 17, 26, "line", 3),
		box(26, 23, 72, 16),
		text(33, 29, 30, "accent"),
		path("M66 27v8", "accent"),
		box(26, 48, 108, 26),
		word(34, 64.5, "$", "strong", 9),
		code(44, 59, [16, "strong"], [22], [30, "accent"]),
		path("M78 66h30", "accent"),
	],
	logs: () => [
		box(24, 14, 112, 62),
		...(["success", "success", "warning", "danger"] as const).flatMap((tone, i) => [
			box(34, 21 + i * 13, 14, 7, tone, 2),
			text(54, 22.5 + i * 13, 14),
			text(73, 22.5 + i * 13, [48, 36, 52, 42][i] ?? 0, i > 1 ? "strong" : "line"),
		]),
	],
	replay: () => [
		box(24, 14, 112, 62),
		dot(33, 22, 2, "line"),
		dot(40, 22, 2, "line"),
		dot(47, 22, 2, "line"),
		word(33, 41, "$", "accent", 9),
		text(43, 35.5, 40, "strong"),
		text(33, 46, 62),
		text(33, 54, 46),
		word(33, 69, "$", "accent", 9),
		box(43, 61, 5, 9, "accent", 1),
	],
	math: () => [
		<text class="s-strong s-serif" x="80" y="56" font-size="31" text-anchor="middle">
			<tspan font-style="italic">E</tspan> = <tspan font-style="italic">mc</tspan>
			<tspan class="s-accent" dy="-11" font-size="18">
				2
			</tspan>
		</text>,
	],
	video: () => [
		box(26, 13, 108, 64),
		<circle class="s-accent" cx="80" cy="39" r="13" />,
		<path class="s-on" d="M76.5 32.5v13l10-6.5z" />,
		text(35, 65, 90, "line", 3),
		text(35, 65, 34, "accent", 3),
		dot(69, 66.5, 3.5),
	],
	compare: () => [
		box(26, 13, 108, 64),
		<path class="s-soft" d="M31 13.5h49v63h-49a4.5 4.5 0 0 1-4.5-4.5v-54a4.5 4.5 0 0 1 4.5-4.5z" />,
		path("M36 62l14-18 11 12 7-7 12 13", "accent"),
		path("M80 62l3 0M83 60l9-11 9 9 8-14 15 18", "line"),
		path("M80 13v64"),
		dot(80, 45, 8),
		path("M77.5 42l-3 3 3 3M82.5 42l3 3-3 3", "on"),
	],
	hotspots: () => [
		box(26, 13, 108, 64),
		path("M26 26h108", "line"),
		text(34, 18, 24, "line", 3),
		box(34, 33, 40, 36, "sunk", 3),
		text(82, 36, 40),
		text(82, 46, 32),
		box(82, 58, 28, 11, "sunk", 3),
		...([[74, 34], [118, 38], [108, 60]] as const).flatMap(([x, y], i) => [dot(x, y, 7, i === 0 ? "accent" : "strong"), word(x - 2.4, y + 3, String(i + 1), "on", 8)]),
	],
	chart: () => [
		path("M28 74h106", "line"),
		path("M28 54h106M28 34h106", "line"),
		...[34, 22, 44, 30, 54].map((height, i) => box(35 + i * 20, 74 - height, 12, height, i === 4 ? "accent" : "soft", 2)),
	],
	audience: () => [
		box(30, 15, 100, 18, "sunk"),
		box(32, 17, 32, 14, "box", 4),
		text(39, 22, 18, "accent"),
		text(74, 22, 16),
		text(105, 22, 16),
		text(30, 46, 98, "strong"),
		text(30, 56, 84),
		text(30, 66, 56),
	],
	wizard: () => [
		text(38, 14, 84, "strong", 5),
		...[27, 45, 63].flatMap((y, i) => [
			box(38, y, 84, 14, i === 1 ? "soft" : "box", 4),
			text(47, y + 5, [38, 48, 30][i] ?? 0, i === 1 ? "accent" : "line"),
			i === 1 && path(`M112 ${y + 4}l3 3-3 3`),
		]),
	],
	decide: () => [
		box(24, 14, 112, 62),
		path("M24 29h112M24 44h112M24 60h112", "line"),
		box(24.5, 44.5, 111, 15, "soft", 0),
		text(33, 20, 20, "strong"),
		text(72, 20, 16, "strong"),
		text(106, 20, 20, "strong"),
		...[35, 66].flatMap((y) => [text(33, y, 24), text(72, y, 18), text(106, y, 14)]),
		text(33, 50, 26, "accent"),
		text(72, 50, 22, "accent"),
		tick(112, 52, "accent"),
	],
	checklist: () =>
		[18, 38, 58].flatMap((y, i) => [
			box(34, y, 13, 13, i < 2 ? "accent" : "box", 3.5),
			i < 2 && tick(40.5, y + 6.5),
			text(56, y + 4.5, [62, 48, 70][i] ?? 0, i < 2 ? "line" : "strong"),
		]),
	quiz: () => [
		text(32, 15, 78, "strong", 5),
		...[29, 46, 63].flatMap((y, i) => [
			box(32, y, 96, 13, i === 1 ? "success" : "box", 4),
			<circle class={i === 1 ? "s-success s-mark" : "s-stroke s-line"} cx="41" cy={y + 6.5} r="3" />,
			text(50, y + 4.5, [44, 36, 52][i] ?? 0, i === 1 ? "success" : "line"),
			i === 1 && tick(119, y + 6.5, "success"),
		]),
	],
	flow: () => [
		path("M49 45h20M91 45h20", "ink"),
		path("M66 42l3 3-3 3M108 42l3 3-3 3", "ink"),
		path("M124 34q-44-26-88 0M39 30l-3 4 5 1", "line"),
		dot(36, 45, 11, "box"),
		tick(36, 45, "accent"),
		dot(80, 45, 11, "accent"),
		dot(80, 45, 3.5, "on"),
		dot(124, 45, 11, "box"),
		text(27, 64, 18),
		text(70, 64, 20, "accent"),
		text(114, 64, 20),
	],
	spoiler: () => [
		text(28, 15, 96, "strong"),
		box(28, 26, 104, 34, "sunk"),
		<g class="s-hidden">{[text(36, 33, 84), text(36, 41, 72), text(36, 49, 50)]}</g>,
		path("M66 43q14-14 28 0q-14 14-28 0z"),
		dot(80, 43, 3.5),
		text(28, 70, 70),
	],
	fields: () => [
		...[16, 47].flatMap((y, i) => [text(26, y, i ? 22 : 30, "accent"), text(i ? 54 : 62, y, 18, "line", 3), text(36, y + 11, 92), text(36, y + 19, i ? 60 : 74)]),
		box(108, 13, 26, 9, "soft", 3),
		text(113, 16.2, 16, "accent", 3),
		path("M24 40h112", "line"),
	],
	demo: () => [
		box(24, 12, 112, 66),
		box(55, 21, 50, 16, "accent"),
		text(66, 27, 28, "on"),
		<path class="s-sunk" d="M24.5 46h111v27a4.5 4.5 0 0 1-4.5 4.5h-102a4.5 4.5 0 0 1-4.5-4.5z" />,
		path("M24 46h112", "line"),
		code(34, 54, [22, "special"], [34, "strong"], [14]),
		code(34, 65, [12, "special"]),
	],
	glossary: () => [
		text(26, 16, 34),
		text(64, 16, 28, "accent"),
		path("M64 23h28", "accent"),
		text(96, 16, 34),
		<path class="s-box" d="M42 32h30l6-6 6 6h34a4 4 0 0 1 4 4v36a4 4 0 0 1-4 4h-76a4 4 0 0 1-4-4v-36a4 4 0 0 1 4-4z" />,
		text(47, 40, 32, "strong"),
		text(47, 51, 64),
		text(47, 60, 48),
	],
	changelog: () => [
		path("M44 16v60", "line"),
		...[20, 50].flatMap((y, i) => [
			dot(44, y + 2, 4.5, i ? "line" : "accent"),
			text(24, y, 13, "strong"),
			text(56, y, 34, "strong", 5),
			box(98, y - 2, 26, 9, i ? "warning" : "success", 3),
			text(103, y + 1, 16, i ? "warning" : "success", 3),
			text(56, y + 11, 74),
			text(56, y + 19, 50),
		]),
	],
	"landing-page": () => [
		text(26, 15, 12, "accent"),
		text(94, 15, 12),
		text(112, 15, 12),
		text(128, 15, 8),
		path("M22 24h116", "line"),
		text(26, 34, 46, "strong", 7),
		text(26, 44, 34, "strong", 7),
		text(26, 57, 44, "line", 3),
		box(26, 65, 24, 10, "accent", 3),
		text(31, 68.5, 14, "on", 3),
		text(56, 68.5, 16, "accent", 3),
		box(86, 33, 50, 42),
		code(93, 41, [10, "special"], [20, "strong"]),
		code(93, 50, [22, "success"]),
		code(93, 59, [8, "accent"], [14]),
	],
	api: () => [
		box(20, 14, 22, 11, "success", 3),
		text(25, 18, 12, "success", 3),
		text(48, 17.5, 40, "strong"),
		text(20, 34, 60),
		text(20, 43, 50),
		text(20, 57, 26, "accent"),
		text(20, 66, 54),
		box(92, 14, 50, 62),
		code(99, 22, [8, "special"], [18, "strong"]),
		code(99, 31, [28, "success"]),
		path("M92 42h50", "line"),
		code(99, 49, [6, "strong"]),
		code(104, 57, [12, "accent"], [14, "success"]),
		code(104, 65, [16, "accent"], [8, "special"]),
	],
};
