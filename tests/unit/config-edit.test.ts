import { describe, expect, test } from "bun:test";
import { withOption } from "../../packages/pancakemd/src/config-edit";

describe("an option in the text of a config", () => {
	test.each([
		["at the end", 'export default defineConfig({\n\ttitle: "A",\n});\n', 'export default defineConfig({\n\ttitle: "A",\n\tx: 1,\n});\n'],
		["without a comma behind the last one", "export default {\n  title: 'A'\n}\n", "export default {\n  title: 'A',\n  x: 1,\n}\n"],
		["on one line", 'export default { title: "A" };', 'export default { title: "A", x: 1 };'],
		["in an empty one", "export default {};", "export default {\n\tx: 1,\n};"],
		["behind a comment on the last line", 'export default {\n\ttitle: "A", // {x: 2}\n};', 'export default {\n\ttitle: "A", // {x: 2}\n\tx: 1,\n};'],
		["in the place of the old value", "export default {\n\tx: [1, { a: '}' }], // old\n\ty: 2,\n};", "export default {\n\tx: 1, // old\n\ty: 2,\n};"],
		["not inside another option", "export default {\n\ty: { x: 2 },\n};", "export default {\n\ty: { x: 2 },\n\tx: 1,\n};"],
		["behind a function with commas", "export default {\n\ty: (a, b) => `${a}, }`,\n};", "export default {\n\ty: (a, b) => `${a}, }`,\n\tx: 1,\n};"],
		["with the line endings of Windows", 'export default {\r\n\ttitle: "A",\r\n};\r\n', 'export default {\r\n\ttitle: "A",\r\n\tx: 1,\r\n};\r\n'],
	])("%s", (_, before, after) => {
		expect(withOption(before, "x", "1")).toBe(after);
	});

	test("in JSON", () => {
		expect(withOption('{\n  "title": "A"\n}\n', "x", "1", true)).toBe('{\n  "title": "A",\n  "x": 1\n}\n');
	});

	test("leaves a config alone that is not one object", () => {
		expect(withOption("const config = {};\nexport default config;", "x", "1")).toBeUndefined();
		expect(withOption("export default {\n\t// nothing yet\n};", "x", "1")).toBeUndefined();
	});
});
