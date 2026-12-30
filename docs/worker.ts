/** Cloudflare sends static files only as a whole, and Safari plays a video only when it can ask for a part of it. This runs for videos alone. */
interface Env {
	ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const headers = new Headers(request.headers);
		headers.delete("Range");
		const file = await env.ASSETS.fetch(new Request(request.url, { method: request.method, headers }));
		if (file.status !== 200) {
			return file;
		}
		const whole = new Response(file.body, file);
		whole.headers.set("Accept-Ranges", "bytes");
		const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") ?? "");
		const known = request.headers.get("If-Range");
		if (request.method !== "GET" || !asked || (!asked[1] && !asked[2]) || (known && known !== file.headers.get("ETag"))) {
			return whole;
		}
		const bytes = await whole.arrayBuffer();
		const size = bytes.byteLength;
		const start = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]));
		const end = asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
		if (start > end) {
			return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
		}
		const part = new Headers(whole.headers);
		part.set("Content-Range", `bytes ${start}-${end}/${size}`);
		part.set("Content-Length", String(end - start + 1));
		return new Response(bytes.slice(start, end + 1), { status: 206, headers: part });
	},
};
