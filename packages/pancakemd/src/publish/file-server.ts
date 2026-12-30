import { statSync } from "node:fs";
import { extname } from "node:path";
import { brotliCompressSync, constants, gzipSync, zstdCompressSync } from "node:zlib";

const TEXT = new Set([".html", ".css", ".js", ".json", ".svg", ".md", ".txt", ".xml", ".map", ".webmanifest"]);
/** Smaller files fit in one packet either way. */
const LEAST_BYTES = 500;
/** Text that is asked for again is not compressed again. */
const MOST_KEPT = 300;

const ENCODERS: [name: string, encode: (content: Uint8Array) => Uint8Array][] = [
	["br", (content) => brotliCompressSync(content, { params: { [constants.BROTLI_PARAM_QUALITY]: 5, [constants.BROTLI_PARAM_SIZE_HINT]: content.length } })],
	["zstd", (content) => zstdCompressSync(content)],
	["gzip", (content) => gzipSync(content)],
];

export interface FileServer {
	/** Undefined when there is no such file. */
	answer(file: string, request: Request, options?: { status?: number; headers?: Record<string, string> }): Promise<Response | undefined>;
}

/** Sends files as a good host does: compressed, and without the content when the browser still has it. */
export function fileServer(): FileServer {
	const kept = new Map<string, Uint8Array<ArrayBuffer>>();

	async function compressed(file: string, tag: string, [name, encode]: (typeof ENCODERS)[number]): Promise<Uint8Array<ArrayBuffer>> {
		const key = `${name} ${tag} ${file}`;
		const known = kept.get(key);
		if (known) {
			return known;
		}
		const content = new Uint8Array(encode(await Bun.file(file).bytes()));
		if (kept.size >= MOST_KEPT) {
			kept.delete(kept.keys().next().value ?? "");
		}
		kept.set(key, content);
		return content;
	}

	return {
		async answer(file, request, { status = 200, headers = {} } = {}) {
			const stat = statSync(file, { throwIfNoEntry: false });
			if (!stat?.isFile()) {
				return undefined;
			}
			const content = Bun.file(file);
			const tag = `${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}`;
			const isText = TEXT.has(extname(file));
			const all: Record<string, string> = {
				"Cache-Control": "public, max-age=0, must-revalidate",
				"Content-Type": content.type,
				ETag: `W/"${tag}"`,
				...(isText ? { Vary: "Accept-Encoding" } : {}),
				...headers,
			};
			if (status === 200 && request.headers.get("if-none-match")?.includes(`"${tag}"`)) {
				return new Response(null, { status: 304, headers: all });
			}
			const encoder = isText && stat.size >= LEAST_BYTES ? encoderFor(request.headers.get("accept-encoding") ?? "") : undefined;
			if (!encoder) {
				return new Response(content, { status, headers: all });
			}
			return new Response(await compressed(file, tag, encoder), { status, headers: { ...all, "Content-Encoding": encoder[0] } });
		},
	};
}

function encoderFor(accepted: string): (typeof ENCODERS)[number] | undefined {
	const names = new Set(accepted.split(",").map((part) => part.trim()).filter((part) => !/;\s*q=0(?:\.0*)?$/.test(part)).map((part) => part.replace(/;.*$/, "").toLowerCase()));
	return ENCODERS.find(([name]) => names.has(name));
}
