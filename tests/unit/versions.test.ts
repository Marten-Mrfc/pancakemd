import { describe, expect, test } from "bun:test";
import { editionLinks } from "../../packages/pancakemd/src/versions/links";
import { resolveVersions } from "../../packages/pancakemd/src/versions/resolve";

const en = { code: "en", label: "English", dir: "ltr" as const };
const nl = { code: "nl", label: "Nederlands", dir: "ltr" as const };

describe("resolveVersions", () => {
	test("the order says which versions are old and which are still to come", () => {
		expect(resolveVersions(["next", { label: "2.0" }, "v1.0", { label: "0.9", href: "https://old.dev" }])).toMatchObject([
			{ label: "next", ref: "next", path: "next", status: "next" },
			{ label: "2.0", path: "", status: "current" },
			{ label: "1.0", ref: "v1.0", path: "1.0", status: "old" },
			{ label: "0.9", href: "https://old.dev", status: "old" },
		]);
	});

	test("a label becomes a safe folder", () => {
		const [, old] = resolveVersions([{ label: "2" }, { label: "../1.x (LTS)", ref: "a" }]);
		expect(old?.path).toBe("1.x-lts");
	});

	test("mistakes say what to write", () => {
		expect(() => resolveVersions(["v1"])).toThrow('exactly one entry without "ref"');
		expect(() => resolveVersions([{ label: "2" }, { label: "1" }])).toThrow('exactly one entry without "ref"');
		expect(() => resolveVersions([{ label: "2" }, "v1", { label: "1", ref: "x" }])).toThrow('published at "1"');
		expect(() => resolveVersions([{ label: "2" }, { label: "_pancakemd", ref: "x" }])).toThrow('Add a "path"');
	});
});

describe("editionLinks", () => {
	const versions = resolveVersions([{ label: "2" }, "v1", { label: "0", href: "https://old.dev" }]);
	const links = editionLinks({
		versions,
		list: [
			{ base: "/", version: 0, language: en, routes: ["/", "/a/", "/new/"], untranslated: [] },
			{ base: "/nl/", version: 0, language: nl, routes: ["/", "/a/", "/new/"], untranslated: ["/new/"] },
			{ base: "/1/", version: 1, language: en, routes: ["/", "/a/"], untranslated: [] },
		],
	});

	test("stay on the page when it exists in the other version", () => {
		expect(links(1, "/a/").versions).toMatchObject([
			{ label: "2", href: "/nl/a/", exists: true, current: true },
			{ label: "1", href: "/1/a/", exists: true, current: false },
			{ label: "0", href: "https://old.dev", external: true },
		]);
		expect(links(0, "/new/").versions[1]).toMatchObject({ href: "/1/", exists: false });
	});

	test("say which languages have a translation", () => {
		expect(links(0, "/new/").languages).toMatchObject([
			{ code: "en", translated: true, current: true },
			{ code: "nl", href: "/nl/new/", translated: false },
		]);
		expect(links(2, "/a/").languages).toEqual([]);
	});

	test("are empty on a site with one edition", () => {
		expect(editionLinks({ versions: [], list: [] })(0, "/")).toEqual({ versions: [], languages: [] });
	});
});
