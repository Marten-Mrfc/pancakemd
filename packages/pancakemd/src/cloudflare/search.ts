import { sectionOf } from "pancakemd/theme/lib/docs-sections";
import type { Docs } from "pancakemd/theme/lib/docs-tools";
import type { Hit, PageResult } from "pancakemd/theme/lib/search-engine";
import { OPEN, type WorkerSite, bodyOf } from "./site";

/** Longer questions are cut off here, as Cloudflare does. */
const LONGEST = 8000;
const PAGES = 5;
const SECTIONS = 2;
/** Of one section, in characters. */
const PASSAGE = 2000;
const HEADERS = {
	...OPEN,
	"Content-Type": "text/markdown; charset=utf-8",
	"Accept-Query": "text/plain, application/json",
	"X-Robots-Tag": "noindex",
};

/**
 * The search for agents, at the address and in the form of the one that Cloudflare sells: `?q=`, or the QUERY method with
 * the question as its body. It gives the text itself, so that an agent seldom has to open a page.
 */
export async function answerSearch(request: Request, site: WorkerSite, docs: Docs): Promise<Response> {
	const { method, url } = request;
	if (method === "OPTIONS") {
		return new Response(null, {
			status: 204,
			headers: { ...HEADERS, "Access-Control-Allow-Methods": "GET, HEAD, QUERY, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Accept" },
		});
	}
	if (method !== "GET" && method !== "HEAD" && method !== "QUERY") {
		return markdown(405, `# Method not allowed\n\nUse GET with \`?q=\`, or QUERY.`, { Allow: "GET, HEAD, QUERY, OPTIONS" });
	}
	const asked = method === "QUERY" ? await questionIn(request) : (new URL(url).searchParams.get("q") ?? "");
	if (asked === undefined) {
		return markdown(400, '# Bad request\n\nSend the question as `text/plain`, or as `application/json` in the form `{"q": "the question"}`.');
	}
	const query = asked.trim().slice(0, LONGEST);
	if (!query) {
		return markdown(method === "QUERY" ? 400 : 200, usage(site, new URL(url).origin));
	}
	const { pages } = await docs.search(query);
	const found = await Promise.all(pages.slice(0, PAGES).map((page) => passages(page, docs, `${new URL(url).origin}${site.base}`)));
	const text = found.flat().join("\n\n");
	return markdown(200, `# Search results\n\n${text || "No results found."}`, { "Cache-Control": "public, max-age=300" });
}

async function questionIn(request: Request): Promise<string | undefined> {
	const text = await bodyOf(request);
	if (text === undefined || !request.headers.get("Content-Type")?.includes("json")) {
		return text;
	}
	try {
		const { q } = Object(JSON.parse(text));
		return typeof q === "string" ? q : undefined;
	} catch {
		return undefined;
	}
}

/** A section and one inside it are the same text twice, so the second is left out. */
async function passages({ title, trail, url, hits }: PageResult, docs: Docs, home: string): Promise<string[]> {
	const text = await docs.read(`/${url}`);
	const parts: string[] = [];
	return hits.slice(0, SECTIONS).flatMap((hit) => {
		const part = shortened(textOf(hit, text));
		if (parts.some((other) => other.includes(part))) {
			return [];
		}
		parts.push(part);
		return [`## ${home}${hit.url}\n\n${[...trail, title].join(" > ")}\n\n${part}`];
	});
}

function textOf({ heading, url, excerpt }: Hit, page: string | undefined): string {
	const short = excerpt.map(([text]) => text).join("").trim();
	if (page === undefined) {
		return short;
	}
	if (heading) {
		return sectionOf(page, heading) ?? sectionOf(page, decodeURIComponent(url.split("#")[1] ?? "")) ?? short;
	}
	return introOf(page);
}

/** What a page says before its first section. */
function introOf(page: string): string {
	const text = page.replace(/^---\n[\s\S]*?\n---\n/, "");
	const next = /^## /m.exec(text)?.index ?? text.length;
	return text.slice(0, next).replace(/^All pages of this documentation: .*\n+/m, "");
}

function shortened(text: string): string {
	const whole = text.trim();
	if (whole.length <= PASSAGE) {
		return whole;
	}
	const start = whole.slice(0, Math.max(whole.lastIndexOf("\n", PASSAGE), PASSAGE / 2));
	const isOpen = (start.match(/^ {0,3}```/gm)?.length ?? 0) % 2 === 1;
	return `${start}${isOpen ? "\n```" : ""}\n\n[There is more on the page]`;
}

function usage({ title, search, mcp }: WorkerSite, origin: string): string {
	return `# Search ${title}

Finds the sections that answer a question, and returns them as Markdown.

## Usage

- \`GET ${origin}${search}?q=your+question\`
- \`QUERY ${origin}${search}\` with the question as \`text/plain\`, or as \`application/json\`: \`{"q": "your question"}\`

## Notes

- A few keywords work best
- Questions are cut off after ${LONGEST} characters${mcp ? `\n- The same documentation is an MCP server at ${origin}${mcp}` : ""}`;
}

function markdown(status: number, text: string, headers: Record<string, string> = {}): Response {
	return new Response(`${text}\n`, { status, headers: { ...HEADERS, ...headers } });
}
