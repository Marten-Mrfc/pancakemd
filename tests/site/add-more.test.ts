import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { addLanguages } from "../../packages/pancakemd/src/commands/add-language";
import { addPage, numbered, slugOf } from "../../packages/pancakemd/src/commands/add-page";
import { addService } from "../../packages/pancakemd/src/commands/add-service";
import { KINDS } from "../../packages/pancakemd/src/commands/sections";
import { add } from "../../packages/pancakemd/src/commands/add";
import { check } from "../../packages/pancakemd/src/commands/check";
import { page, testSite } from "../support/site";

const quiet = { quiet: true };
const HOME = { "content/index.md": page("Hello."), ".git/HEAD": "" };
const github = (repository: string) => ({ ".git/HEAD": "ref: refs/heads/main\n", ".git/config": `[remote "origin"]\n\turl = git@github.com:${repository}.git\n` });

describe("add page", () => {
	test("every kind builds and has no problems", async () => {
		const site = testSite(HOME);
		await add(site.root, ["blog"], quiet);
		for (const kind of Object.keys(KINDS)) {
			const added = await addPage(site.root, { path: kind === "post" ? "news" : `guide/${kind}`, kind, title: `About: ${kind}` }, quiet);
			expect(added.address).toBe(kind === "post" ? "/blog/news/" : `/guide/${kind}/`);
		}
		expect(await check(site.root, { quiet: true, writing: true })).toEqual([]);
		expect((await site.build()).warnings).toEqual([]);
		expect(site.out("guide/how-to/index.html")).toContain("About: how-to");
		expect(site.out("blog/index.html")).toContain("About: post");
	}, 20_000);

	test("goes in the folder that has the address, and gets the next number", async () => {
		const site = testSite({ ...HOME, "content/02-guide/index.md": page("Guide."), "content/02-guide/01-install.md": page("Install."), "content/02-guide/09-last.md": page("Last.") });
		expect(await addPage(site.root, { path: "guide/backup" }, quiet)).toEqual({ file: "02-guide/10-backup.md", address: "/guide/backup/" });
		expect(await site.read("content/02-guide/10-backup.md")).toBe("---\ntitle: Backup\n---\n\nWrite here.\n");
		await expect(addPage(site.root, { path: "guide/install" }, quiet)).rejects.toThrow("01-install.md is there already");
		await expect(addPage(site.root, { path: "../secret" }, quiet)).rejects.toThrow("cannot be the address of a page");
		await expect(addPage(site.root, { path: "a", kind: "tutoral" }, quiet)).rejects.toThrow("Did you mean");
		await expect(addPage(site.root, { path: "a", kind: "post" }, quiet)).rejects.toThrow("There is no blog yet");
	});

	test("numbers only when the other pages have them", () => {
		expect(numbered(["index.md", "01-a.md", "2-b.md"], "c")).toBe("3-c");
		expect(numbered(["01-a.md", "b.md"], "c")).toBe("c");
		expect(numbered([], "c")).toBe("c");
	});

	test.each([["Maak een back-up", "maak-een-back-up"], ["Café & crème", "cafe-creme"], ["What's new?", "whats-new"], ["10 tips", "tips"], ["はじめに", "はじめに"], ["?!", ""]])("%s becomes %p", (title, slug) => {
		expect(slugOf(title)).toBe(slug);
	});
});

describe("add language", () => {
	test("makes a folder with the home page, and lists it in the config", async () => {
		const site = testSite({ ...HOME, "content/guide/a.md": page("A."), "pancakemd.config.json": '{\n  "title": "X"\n}\n' });
		expect(await addLanguages(site.root, ["de", "ar"], quiet)).toEqual([
			{ code: "de", label: "Deutsch", home: "de/index.md", left: 1 },
			{ code: "ar", label: "العربية", home: "ar/index.md", left: 1 },
		]);
		expect(await site.read("pancakemd.config.json")).toBe('{\n  "title": "X",\n  "languages": ["en","de","ar"]\n}\n');
		await site.build();
		expect(site.out("de/index.html")).toContain('lang="de"');
		await expect(addLanguages(site.root, ["de"], quiet)).rejects.toThrow("already");
		await expect(addLanguages(site.root, ["fr"], { from: "nl", quiet: true })).rejects.toThrow("main language of this site is en");
		await expect(addLanguages(site.root, ["x_1"], quiet)).rejects.toThrow("not a language code");
	}, 20_000);

	test("leaves a config that it cannot change as it is", async () => {
		const config = "const config = { title: 'X' };\nexport default config;\n";
		const site = testSite({ ...HOME, "pancakemd.config.ts": config });
		await addLanguages(site.root, ["nl"], quiet);
		expect(await site.read("pancakemd.config.ts")).toBe(config);
		expect(existsSync(join(site.root, "content/nl/index.md"))).toBe(true);
	});
});

describe("add a service", () => {
	let restore = () => {};
	afterEach(() => restore());

	test("github-pages writes a workflow for a site in a folder of the repository", async () => {
		const site = testSite({ ...github("Acme/lantern"), "pnpm-lock.yaml": "", "docs/content/index.md": page("Hello.") });
		await addService(join(site.root, "docs"), "github-pages", quiet);
		const workflow = Bun.YAML.parse(await site.read(".github/workflows/docs.yml")) as { jobs: { build: { defaults: object; steps: { run?: string; with?: { path?: string } }[] } } };
		expect(workflow.jobs.build.defaults).toEqual({ run: { "working-directory": "docs" } });
		expect(workflow.jobs.build.steps.flatMap(({ run }) => run ?? [])).toEqual(["npm install --global pnpm", "pnpm install", "npx pancakemd build --strict"]);
		expect(workflow.jobs.build.steps.at(-1)?.with?.path).toBe("docs/dist");
		expect(await site.read("docs/pancakemd.config.ts")).toContain('site: "https://acme.github.io",\n\tbase: "/lantern/"');
		await expect(addService(join(site.root, "docs"), "github-pages", quiet)).rejects.toThrow("already");
	});

	test("github-pages needs a repository at GitHub", async () => {
		await expect(addService(testSite(HOME).root, "github-pages", quiet)).rejects.toThrow("not in a repository at GitHub");
	});

	test("visitor counters take their id, and a site has one of them", async () => {
		const site = testSite(HOME);
		await expect(addService(site.root, "posthog", quiet)).rejects.toThrow("pancakemd add posthog <id>");
		await expect(addService(site.root, "posthog", { id: "phx_secret", ...quiet })).rejects.toThrow("It starts with phc_");
		await addService(site.root, "posthog", { id: "phc_abc", server: "eu.i.posthog.com", ...quiet });
		expect(await site.read("pancakemd.config.ts")).toContain('analytics: { service: "posthog", id: "phc_abc", server: "https://eu.i.posthog.com" }');
		await expect(addService(site.root, "umami", quiet)).rejects.toThrow("This site has posthog already");
	});

	test("comments take the codes of the repository from giscus", async () => {
		const site = testSite({ ...HOME, ...github("acme/lantern") });
		const fetching = spyOn(globalThis, "fetch");
		restore = () => fetching.mockRestore();
		fetching.mockResolvedValueOnce(new Response("{}", { status: 404 }));
		await expect(addService(site.root, "comments", quiet)).rejects.toThrow("giscus cannot read the discussions of acme/lantern");
		fetching.mockResolvedValueOnce(Response.json({ repositoryId: "R_1", categories: [{ id: "D_1", name: "General" }, { id: "D_2", name: "Announcements" }] }));
		await addService(site.root, "comments", quiet);
		expect(fetching.mock.lastCall?.[0]).toBe("https://giscus.app/api/discussions/categories?repo=acme%2Flantern");
		expect(await site.read("pancakemd.config.ts")).toContain('comments: { repo: "acme/lantern", repoId: "R_1", category: "Announcements", categoryId: "D_2" }');
	});
});
