import { afterAll, beforeAll, expect, test } from "bun:test";
import { hostedResults } from "../../packages/pancakemd/theme/search-hosted";

const scope = globalThis as { location?: unknown };
const before = scope.location;

beforeAll(() => {
	scope.location = { origin: "https://docs.example.com" };
});

afterAll(() => {
	scope.location = before;
});

test("results of a hosted search lead to pages, and never run a script", async () => {
	const urls = ["https://docs.example.com/manual/start/", "https://other.example.com/a", "javascript:alert(1)"];
	const { pages } = await hostedResults(() => urls.map((url) => ({ title: "A", url })), "a", "/manual/");
	expect(pages.map(({ url }) => url)).toEqual(["start/", "https://other.example.com/a", ""]);
});
