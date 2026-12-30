/** For each version from 1: the codewords of data in each block, and how many blocks there are. At the lowest error correction, which a screen needs no more than. */
const BLOCKS: [data: number, count: number][] = [[19, 1], [34, 1], [55, 1], [80, 1], [108, 1], [68, 2]];
/** Codewords for error correction in each block. */
const CORRECTION = [7, 10, 15, 20, 26, 18];
const LOWEST = 1;

/** Powers of 2 in the field of 256 numbers that the code calculates with, and the way back. */
const POWERS = new Uint8Array(255);
const LOGS = new Uint8Array(256);
for (let i = 0, value = 1; i < 255; i++) {
	POWERS[i] = value;
	LOGS[value] = i;
	value = (value << 1) ^ (value > 127 ? 0x11d : 0);
}
const multiply = (a: number, b: number) => (a === 0 || b === 0 ? 0 : (POWERS[((LOGS[a] as number) + (LOGS[b] as number)) % 255] as number));

/** The rest of a division by the polynomial for this many codewords. */
function correction(data: number[], length: number): number[] {
	let divisor = [1];
	for (let i = 0; i < length; i++) {
		const next = [...divisor, 0];
		divisor.forEach((value, j) => (next[j + 1] = (next[j + 1] as number) ^ multiply(value, POWERS[i] as number)));
		divisor = next;
	}
	const rest = [...data, ...new Array<number>(length).fill(0)];
	for (let i = 0; i < data.length; i++) {
		const factor = rest[i] as number;
		divisor.forEach((value, j) => (rest[i + j] = (rest[i + j] as number) ^ multiply(value, factor)));
	}
	return rest.slice(data.length);
}

function codewords(bytes: Uint8Array, version: number): number[] {
	const [size, count] = BLOCKS[version - 1] as [number, number];
	const bits = `0100${bytes.length.toString(2).padStart(8, "0")}${[...bytes].map((byte) => byte.toString(2).padStart(8, "0")).join("")}0000`;
	const data = bits.match(/.{1,8}/g)?.map((byte) => Number.parseInt(byte.padEnd(8, "0"), 2)) ?? [];
	for (let i = 0; data.length < size * count; i++) {
		data.push(i % 2 === 0 ? 0xec : 0x11);
	}
	const blocks = Array.from({ length: count }, (_, i) => data.slice(i * size, (i + 1) * size));
	const checks = blocks.map((block) => correction(block, CORRECTION[version - 1] as number));
	return [blocks, checks].flatMap((parts) => (parts[0] ?? []).flatMap((_, i) => parts.map((part) => part[i] as number)));
}

const MASKS: ((x: number, y: number) => boolean)[] = [
	(x, y) => (x + y) % 2 === 0,
	(_, y) => y % 2 === 0,
	(x) => x % 3 === 0,
	(x, y) => (x + y) % 3 === 0,
	(x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
	(x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
	(x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
	(x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Fifteen bits that say how the code was made, with their own error correction. */
function format(mask: number): number {
	const data = (LOWEST << 3) | mask;
	let rest = data;
	for (let i = 0; i < 10; i++) {
		rest = (rest << 1) ^ ((rest >> 9) * 0x537);
	}
	return ((data << 10) | rest) ^ 0x5412;
}

/** How hard a pattern is to read: long runs, squares of one colour, and more dark than light. */
function penalty(dark: boolean[][]): number {
	const size = dark.length;
	const lines = [...dark, ...dark.map((_, x) => dark.map((row) => row[x] as boolean))].map((line) => line.map((on) => (on ? "1" : "0")).join(""));
	let score = 0;
	for (const line of lines) {
		for (const [run] of line.matchAll(/0{5,}|1{5,}/g)) {
			score += run.length - 2;
		}
		score += 40 * (line.match(/(?=00001011101|10111010000)/g)?.length ?? 0);
	}
	for (let y = 1; y < size; y++) {
		for (let x = 1; x < size; x++) {
			const on = dark[y]?.[x];
			score += on === dark[y]?.[x - 1] && on === dark[y - 1]?.[x] && on === dark[y - 1]?.[x - 1] ? 3 : 0;
		}
	}
	const part = dark.flat().filter(Boolean).length / size ** 2;
	return score + 10 * Math.floor(Math.abs(part - 0.5) * 20);
}

/** A QR code for a short text, as rows of dots. Undefined for a text that is too long for a terminal. */
export function qrCode(text: string): boolean[][] | undefined {
	const bytes = new TextEncoder().encode(text);
	const version = BLOCKS.findIndex(([size, count]) => bytes.length + 2 <= size * count) + 1;
	if (version === 0) {
		return undefined;
	}
	const size = version * 4 + 17;
	const dots: (boolean | undefined)[][] = Array.from({ length: size }, () => new Array(size).fill(undefined));
	const set = (x: number, y: number, on: boolean) => {
		if (x >= 0 && y >= 0 && x < size && y < size) {
			(dots[y] as boolean[])[x] = on;
		}
	};
	const square = (cx: number, cy: number, radius: number, isLight: (distance: number) => boolean) => {
		for (let y = -radius; y <= radius; y++) {
			for (let x = -radius; x <= radius; x++) {
				set(cx + x, cy + y, !isLight(Math.max(Math.abs(x), Math.abs(y))));
			}
		}
	};
	const writeFormat = (mask: number) => {
		const bits = format(mask);
		for (let i = 0; i < 15; i++) {
			const on = ((bits >> i) & 1) === 1;
			set(8, i < 6 ? i : i < 8 ? i + 1 : size - 15 + i, on);
			set(i < 8 ? size - 1 - i : i === 8 ? 7 : 14 - i, 8, on);
		}
		set(8, size - 8, true);
	};
	for (let i = 8; i < size - 8; i++) {
		set(i, 6, i % 2 === 0);
		set(6, i, i % 2 === 0);
	}
	for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
		square(x, y, 4, (distance) => distance === 2 || distance === 4);
	}
	if (version > 1) {
		square(size - 7, size - 7, 2, (distance) => distance === 1);
	}
	writeFormat(0);

	const free = dots.map((row) => row.map((dot) => dot === undefined));
	const bits = codewords(bytes, version).map((word) => word.toString(2).padStart(8, "0")).join("");
	let at = 0;
	for (let right = size - 1; right > 0; right -= 2) {
		right -= right === 6 ? 1 : 0;
		const isUp = ((right + 1) & 2) === 0;
		for (let step = 0; step < size; step++) {
			const y = isUp ? size - 1 - step : step;
			for (const x of [right, right - 1]) {
				if (free[y]?.[x]) {
					set(x, y, bits[at++] === "1");
				}
			}
		}
	}
	const masked = MASKS.map((mask, number) => {
		writeFormat(number);
		return dots.map((row, y) => row.map((dot, x) => (free[y]?.[x] ? dot !== mask(x, y) : dot === true)));
	});
	return masked.map((dark) => ({ dark, score: penalty(dark) })).sort((a, b) => a.score - b.score)[0]?.dark;
}

/** The code for a terminal, two rows of dots in each line. Always dark on white, because not every phone reads it the other way around. */
export function qrLines(text: string): string[] | undefined {
	const dots = qrCode(text);
	if (!dots) {
		return undefined;
	}
	const margin = 2;
	const isDark = (x: number, y: number) => dots[y - margin]?.[x - margin] === true;
	const width = dots.length + margin * 2;
	return Array.from({ length: Math.ceil(width / 2) }, (_, line) => {
		const cells = Array.from({ length: width }, (_, x) => {
			const [top, bottom] = [isDark(x, line * 2), isDark(x, line * 2 + 1)];
			return top ? (bottom ? "█" : "▀") : bottom ? "▄" : " ";
		});
		return `\x1b[38;5;16;48;5;231m${cells.join("")}\x1b[0m`;
	});
}
