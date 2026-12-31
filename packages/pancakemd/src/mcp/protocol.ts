import { type Arguments, type Docs, ToolError, toolsFor } from "pancakemd/theme/lib/docs-tools";

/** The version without a handshake: every request says which version it uses. */
export const CURRENT = "2026-07-28";
/** Versions that start with `initialize`, the newest first. */
export const WITH_HANDSHAKE = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const META = "io.modelcontextprotocol/";
const HOUR = 3_600_000;

export const INVALID_REQUEST = -32600;
export const UNKNOWN_METHOD = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL = -32603;
export const UNSUPPORTED_VERSION = -32022;

export type Json = Record<string, unknown>;

class RpcError extends Error {
	constructor(
		readonly code: number,
		message: string,
		readonly data?: unknown,
	) {
		super(message);
	}
}

/** Answers messages of the Model Context Protocol. A notification gets no answer. It also runs on Cloudflare, so it can use nothing of Bun or Node. */
export function createProtocol(docs: Docs, server: { name: string; version: string }): (message: unknown) => Promise<Json | undefined> {
	const tools = toolsFor(docs.title);
	const serverInfo = { ...server, title: docs.title };
	const instructions = `The documentation of ${docs.title}. Find pages with search_docs, then read them with read_page.`;
	const capabilities = { tools: {} };
	const cached = { ttlMs: HOUR, cacheScope: "private" };

	async function answer(method: string, params: Json, current: boolean): Promise<Json> {
		switch (method) {
			case "initialize": {
				const asked = params.protocolVersion;
				const protocolVersion = WITH_HANDSHAKE.find((version) => version === asked) ?? WITH_HANDSHAKE[0];
				return { protocolVersion, capabilities, serverInfo, instructions };
			}
			case "ping":
				return {};
			case "server/discover":
				if (!current) {
					throw new RpcError(INVALID_PARAMS, `server/discover needs ${META}protocolVersion in _meta`);
				}
				return { supportedVersions: [CURRENT], capabilities, instructions, ...cached };
			case "tools/list":
				return { tools: tools.map(({ run, ...tool }) => tool), ...(current ? cached : {}) };
			case "tools/call":
				return call(params);
			default:
				throw new RpcError(UNKNOWN_METHOD, `Unknown method ${method}`);
		}
	}

	async function call({ name, arguments: given }: Json): Promise<Json> {
		const tool = tools.find((candidate) => candidate.name === name);
		if (!tool) {
			throw new RpcError(INVALID_PARAMS, `Unknown tool ${name}`);
		}
		const texts: Arguments = {};
		for (const key of Object.keys(tool.inputSchema.properties)) {
			const value = isObject(given) ? given[key] : undefined;
			if (typeof value === "string" && value.trim()) {
				texts[key] = value;
			} else if (tool.inputSchema.required.includes(key)) {
				return failure(`${tool.name} needs "${key}", a text`);
			}
		}
		try {
			return { content: [{ type: "text", text: await tool.run(docs, texts) }] };
		} catch (error) {
			return failure(error instanceof ToolError ? error.message : `Could not read the documentation: ${messageOf(error)}`);
		}
	}

	return async (message) => {
		if (!isObject(message) || typeof message.method !== "string") {
			return isObject(message) && ("result" in message || "error" in message)
				? undefined
				: { jsonrpc: "2.0", error: { code: INVALID_REQUEST, message: "Not a JSON-RPC request" } };
		}
		const { id, method } = message;
		if (id === undefined) {
			return undefined;
		}
		const params = isObject(message.params) ? message.params : {};
		try {
			const current = usesCurrent(params);
			const result = await answer(method, params, current);
			return { jsonrpc: "2.0", id, result: current ? { resultType: "complete", ...result, _meta: { [`${META}serverInfo`]: serverInfo } } : result };
		} catch (error) {
			const { code, data } = error instanceof RpcError ? error : { code: INTERNAL, data: undefined };
			return { jsonrpc: "2.0", id, error: { code, message: messageOf(error), ...(data === undefined ? {} : { data }) } };
		}
	};
}

function usesCurrent({ _meta: meta }: Json): boolean {
	const requested = isObject(meta) ? meta[`${META}protocolVersion`] : undefined;
	if (requested === undefined) {
		return false;
	}
	if (requested !== CURRENT) {
		throw new RpcError(UNSUPPORTED_VERSION, "Unsupported protocol version", { supported: [CURRENT], requested });
	}
	if (!isObject((meta as Json)[`${META}clientCapabilities`])) {
		throw new RpcError(INVALID_PARAMS, `The request needs ${META}clientCapabilities in _meta`);
	}
	return true;
}

function failure(text: string): Json {
	return { content: [{ type: "text", text }], isError: true };
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function isObject(value: unknown): value is Json {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
