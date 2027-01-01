import { expect, test } from "bun:test";
import { jsonMistake, yamlMistake } from "../../packages/pancakemd/src/commands/code-syntax";

test("JSON that people can copy, also with comments and a last comma", () => {
	for (const code of ['{ "a": [1, -2.5e3, true, null,], }', '// tsconfig.json\n{ "a": {} /* b */ }', '# import_map.json\n{}', '{ "url": "https://example.com//x", "q": "\\"" }', '{ "a": 1 }\n{ "b": 2 }', '"scripts": {\n  "a": "b"']) {
		expect(jsonMistake(code)).toBeUndefined();
	}
});

test("JSON with something to fill in is no mistake", () => {
	for (const code of ['{ "id": <your id> }', '{ "id": string }', '{ "port": $PORT }']) {
		expect(jsonMistake(code)).toBeUndefined();
	}
});

test("the line and the reason of a mistake in JSON", () => {
	const found = (code: string) => {
		const { line, message } = jsonMistake(code) ?? {};
		return `${line} ${message?.replace("this is not valid JSON: ", "")}`;
	};
	expect(found('{\n  "a": 1\n  "b": 2\n}')).toBe('1 a comma is missing before "b":');
	expect(found('{\n  "a": 1,\n  "b: 2\n}')).toBe("2 the closing quote of this text is missing");
	expect(found('{\n  "a": [1, 2\n}')).toBe("2 [ is closed with }");
	expect(found('{\n  "a": {}\n')).toBe("0 { is never closed");
	expect(found("{\n  a: 1\n}")).toBe("1 a name in JSON needs double quotes");
	expect(found('{ "a": 1 }\n}')).toBe("1 this } closes nothing");
});

test("the line of a mistake in YAML", () => {
	expect(yamlMistake("a: 1\nb:\n  - c\n")).toBeUndefined();
	expect(yamlMistake("spec:\n  url: '<target'>\n  on: true\n")?.line).toBe(1);
});
