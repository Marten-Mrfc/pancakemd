import type { Docs } from "pancakemd/theme/lib/docs-tools";
import { CURRENT, INVALID_REQUEST, type Json, UNKNOWN_METHOD, UNSUPPORTED_VERSION, createProtocol, isObject } from "../mcp/protocol";
import { OPEN, type WorkerSite, bodyOf, plain } from "./site";

const PARSE_ERROR = -32700;
const HEADER_MISMATCH = -32020;
const ACCESS = {
	...OPEN,
	"Access-Control-Allow-Methods": "POST, OPTIONS",
	"Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID",
	"Access-Control-Max-Age": "86400",
};
/** Answers that a client has to see as a failed request too. */
const STATUS: Record<number, number> = { [UNKNOWN_METHOD]: 404, [UNSUPPORTED_VERSION]: 400, [INVALID_REQUEST]: 400 };

/** The MCP server over HTTP. It keeps nothing between requests, so there are no sessions and no streams. */
export async function answerMcp(request: Request, site: WorkerSite, docs: Docs): Promise<Response> {
	if (request.method === "OPTIONS") {
		return new Response(null, { status: 204, headers: ACCESS });
	}
	if (request.method !== "POST") {
		return plain(405, `This is the MCP server of ${site.title}. Add its address to an AI assistant to let it search and read these docs.`, { ...ACCESS, Allow: "POST, OPTIONS" });
	}
	const text = await bodyOf(request);
	if (text === undefined) {
		return failure(413, null, INVALID_REQUEST, "The request is too large");
	}
	let message: unknown;
	try {
		message = JSON.parse(text);
	} catch {
		return failure(400, null, PARSE_ERROR, "Not valid JSON");
	}
	const wrong = mismatch(message, request.headers);
	if (wrong) {
		return failure(400, (message as Json).id ?? null, HEADER_MISMATCH, wrong);
	}
	const answer = await createProtocol(docs, { name: serverName(new URL(request.url).hostname), version: site.version })(message);
	if (!answer) {
		return new Response(null, { status: 202, headers: ACCESS });
	}
	const code = isObject(answer.error) ? Number(answer.error.code) : 0;
	const isCurrent = request.headers.get("MCP-Protocol-Version") === CURRENT;
	return json((code === UNKNOWN_METHOD && !isCurrent ? undefined : STATUS[code]) ?? 200, answer);
}

/** By its domain the other way around, as the standard wants: "com.example.docs/docs". */
export function serverName(hostname: string): string {
	return `${hostname.split(".").reverse().join(".")}/docs`;
}

/** Since 2026-07-28 the headers repeat what is in the message, so that a proxy can read it. They have to agree. */
function mismatch(message: unknown, headers: Headers): string | undefined {
	if (!isObject(message) || typeof message.method !== "string") {
		return undefined;
	}
	const params = isObject(message.params) ? message.params : {};
	const version = isObject(params._meta) ? params._meta["io.modelcontextprotocol/protocolVersion"] : undefined;
	const given = headers.get("MCP-Protocol-Version");
	if (version === undefined && given !== CURRENT) {
		return undefined;
	}
	if (message.id === undefined && version === undefined) {
		return undefined;
	}
	if (given !== version) {
		return `The header MCP-Protocol-Version is ${given ?? "missing"}, and the message says ${version ?? "nothing"}`;
	}
	if (headers.get("Mcp-Method") !== message.method) {
		return `The header Mcp-Method is ${headers.get("Mcp-Method") ?? "missing"}, and the message says ${message.method}`;
	}
	const name = decoded(headers.get("Mcp-Name"));
	return message.method === "tools/call" && name !== params.name ? `The header Mcp-Name is ${name ?? "missing"}, and the message says ${params.name}` : undefined;
}

/** A name that does not fit in a header comes as `=?base64?…?=`. */
function decoded(value: string | null): string | undefined {
	const [, coded] = /^=\?base64\?(.*)\?=$/.exec(value ?? "") ?? [];
	if (coded === undefined) {
		return value ?? undefined;
	}
	try {
		return new TextDecoder().decode(Uint8Array.from(atob(coded), (char) => char.charCodeAt(0)));
	} catch {
		return undefined;
	}
}

function failure(status: number, id: unknown, code: number, message: string): Response {
	return json(status, { jsonrpc: "2.0", id, error: { code, message } });
}

function json(status: number, value: object): Response {
	return new Response(JSON.stringify(value), { status, headers: { ...ACCESS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
