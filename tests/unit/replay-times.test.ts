import { expect, test } from "bun:test";
import { replayTimes } from "../../packages/pancakemd/theme/replay-times";

test("commands take time to type, output follows, and waiting lines take longer", () => {
	const { times, length } = replayTimes([
		{ typed: 10, text: "pair porch" },
		{ typed: 0, text: "Searching…" },
		{ typed: 0, text: "Found" },
		{ typed: 200, text: "long" },
	]);
	const [command, busy, found, long] = times;
	expect((command?.typeTo ?? 0) - (command?.typeFrom ?? 0)).toBe(450);
	expect(busy?.from).toBeGreaterThan(command?.typeTo ?? 0);
	expect((found?.from ?? 0) - (busy?.from ?? 0)).toBe(1000);
	expect((long?.typeTo ?? 0) - (long?.typeFrom ?? 0)).toBe(1600);
	expect(length).toBeGreaterThan(long?.typeTo ?? 0);
	expect(replayTimes([]).times).toEqual([]);
});
