import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { en } from "../../packages/pancakemd/src/i18n/en";

const SOURCE = join(import.meta.dir, "../../crates/core/src/reference");
const rust = readdirSync(SOURCE, { recursive: true, encoding: "utf8" })
	.filter((name) => name.endsWith(".rs"))
	.map((name) => readFileSync(join(SOURCE, name), "utf8"))
	.join("\n");
const texts = Object.entries(en).filter(([key]) => key.startsWith("api."));

test("the engine still writes every text of generated pages", () => {
	expect(texts.filter(([, english]) => !rust.includes(`"${english}"`))).toEqual([]);
});

test("no two of those texts are the same, because the English one is the key", () => {
	expect(new Set(texts.map(([, english]) => english)).size).toBe(texts.length);
});
