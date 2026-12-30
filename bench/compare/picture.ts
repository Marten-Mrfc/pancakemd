import { crc32, deflateSync } from "node:zlib";

export type Color = [number, number, number];

export function hsl(hue: number, saturation: number, light: number): Color {
	const channel = (n: number) => {
		const k = (n + hue / 30) % 12;
		return Math.round(255 * (light - saturation * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
	};
	return [channel(0), channel(8), channel(4)];
}

function chunk(name: string, data: Uint8Array): Buffer {
	const body = Buffer.concat([Buffer.from(name), data]);
	const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
	length.writeUInt32BE(data.length);
	sum.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, sum]);
}

/** Looks like a screenshot to a converter: soft areas, sharp edges, and other ones in every picture. */
export function png(width: number, height: number, from: Color, to: Color, seed: number): Uint8Array {
	const rows = Buffer.alloc((width * 3 + 1) * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const box = (Math.floor(x / 90) * 7 + Math.floor(y / 60) * 13 + seed) % 5 === 0 ? 0.35 : 0;
			const part = Math.min(1, (x + y) / (width + height) + box);
			const at = y * (width * 3 + 1) + 1 + x * 3;
			for (let c = 0; c < 3; c++) {
				rows[at + c] = (from[c] ?? 0) + ((to[c] ?? 0) - (from[c] ?? 0)) * part;
			}
		}
	}
	const size = Buffer.alloc(13);
	size.writeUInt32BE(width);
	size.writeUInt32BE(height, 4);
	size.set([8, 2], 8);
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", size), chunk("IDAT", deflateSync(rows)), chunk("IEND", new Uint8Array())]);
}
