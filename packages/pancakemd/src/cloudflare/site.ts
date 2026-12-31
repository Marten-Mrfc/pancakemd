/** The part of a Worker with static files that these need. */
export interface Assets {
	fetch(request: Request | URL): Promise<Response>;
}

/** What the build puts in the Worker about the site. */
export interface WorkerSite {
	title: string;
	base: string;
	version: string;
	/** Addresses of what runs here. One that is switched off is not there. */
	mcp?: string;
	search?: string;
	feedback?: string;
	/** What tells an assistant how to connect to the MCP server. */
	card?: object;
}

/** Anyone may use the documentation from a page of their own. */
export const OPEN = { "Access-Control-Allow-Origin": "*" };
/** What a request may hold, in characters. */
export const LARGEST = 64 * 1024;

export function plain(status: number, text: string, headers: Record<string, string> = {}): Response {
	return new Response(`${text}\n`, { status, headers: { "Content-Type": "text/plain; charset=utf-8", ...headers } });
}

/** The body as text, or undefined when it is larger than anything these take. */
export async function bodyOf(request: Request): Promise<string | undefined> {
	if (Number(request.headers.get("Content-Length") ?? 0) > LARGEST) {
		return undefined;
	}
	const text = await request.text();
	return text.length > LARGEST ? undefined : text;
}
