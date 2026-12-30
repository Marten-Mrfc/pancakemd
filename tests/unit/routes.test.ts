import { expect, test } from "bun:test";
import { pageRoute } from "../../packages/pancakemd/src/routes";

test("addresses are those of the engine", () => {
	const routes: Record<string, string> = {
		"docs/01-syntax.mdx": "/docs/syntax/",
		"docs/3. My page.md": "/docs/My-page/",
		"docs/3-2fa.md": "/docs/2fa/",
		"docs/3-10-changes.md": "/docs/3-10-changes/",
		"docs/03-10-tips.md": "/docs/10-tips/",
		"docs/12-24.md": "/docs/12-24/",
		"docs/1.2-notes.md": "/docs/1.2-notes/",
		"docs/2024-01-02-news.md": "/docs/2024-01-02-news/",
		"docs/README.md": "/docs/",
		"(2)guides/(0)index.mdx": "/guides/",
		"langs/C#.md": "/langs/C-sharp/",
		"why?/100% a#b.md": "/why/100-a-b/",
		"llms.txt.md": "/llms-txt/",
		"docs/page.md.md": "/docs/page-md/",
	};
	for (const [file, route] of Object.entries(routes)) {
		expect(pageRoute(file)).toBe(route);
	}
});
