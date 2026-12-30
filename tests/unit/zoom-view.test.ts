import { expect, test } from "bun:test";
import { clampView, zoomAt } from "../../packages/pancakemd/theme/zoom-view";

const limits = { width: 800, height: 400, screenWidth: 1000, screenHeight: 800, natural: 1200 };

test("the point under the pointer stays where it is", () => {
	const view = zoomAt({ scale: 1, x: 0, y: 0 }, 2, { x: 100, y: -50 });
	expect(view).toEqual({ scale: 2, x: -100, y: 50 });
	const back = zoomAt(view, 1, { x: 100, y: -50 });
	expect(back).toEqual({ scale: 1, x: 0, y: 0 });
});

test("stays between the fitted size and the maximum, and on the screen", () => {
	expect(clampView({ scale: 0.2, x: 50, y: 50 }, limits)).toEqual({ scale: 1, x: 0, y: 0 });
	expect(clampView({ scale: 9, x: 9999, y: -9999 }, limits)).toEqual({ scale: 3, x: 700, y: -200 });
	expect(clampView({ scale: 99, x: 0, y: 0 }, { ...limits, natural: 4000 }).scale).toBe(10);
});
