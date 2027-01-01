import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { loadConfig } from "../../packages/pancakemd/src/config";
import { fileFor, newPage, newPicture } from "../../packages/pancakemd/src/dev/new-files";
import { page, testSite } from "../support/site";

test("an address tells which file is missing", async () => {
	const made = testSite({ "pancakemd.config.json": '{ "base": "/docs/", "languages": ["en", "nl"] }', "content/index.md": page("Hi."), "content/01-guide/start.md": page("Start.", "Start") });
	const config = await loadConfig(made.root);
	expect(fileFor("/docs/guide/set-up/", config)).toBe("01-guide/set-up.md");
	expect(fileFor("/docs/nl/new/deep/page", config)).toBe("nl/new/deep/page.md");
	for (const path of ["/docs/guide/start.png", "/other/x/", "/docs/", "/docs/../secret/", "/docs/.git/x/", "/docs/a//b/"]) {
		expect(fileFor(path, config)).toBeUndefined();
	}
	expect(newPage("/docs/guide/set-up/", "", config)).toBe("01-guide/set-up.md");
	expect(await made.read("content/01-guide/set-up.md")).toBe("---\ntitle: Set up\n---\n\nWrite here.\n");
	expect(newPage("/docs/guide/set-up/", "Again", config)).toBeUndefined();
	newPage("/docs/faq/", "Why: a question", config);
	expect(await made.read("content/faq.md")).toContain('title: "Why: a question"');
});

test("a picture goes to the pictures of the site, and never over another one", async () => {
	const made = testSite({ "content/index.md": page("Hi."), "content/guide/start.md": page("Start.", "Start") });
	const config = await loadConfig(made.root);
	const file = join(config.content, "guide/start.md");
	const bytes = new Uint8Array([1, 2]);
	expect(newPicture(file, "image.png", bytes, config)).toBe("./images/start.png");
	expect(newPicture(file, "image.png", bytes, config)).toBe("./images/start-2.png");
	made.write("content/images/a.png", "x");
	expect(newPicture(file, "../../My Lamp (1).JPG", bytes, config)).toBe("../images/my-lamp-1.jpg");
	expect(existsSync(join(config.content, "images/my-lamp-1.jpg"))).toBe(true);
	expect(newPicture(file, "script.html", bytes, config)).toBeUndefined();
	expect(newPicture(join(made.root, "package.json"), "a.png", bytes, config)).toBeUndefined();
});
