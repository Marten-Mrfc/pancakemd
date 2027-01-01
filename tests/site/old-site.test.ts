import { afterAll, expect, test } from "bun:test";
import { join } from "node:path";
import { check } from "../../packages/pancakemd/src/commands/check";
import { build } from "pancakemd/api";
import { page, testSite } from "../support/site";

const ROBOTS = "User-agent: *\nSitemap: /docs/sitemap.xml\n";
const old = Bun.serve({
	port: 0,
	fetch(request) {
		const { pathname, origin } = new URL(request.url);
		const urls = ["/docs/", "/docs/guide/install/", "/docs/guide/tune", "/docs/start/words/", "/docs/gone/", "/docs/guide/install.html", "/docs/v1/a/", "/other/"];
		const files: Record<string, string> = {
			"/robots.txt": ROBOTS.replace("/docs", `${origin}/docs`),
			"/docs/sitemap.xml": `<sitemapindex><sitemap><loc>${origin}/docs/sitemap-0.xml</loc></sitemap></sitemapindex>`,
			"/docs/sitemap-0.xml": `<urlset>${urls.map((url) => `<url><loc>${origin}${url}</loc></url>`).join("")}</urlset>`,
		};
		return pathname in files ? new Response(files[pathname]) : new Response("No", { status: 404 });
	},
});
afterAll(() => old.stop(true));

const files = {
	"content/index.md": page("Home"),
	"content/guide/install.md": page("Install"),
	"content/guide/words.md": page("Words"),
	"content/guide/speed.md": "---\ntitle: Speed\nredirectFrom: /guide/tune/\n---\n\nText\n",
	"content/public/_redirects": "/v1/* /guide/install/ 301\n",
};
const lost = async (root: string, oldSite: string) => (await check(root, { quiet: true, oldSite, skip: ["page"] })).map(({ code, message, file, hint }) => ({ code, message, file, hint }));

test("every address in the sitemap of the old site has to lead somewhere", async () => {
	const site = testSite(files);
	expect(await lost(site.root, `${old.url.origin}/docs`)).toEqual([
		{ code: "route/html", message: "/guide/install.html ended in .html on the old site, and leads nowhere now", file: undefined, hint: "Add redirectHtml: true to the config" },
		{ code: "route/lost", message: "/start/words/ was on the old site, and leads nowhere now", file: "guide/words.md", hint: "If this page took its place, add redirectFrom: /start/words/" },
		{ code: "route/lost", message: "/gone/ was on the old site, and leads nowhere now", file: undefined, hint: "Add redirectFrom with this address to the page that took its place" },
	]);
});

test("a file with addresses does too, and redirectHtml answers the ones in .html", async () => {
	const site = testSite({ ...files, "pancakemd.config.json": '{ "redirectHtml": true }', "old.txt": "https://acme.dev/guide/install.html\n/guide/tune.html\n/guide/install/index.html\n/gone\n" });
	expect((await lost(site.root, join(site.root, "old.txt"))).map(({ message }) => message)).toEqual(["/gone was on the old site, and leads nowhere now"]);
	expect(check(site.root, { quiet: true, oldSite: join(site.root, "none.txt") })).rejects.toThrow("There is no file");
});

test("redirectHtml leaves the page for a wrong address alone", async () => {
	const site = testSite({ ...files, "content/404.md": "# Nothing here\n", "pancakemd.config.json": '{ "redirectHtml": true }' });
	await build(site.root, { quiet: true });
	expect(await site.read("dist/404.html")).toContain("Nothing here");
	expect(await site.read("dist/guide/install.html")).toContain("url=/guide/install/");
});
