import { describe, expect, test } from "bun:test";
import { clientWithText } from "../../packages/pancakemd/src/client-bundle";
import { en } from "../../packages/pancakemd/src/i18n/en";
import { resolveLanguages } from "../../packages/pancakemd/src/i18n/languages";
import { translator } from "../../packages/pancakemd/src/i18n/text";

describe("translator", () => {
	const t = translator({ hi: "Hi {name}", "n.one": "{count} thing", "n.other": "{count} things" }, "en");

	test("fills in values and picks the plural", () => {
		expect(t("hi", { name: "$& you" })).toBe("Hi $& you");
		expect(t("n", { count: 1 })).toBe("1 thing");
		expect(t("n", { count: 0 })).toBe("0 things");
	});

	test("keeps what it does not know", () => {
		expect(t("nope")).toBe("nope");
		expect(t("hi", { other: 1 })).toBe("Hi {name}");
	});
});

test("built-in translations fill in the same values as the English text", () => {
	const values = (text = "") => [...new Set(text.match(/\{\w+\}/g))].sort();
	for (const language of resolveLanguages({ languages: ["de", "es", "fr", "it", "ja", "nl", "pt", "zh"] })) {
		expect({ code: language.code, missing: language.missing }).toEqual({ code: language.code, missing: [] });
		for (const [key, text] of Object.entries(en)) {
			expect({ code: language.code, key, values: values(language.text[key]) }).toEqual({ code: language.code, key, values: values(text) });
		}
	}
});

describe("resolveLanguages", () => {
	test("is English without config", () => {
		expect(resolveLanguages({})).toMatchObject([{ code: "en", label: "English", dir: "ltr", missing: [] }]);
	});

	test("knows names, direction and built-in texts", () => {
		const [nl, flemish, arabic] = resolveLanguages({ languages: ["nl", "nl-BE", { code: "ar", label: "عربي" }], text: { ar: { toc: "المحتويات" } } });
		expect(nl).toMatchObject({ label: "Nederlands", missing: [] });
		expect(nl?.text.toc).toBe("Op deze pagina");
		expect(flemish?.text.toc).toBe("Op deze pagina");
		expect(arabic).toMatchObject({ label: "عربي", dir: "rtl" });
		expect(arabic?.text.toc).toBe("المحتويات");
		expect(arabic?.text.next).toBe("Next");
		expect(arabic?.missing).toContain("next");
	});

	test("has Chinese in simplified characters only", () => {
		const texts = resolveLanguages({ languages: ["zh-CN", "zh-Hans", "zh-TW", "zh-Hant-HK", "pt-BR"] }).map(({ text }) => text.search);
		expect(texts).toEqual(["搜索", "搜索", "Search", "Search", "Buscar"]);
	});

	test("explains mistakes", () => {
		expect(() => resolveLanguages({ languages: ["not a code"] })).toThrow("is not a language code");
		expect(() => resolveLanguages({ languages: ["en", "en"] })).toThrow("twice");
		expect(() => resolveLanguages({ text: { nl: { toc: "x" } } })).toThrow('has the language "nl"');
	});
});

test("client scripts get only the texts they mention", () => {
	const script = clientWithText('t("copy.done");t(`n`)', { copy: "Copy", "copy.done": "Copied", "n.one": "1", "n.other": "2" });
	expect(script).toContain('({"copy.done":"Copied","n.one":"1","n.other":"2"});');
});
