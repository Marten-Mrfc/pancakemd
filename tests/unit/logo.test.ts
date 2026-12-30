import { expect, test } from "bun:test";
import { svgSize } from "../../packages/pancakemd/src/logo";

test("an svg gets its size from width and height, else from its view box", () => {
	expect(svgSize('<?xml version="1.0"?><svg viewBox="0 0 10 20" width="30px" height="40">')).toEqual({ width: 30, height: 40 });
	expect(svgSize('<svg viewBox="-1 -2 34 36"><path d="M0"/></svg>')).toEqual({ width: 34, height: 36 });
	expect(svgSize("<svg viewBox='0,0,8,4' width='100%'>")).toEqual({ width: 8, height: 4 });
	expect(svgSize("<svg><rect width='3' height='4'/></svg>")).toBeUndefined();
});
