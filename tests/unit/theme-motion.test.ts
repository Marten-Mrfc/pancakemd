import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const THEME = join(import.meta.dir, "../../packages/pancakemd/theme");
const RULE = /([^{}]+)\{([^{}]*)\}/g;
const MOVES = /(?:^|[\s;])(?:animation(?:-name)?|translate|transform|scale|rotate)\s*:/;

/** Motion answers an action, and passing by with the mouse is not one. */
test("nothing in the theme moves because the mouse is over it", () => {
	const files = [THEME, join(THEME, "styles")].flatMap((folder) =>
		readdirSync(folder)
			.filter((name) => name.endsWith(".css"))
			.map((name) => join(folder, name)),
	);
	const moving = files.flatMap((file) =>
		[...readFileSync(file, "utf8").matchAll(RULE)]
			.filter(([, selector = "", body = ""]) => /(?<!:not\([^)]*):hover/.test(selector) && MOVES.test(body))
			.map(([, selector = ""]) => `${file.slice(THEME.length + 1)}: ${selector.trim()}`),
	);
	expect(moving).toEqual([]);
});
