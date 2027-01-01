import { basename, relative } from "node:path";
import { type ResolvedConfig, loadConfig } from "./config";
import { contentNote } from "./content";
import { type Diagnostic, ProblemError, errorDiagnostic } from "./diagnostics";
import { isExpectedHost, isOwnOrigin, mayOpenFiles } from "./dev/access";
import { type FilePosition, openInEditor } from "./dev/editor";
import { type Follow, follower } from "./dev/follow";
import { DEV_PREFIX, DevPage, KEPT, LIVE_PATH, LIVE_SCRIPT, type LiveMessage, componentSources, devScript, readTabMessage } from "./dev/live";
import { OpenPages, type Viewer, newViewer } from "./dev/pages";
import { fileFor, newPage, newPicture } from "./dev/new-files";
import { type Clicked, type Written, findText, writeText } from "./dev/page-text";
import { PACKAGE_CONFIG } from "./package-config";
import { type DevSite, type SiteHooks, changedSheets, startSite } from "./dev/site";
import { watchConfig } from "./dev/watch";
import type { Key } from "./dev/keys";
import { linkedPath } from "./file-link";
import { decodePath, listen } from "./listen";
import { lockWithout } from "./lock-file";
import { addresses, banner, color, duration, event, info, openBrowser, plural, report, serving, success } from "./log";
import { slashes } from "./paths";
import { wantsMarkdown } from "./publish/negotiate";
import { setTitle, showProgress } from "./terminal";

export interface DevOptions {
	port?: number;
	host?: string;
	open?: boolean;
	quiet?: boolean;
	/** Looks for changed files now and then, for drives that do not tell about them. */
	poll?: boolean;
	/** Listens to the keyboard of the terminal. */
	keys?: boolean;
}

export interface DevServer {
	url: string;
	stop(): Promise<void>;
}

export async function dev(root: string, options: DevOptions = {}): Promise<DevServer> {
	const started = performance.now();
	const config = await loadConfig(root);
	let publish: (message: LiveMessage) => void = () => {};
	let site: DevSite;
	let restarting = Promise.resolve();

	let early: Diagnostic[] | undefined = [];
	/** What goes wrong while starting is shown below the address, not above it. */
	const show = (problems: Diagnostic[], contentDir: string) => {
		if (early) {
			early.push(...problems);
			return;
		}
		const shown = options.quiet ? problems.filter((problem) => problem.level === "error") : problems;
		report(shown, { contentDir });
	};
	const pages = new OpenPages(async (path) => {
		const answer = await site.respond(path);
		return answer instanceof DevPage ? answer : undefined;
	});
	const follow = follower(options.poll === true, (problems) => show(problems, root));
	let state = { isBroken: false, mistakes: 0 };
	let isConfigBroken = false;
	/** The tab of the terminal tells whether something is wrong, also while another one is open. */
	const showState = () => {
		if (!options.keys || options.quiet) {
			return;
		}
		const isBroken = isConfigBroken || state.isBroken;
		const mark = isBroken ? "✗ " : state.mistakes > 0 ? `▲ ${state.mistakes} ` : "";
		setTitle(`${mark}${basename(root)} · PancakeMD`);
		showProgress(isBroken ? "failed" : "none");
	};
	const hooks: SiteHooks = {
		publish: (message) => publish(message),
		changed: (paths, what) => pages.changed(paths, what),
		log: (message) => options.quiet || event(message),
		report: show,
		state: (isBroken, mistakes) => {
			state = { isBroken, mistakes };
			showState();
		},
		follow,
	};

	async function restart(isFull = false): Promise<void> {
		try {
			const before = site;
			site = await startSite(await loadConfig(root), hooks, isFull ? undefined : before);
			isConfigBroken = false;
			showState();
			void before.stop();
			unwatchPackages();
			unwatchPackages = watchPackages(site.config, changed, follow);
			show(site.config.problems, site.config.content);
			if (isFull || (await site.client()) !== (await before.client())) {
				publish({ type: "reload" });
			} else {
				changedSheets(before.sheets, site.sheets).forEach(publish);
				pages.changed("*", "everything");
			}
			hooks.log(isFull ? `everything ${color.dim("read again")}` : `config ${color.dim("reloaded")}`);
		} catch (error) {
			const problems = error instanceof ProblemError ? error.diagnostics : [errorDiagnostic(error, "config/broken")];
			show(problems, site.config.content);
			isConfigBroken = true;
			showState();
			options.quiet || info("Still using the config from before this change");
		}
	}

	site = await startSite(config, hooks);
	const changed = () => {
		restarting = restarting.then(() => restart());
	};
	const unwatchConfig = watchConfig(root, changed, follow);
	let unwatchPackages = watchPackages(config, changed, follow);

	async function respond(path: string, request: Request): Promise<Response> {
		const answer = await site.respond(path, wantsMarkdown(request));
		if (answer instanceof DevPage) {
			pages.remember(answer);
			return answer.response(pages.assets, site.versions());
		}
		const version = versionIn(request);
		if (version && site.versions().get(path.slice(site.config.base.length)) === version) {
			answer.headers.set("cache-control", KEPT);
		}
		return answer;
	}

	async function devRequest(name: string, request: Request, address: string | undefined): Promise<Response> {
		if (name === "components.json") {
			return Response.json(componentSources(site.config));
		}
		if (name === "open" && request.method === "POST") {
			if (!mayOpenFiles(request, address)) {
				return new Response("Only pages of this dev server can open files", { status: 403 });
			}
			const opened = openInEditor((await request.json()) as FilePosition, site.config);
			return new Response(null, { status: opened ? 204 : 404 });
		}
		if (name === "text" && request.method === "POST") {
			if (!mayOpenFiles(request, address)) {
				return new Response("Only pages of this dev server can change files", { status: 403 });
			}
			return pageText(await request.json());
		}
		if ((name === "page" || name === "picture") && request.method === "POST") {
			if (!mayOpenFiles(request, address)) {
				return new Response("Only pages of this dev server can make files", { status: 403 });
			}
			return name === "page" ? missingPage(await request.json()) : pagePicture(request);
		}
		return name === LIVE_SCRIPT ? devScript(versionIn(request)) : new Response("Not found", { status: 404 });
	}

	/** Gives the Markdown behind a text on the page, or writes what somebody made of it. */
	function pageText(asked: Clicked | (Written & { next: string })): Response {
		if ("next" in asked) {
			return Response.json({ isWritten: writeText(asked, asked.next, site.config) });
		}
		const found = findText(asked, site.config);
		return Response.json(found ? { ...found, name: slashes(relative(site.config.content, found.file)) } : null);
	}

	/** Says which file a missing page would be, and makes it when asked. */
	function missingPage({ path, title = "", make = false }: { path: string; title?: string; make?: boolean }): Response {
		const file = make ? newPage(path, title, site.config) : fileFor(path, site.config);
		return Response.json({ file });
	}

	/** Keeps a picture that was put in a text. */
	async function pagePicture(request: Request): Promise<Response> {
		const asked = new URL(request.url).searchParams;
		return Response.json({ path: newPicture(asked.get("page") ?? "", asked.get("name") ?? "", await request.bytes(), site.config) });
	}

	const hostname = options.host ?? "localhost";
	const requested = options.port ?? config.port;
	const server = listen(requested, options.port !== undefined, (port) =>
		Bun.serve({
			port,
			hostname,
			fetch: async (request, srv) => {
				if (!isExpectedHost(request, hostname)) {
					return new Response("This server only answers at localhost. Start it with --host to use another name.", { status: 403 });
				}
				const path = decodePath(request.url);
				if (path === undefined) {
					return new Response("Bad address", { status: 400 });
				}
				if (path === LIVE_PATH) {
					if (!isOwnOrigin(request)) {
						return new Response("Only pages of this dev server can follow its changes", { status: 403 });
					}
					return srv.upgrade(request, { data: newViewer() }) ? undefined : new Response("websocket upgrade failed", { status: 400 });
				}
				return path.startsWith(DEV_PREFIX) ? devRequest(path.slice(DEV_PREFIX.length), request, srv.requestIP(request)?.address) : respond(path, request);
			},
			websocket: {
				data: {} as Viewer,
				open: (socket) => {
					socket.subscribe("live");
					pages.opened(socket);
				},
				close: (socket) => pages.closed(socket),
				message: (socket, text) => {
					const tab = readTabMessage(String(text));
					tab && pages.told(socket, tab);
				},
			},
		}),
	);
	publish = (message) => {
		if (message.type !== "saved") {
			pages.assets++;
		}
		server.publish("live", JSON.stringify(message));
	};

	const urls = addresses(hostname, server.port ?? 0, config.base);
	const board = options.keys ? await import("./dev/keys") : undefined;
	const examine = async (fix: boolean) => {
		const { check } = await import("./commands/check");
		console.log("");
		await check(root, { inside: true, fix });
	};
	const runCode = async () => {
		const { test } = await import("./commands/test");
		console.log("");
		await test(root, { inside: true });
	};
	const keys: Key[] | undefined = options.keys
		? [
				{ key: "o", name: "open", description: "Open the site in your browser", run: () => openBrowser(urls.local) },
				...(board?.addressKeys(urls) ?? []),
				{ key: "k", name: "check", description: "Look for mistakes on every page", run: () => examine(false) },
				{ key: "f", name: "fix", description: "Repair what has one clear answer", run: () => examine(true) },
				{ key: "t", name: "test", description: "Run the code in your docs", run: runCode },
				{ key: "r", name: "restart", description: "Read the config and all files again", run: () => (restarting = restarting.then(() => restart(true))) },
				{ key: "c", name: "clear", description: "Clear the screen", run: () => clearScreen(urls) },
			]
		: undefined;
	if (!options.quiet) {
		showState();
		banner("dev", root);
		const ready = `Ready in ${color.bold(duration(performance.now() - started))}`;
		success(`${ready} ${color.dim(`with ${plural(site.stats.pages, "page")}`)}\n`);
		if (server.port !== requested) {
			info(`Port ${requested} was in use, so dev is on ${server.port}`);
		}
		const note = contentNote(root, { dir: config.content, isProject: config.contentIsProject, readme: config.project.front });
		if (note) {
			info(`${note}\n`);
		}
		serving(urls, keys && board?.keyLine(keys));
	}
	options.quiet || repairLock(root);
	const problems = [...config.problems, ...early];
	early = undefined;
	show(problems, config.content);
	if (options.open) {
		openBrowser(urls.local);
	}
	const stopKeys = keys && board?.listenToKeys(keys);
	return {
		url: urls.local,
		stop: async () => {
			(await stopKeys)?.();
			unwatchConfig();
			unwatchPackages();
			await restarting;
			await site.stop();
			await server.stop(true);
		},
	};
}

/** Here somebody can commit the file. A build server has downloaded everything already. */
function repairLock(root: string): void {
	const lock = process.env.CI ? undefined : lockWithout(root);
	if (!lock) {
		return;
	}
	try {
		lock.repair();
		info(`npm left out for which Linux some packages are, so a build server would download PancakeMD twice. Added that to ${linkedPath(lock.file)}\n`);
	} catch {
		// Then installing is only slower.
	}
}

function clearScreen(urls: Parameters<typeof serving>[0]): void {
	process.stdout.write("\x1b[2J\x1b[3J\x1b[H\n");
	serving(urls);
}

const versionIn = (request: Request) => new URL(request.url).searchParams.get("v");

function watchPackages({ packages }: ResolvedConfig, changed: () => void, follow: Follow): () => void {
	const watchers = packages.filter(({ isLocal }) => isLocal).map(({ folder }) => watchConfig(folder, changed, follow, [PACKAGE_CONFIG]));
	return () => watchers.forEach((unwatch) => unwatch());
}
