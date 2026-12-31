import { type Files, docsFrom } from "../mcp/files";
import { type Database, type Limit, keepFeedback } from "./feedback";
import { answerMcp } from "./mcp";
import { answerSearch } from "./search";
import { type Assets, OPEN, type WorkerSite } from "./site";
import { partOf } from "./video";

/** Filled in by the build. */
declare const SITE: WorkerSite;

interface Env {
	ASSETS: Assets;
	FEEDBACK?: Database;
	FEEDBACK_LIMIT?: Limit;
}

/**
 * Runs on Cloudflare in front of a published site, only for the addresses that need it. Pages and all other files go out
 * without it, which is free without a limit.
 */
export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const { pathname } = new URL(request.url);
		if (pathname === SITE.search) {
			return answerSearch(request, SITE, docs(request, env));
		}
		if (pathname === SITE.mcp) {
			return (await pageAt(request, env)) ?? answerMcp(request, SITE, docs(request, env));
		}
		if (SITE.mcp && SITE.card && pathname === `${SITE.mcp}/server-card`) {
			return new Response(JSON.stringify(SITE.card), { headers: { ...OPEN, "Content-Type": "application/mcp-server-card+json", "Cache-Control": "public, max-age=3600" } });
		}
		if (pathname === SITE.feedback && env.FEEDBACK) {
			return keepFeedback(request, SITE, env.FEEDBACK, env.FEEDBACK_LIMIT);
		}
		return partOf(request, env.ASSETS);
	},
};

/** The files of the site, each read once for a request. Another request can come after a new version, so nothing is kept. */
function docs(request: Request, { ASSETS }: Env) {
	const known = new Map<string, Promise<string | undefined>>();
	const read: Files = async (file) => {
		const response = await ASSETS.fetch(new URL(`${SITE.base}${encodeURI(file)}`, request.url));
		return response.ok && !response.headers.get("Content-Type")?.startsWith("text/html") ? response.text() : undefined;
	};
	const get: Files = (file) => {
		const pending = known.get(file) ?? read(file);
		known.set(file, pending);
		return pending;
	};
	return docsFrom(SITE.title, SITE.base, get, () => false);
}

/** A site can have a page with the name of the MCP server. Who opens it in a browser gets that. */
async function pageAt(request: Request, { ASSETS }: Env): Promise<Response | undefined> {
	if (request.method !== "GET" || !request.headers.get("Accept")?.includes("text/html")) {
		return undefined;
	}
	const page = await ASSETS.fetch(request);
	return page.status === 404 ? undefined : page;
}
