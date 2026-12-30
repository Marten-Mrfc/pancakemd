import { existsSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { loadConfig } from "./config";
import { decodePath, listen, pathInFolder } from "./listen";
import { linkedFolder } from "./file-link";
import { addresses, banner, color, info, openBrowser, serving, success } from "./log";
import { MissingBuildError } from "./paths";
import { type FileServer, fileServer } from "./publish/file-server";
import { headerRules } from "./publish/hosts";
import { copiesOfPage, wantsMarkdown } from "./publish/negotiate";
import { setTitle } from "./terminal";

export interface PreviewOptions {
	port?: number;
	host?: string;
	out?: string;
	open?: boolean;
	quiet?: boolean;
	/** Listens to the keyboard of the terminal. */
	keys?: boolean;
}

export interface PreviewServer {
	url: string;
	stop(): Promise<void>;
}

export async function preview(root: string, options: PreviewOptions = {}): Promise<PreviewServer> {
	const config = await loadConfig(root);
	const out = options.out ? resolve(options.out) : config.out;
	if (!existsSync(join(out, "index.html"))) {
		throw new MissingBuildError(out);
	}

	const folders = ["", ...new Bun.Glob("**/search/index.json").scanSync(out)].map((file) => file.replaceAll("\\", "/").replace(/search\/index\.json$/, ""));
	const rules = headerRules({ base: config.base, markdown: config.llms, searchEngines: config.searchEngines, folders: [...new Set(folders)] }).map(({ pattern, headers }) => ({ pattern: new RegExp(`^${pattern}$`), headers }));
	const site: Site = { out, base: config.base, files: fileServer(), rules };

	const hostname = options.host ?? "localhost";
	const requested = options.port ?? config.port;
	const server = listen(requested, options.port !== undefined, (port) =>
		Bun.serve({ port, hostname, fetch: (request) => serve(site, request) }),
	);

	const urls = addresses(hostname, server.port ?? 0, config.base);
	const board = options.keys ? await import("./dev/keys") : undefined;
	const keys = [{ key: "o", name: "open", description: "Open the site in your browser", run: () => openBrowser(urls.local) }, ...(board?.addressKeys(urls) ?? [])];
	if (!options.quiet) {
		if (options.keys) {
			setTitle(`${basename(root)} · PancakeMD preview`);
		}
		banner("preview", root);
		success(`Serving ${color.bold(linkedFolder(out))}\n`);
		if (server.port !== requested) {
			info(`Port ${requested} was in use, so preview is on ${server.port}`);
		}
		serving(urls, keys && board?.keyLine(keys));
	}
	if (options.open) {
		openBrowser(urls.local);
	}
	const stopKeys = board?.listenToKeys(keys);
	return {
		url: urls.local,
		stop: async () => {
			(await stopKeys)?.();
			await server.stop(true);
		},
	};
}

interface Site {
	out: string;
	base: string;
	files: FileServer;
	rules: { pattern: RegExp; headers: Record<string, string> }[];
}

async function serve({ out, base, files, rules }: Site, request: Request): Promise<Response> {
	const path = decodePath(request.url);
	if (path === undefined) {
		return new Response("Bad address", { status: 400 });
	}
	const notFound = async () => (await files.answer(join(out, "404.html"), request, { status: 404 })) ?? new Response("Not found", { status: 404 });
	if (!path.startsWith(base)) {
		return path === "/" ? Response.redirect(base, 302) : notFound();
	}
	const local = pathInFolder(path.slice(base.length));
	const isFolder = local.endsWith("/");
	const headers = Object.assign({}, ...rules.filter(({ pattern }) => pattern.test(path)).map((rule) => rule.headers));
	if (isFolder && wantsMarkdown(request)) {
		const asCopy = { ...headers, "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept, Accept-Encoding" };
		for (const copy of copiesOfPage(local)) {
			const made = await files.answer(join(out, copy), request, { headers: asCopy });
			if (made) {
				return made;
			}
		}
	}
	const found = await files.answer(join(out, isFolder ? join(local, "index.html") : local), request, { headers });
	if (found) {
		return found;
	}
	return !isFolder && existsSync(join(out, local, "index.html")) ? Response.redirect(`${path}/`, 301) : notFound();
}
