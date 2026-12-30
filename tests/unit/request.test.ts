import { expect, test } from "bun:test";
import { credential, curlText, isText, jsonTokens, readable, requestUrl } from "../../packages/pancakemd/theme/request";

const PAGE = "https://docs.example.com/api/";
const query = (field: object) => requestUrl("https://a.dev", "/x", [{ name: "f", in: "query", value: "", ...field }], PAGE);

test("fills in the path and keeps awkward characters", () => {
	const values = [{ name: "id", in: "path", value: "a/b c?$&" }];
	expect(requestUrl("https://a.dev/v1/", "/pets/{id}/x", values, PAGE)).toBe("https://a.dev/v1/pets/a%2Fb%20c%3F%24%26/x");
});

test("a relative server starts at the website of the page", () => {
	expect(requestUrl("/v1", "/pets", [], PAGE)).toBe("https://docs.example.com/v1/pets");
	expect(requestUrl("/", "/pets", [], PAGE)).toBe("https://docs.example.com/pets");
});

test("writes lists and objects the way the API reads them", () => {
	expect(query({ value: "a, b,", type: "array" })).toBe("https://a.dev/x?f=a&f=b");
	expect(query({ value: "a, b", type: "array", joined: true })).toBe("https://a.dev/x?f=a%2Cb");
	expect(query({ value: '{"a":1}', type: "object" })).toBe("https://a.dev/x?a=1");
	expect(query({ value: '{"a":1}', type: "object", deep: true })).toBe("https://a.dev/x?f%5Ba%5D=1");
	expect(query({ value: '{"a":1,"b":2}', type: "object", joined: true })).toBe("https://a.dev/x?f=a%2C1%2Cb%2C2");
});

test("credentials get their prefix once", () => {
	expect(credential(" abc ", "Bearer")).toBe("Bearer abc");
	expect(credential("bearer abc", "Bearer")).toBe("bearer abc");
	expect(credential("me:pässword", "Basic")).toBe("Basic bWU6cMOkc3N3b3Jk");
	expect(credential("bWU6eA==", "Basic")).toBe("Basic bWU6eA==");
	expect(credential("key")).toBe("key");
});

test("answers keep numbers that JavaScript cannot hold", () => {
	expect(readable('{"a":1}')).toBe('{\n  "a": 1\n}');
	expect(readable('{"id":12345678901234567890}')).toBe('{"id":12345678901234567890}');
	expect(readable("not json")).toBe("not json");
	expect(["", "application/problem+json", "text/csv", "image/png"].map(isText)).toEqual([true, true, true, false]);
});

test("a curl command cannot be broken by a quote", () => {
	const headers: [string, string][] = [["Authorization", "Bearer it's"]];
	expect(curlText({ method: "GET", url: "https://a.dev/x", headers })).toBe("curl 'https://a.dev/x' \\\n  -H 'Authorization: Bearer it'\\''s'");
	const form = { isMultipart: true, fields: [["photo", new File([], "a.png")], ["alt", "@cat"]] as [string, string | File][] };
	expect(curlText({ method: "PUT", url: "https://a.dev/x", headers: [], form })).toBe("curl -X PUT 'https://a.dev/x' \\\n  -F 'photo=@a.png' \\\n  --form-string 'alt=@cat'");
});

test("finds the parts of JSON", () => {
	const text = '{"a\\"b": [true, -1.5e3, "x: 1"]}';
	expect(jsonTokens(text).map(({ kind, start, end }) => [kind, text.slice(start, end)])).toEqual([
		["key", '"a\\"b"'],
		["constant", "true"],
		["constant", "-1.5e3"],
		["string", '"x: 1"'],
	]);
	expect(jsonTokens("plain 12 text")).toEqual([]);
});
