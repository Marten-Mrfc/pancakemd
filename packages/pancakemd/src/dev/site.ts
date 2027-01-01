import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { cardStyle, textFile } from "../assets";
import { buildClient, clientWithText, textScript } from "../client-bundle";
import type { ResolvedConfig } from "../config";
import { MEDIA, OUTSIDE, PAGE, assetFile, isSiteFile, maySend } from "../content";
import { type Diagnostic, diagnosticPath, errorDiagnostic } from "../diagnostics";
import { type Edition, type LoadedEdition, editionOptions, finishSite, isLoaded, linkEditions, loadEdition, loadEditionAside, openEditions, placed, renderEdition } from "../editions";
import { fileLink } from "../file-link";
import { color, duration, pathText, plural } from "../log";
import { pathInFolder } from "../listen";
import { type ExportedFiles, type LoadStats, type UpdateResult, createEngine, exportPart } from "../native";
import { navProblems } from "../nav-config";
import { slashes } from "../paths";
import { type RenderPool, StandbyWorker } from "../pool";
import { siteIcons } from "../publish/icons";
import { copiesOfPage } from "../publish/negotiate";
import { ASSET_PREFIX, DEV_STYLES, PUBLIC } from "../publish/names";
import { cardPng } from "../publish/social";
import { rootFiles } from "../publish/root-files";
import { themeColor } from "../publish/theme-color";
import { LATER_STYLES } from "../page-files";
import { withBase } from "../renderer";
import { exportOptions, homeRedirect, notFoundPage } from "../special";
import { type Sheets, type Styles, buildStyles } from "../styles";
import type { Page } from "../types";
import { variableSources } from "../variable-sources";
import type { Follow } from "./follow";
import { type Handover, clientFrom, engineFrom, madeFrom, workersFrom } from "./handover";
import { DevPage, type LiveMessage, type Versions, versionOf } from "./live";
import { RecentTexts } from "./recent";
import { watchOutside, watchSite } from "./watch";

export interface SiteHooks {
	/** Goes to every open tab. */
	publish(message: LiveMessage): void;
	/** Pages at these addresses may be different now. `everything` is for a change that can also be outside of the content. */
	changed(paths: string[] | "*", what?: "content" | "everything"): void;
	log(message: string): void;
	report(problems: Diagnostic[], contentDir: string): void;
	/** Whether the site has something that cannot be shown until it is repaired, and how many pages have a mistake. */
	state(isBroken: boolean, mistakes: number): void;
	follow: Follow;
}

export interface DevSite {
	config: ResolvedConfig;
	stats: LoadStats;
	/** As the browser gets them now. */
	readonly sheets: Sheets;
	/** Of the styles and scripts that are ready. */
	versions(): Versions;
	client(): Promise<string>;
	/** `wantsCopy` gives the Markdown of a page at its address. */
	respond(path: string, wantsCopy?: boolean): Promise<Response | DevPage>;
	/** What the next site can use, once the changes that are being made are done. */
	handOver(): Promise<Handover>;
	/** Stops following the files, for a next site that does. `withWorkers` when that one renders with the workers of this one. */
	leave(withWorkers: boolean): void;
	/** Finishes the pages that are being rendered first. */
	stop(): Promise<void>;
}

type Part = "components" | "scripts" | "styles";

/** Characters of sidebar lists to keep. Tabs that were opened before the last change ask for an older one. */
const LISTS_SIZE = 32_000_000;
const JSX = /\.([jt]sx|svg|ya?ml|json)$/;

/** Marks the content of a component that does not exist. Readers of the published site get only the content. */
const UNKNOWN = "[data-pc-unknown]{outline:1px dashed var(--pc-warning)}";

const SHEETS = Object.keys(DEV_STYLES) as (keyof Sheets)[];

const CLIENT = `${ASSET_PREFIX}/client.js`;

const NO_LINKS = { versions: [], list: [] };

/** Everything dev keeps in memory for one version of the config. `before` is the site with the config from before a change. */
export async function startSite(config: ResolvedConfig, hooks: SiteHooks, before?: DevSite): Promise<DevSite> {
	const problems: Diagnostic[] = [];
	let known = await before?.handOver();
	const editions = openEditions(config, true, problems);
	const optionsOf = (edition: Edition) => editionOptions(edition, { images: false, drafts: true });
	const newEngine = (edition: Edition) => createEngine(optionsOf(edition));
	const load = (edition: Edition) => loadEdition(edition, newEngine(edition));
	/** Without reading anything, when the site before this one has the same pages. */
	const takeOver = (edition: Edition): LoadedEdition | undefined => {
		const found = known?.engines.get(engineFrom(optionsOf(edition)));
		return found && Object.assign(edition, found);
	};
	const broken = new Map<Part, Diagnostic[]>();
	const shown = new Map<string, Set<string>>();
	let standby = new StandbyWorker();
	let sheets: Sheets = { theme: "", own: "" };
	/** Fonts and pictures that the styles name. */
	let styleFiles: Styles["files"] = new Map();
	let client = "";
	/** What the engine made for an edition, until its content changes. */
	const cached = new Map<Edition, { files?: Map<string, Promise<ExportedFiles>>; problems?: Diagnostic[] }>();
	let queue = Promise.resolve();

	/** Prints problems that were not there the last time this page or part was made. */
	const report = (subject: string, problems: Diagnostic[]) => {
		const before = shown.get(subject);
		const key = (problem: Diagnostic) => `${problem.line} ${problem.message}`;
		shown.set(subject, new Set(problems.map(key)));
		hooks.report(problems.filter((problem) => !before?.has(key(problem))), config.content);
	};
	/** Pages with a mistake that was printed. */
	const wrong = new Set<string>();
	const remember = (problems: Diagnostic[]) => {
		problems.forEach(({ file }) => file && wrong.add(file));
		tellState();
	};
	const tellState = () => hooks.state(broken.size > 0, wrong.size);
	const setBroken = (part: Part, problems: Diagnostic[]) => {
		const wasBroken = broken.has(part);
		broken.delete(part);
		if (problems.length > 0) {
			broken.set(part, problems);
		}
		report(part, problems);
		tellState();
		if (wasBroken || problems.length > 0) {
			hooks.changed("*");
		}
	};
	const attempt = async (part: Part, work: () => Promise<void>): Promise<boolean> => {
		try {
			await work();
			setBroken(part, []);
			return true;
		} catch (error) {
			setBroken(part, [errorDiagnostic(error, `${part}/broken`)]);
			return false;
		}
	};
	const makeStyles = () =>
		attempt("styles", async () => {
			const made = await buildStyles(config);
			styleFiles = made.files;
			sheets = { ...made.sheets, theme: made.sheets.theme + UNKNOWN };
		});
	/** The script that is being made. */
	let scripting: Promise<unknown> | undefined;
	const waitFor = <T>(script: Promise<T>): Promise<T> => {
		scripting = script;
		const done = () => {
			scripting = scripting === script ? undefined : scripting;
		};
		script.then(done, done);
		return script;
	};
	const makeClient = () =>
		waitFor(
			attempt("scripts", async () => {
				client = await buildClient(config);
			}),
		);
	let sentScript = { from: "", code: "", version: "" };
	/** With the texts of the interface. */
	const script = () => {
		if (sentScript.from !== client) {
			const code = clientWithText(client, main?.site.text ?? {});
			sentScript = { from: client, code, version: versionOf(code) };
		}
		return sentScript;
	};
	const inOrder = (work: () => Promise<void>) => {
		queue = queue.then(work).catch((error) => hooks.report([errorDiagnostic(error, "dev/failed")], config.content));
	};

	/** Changes on the disk from before the site is ready. */
	let waiting: (() => void)[] | undefined = [];
	const onceReady = <A extends unknown[]>(work: (...args: A) => void) => (...args: A) => {
		if (waiting) {
			waiting.push(() => work(...args));
			return;
		}
		work(...args);
	};

	const keepsWorkers = madeFrom(known?.workers, workersFrom(config));
	const keepsClient = madeFrom(known?.client, clientFrom(config));
	const read = new Set<Edition>();
	const openCurrent = async (edition: Edition) => {
		const taken = takeOver(edition);
		if (taken) {
			return taken;
		}
		read.add(edition);
		return loadEditionAside(edition, newEngine(edition));
	};
	const [current, others] = [editions.filter(({ status }) => status === "current"), editions.filter(({ status }) => status !== "current")];
	const reading = Promise.all(current.map(openCurrent));
	const starting = keepsWorkers ? undefined : standby.createPool(config, [], NO_LINKS);
	const making = makeStyles();
	/** A page does not wait for its scripts, so they do not take time from what it does wait for. */
	if (!keepsClient) {
		void waitFor(Promise.all([reading, starting]).then(makeClient, () => {}));
	}
	const unwatch = watchSite(config, {
		content: onceReady(changeContent),
		variables: onceReady(changeVariables),
		code: onceReady(changeCode),
		client: onceReady(changeClient),
		styles: onceReady(changeStyles),
	}, hooks.follow);
	const giveUp = () => {
		unwatch();
		starting?.then((pool) => pool.terminate(), () => {});
	};
	const [live, ownPool] = await Promise.all([reading, starting, making]).catch((error) => {
		giveUp();
		throw error;
	});
	const [main] = live;
	if (!main) {
		giveUp();
		throw new Error("the site has no content");
	}
	others.forEach(takeOver);
	const styles = sheets.theme + sheets.own;
	const icons = await siteIcons(config, styles, true);
	for (const edition of editions) {
		finishSite(edition, { icons: icons.links, themeColor: themeColor(styles), cards: cardStyle(config, styles) }, true);
	}

	// Nothing waits between here and the end, so no change on the disk gets lost between the two sites.
	const last = await before?.handOver();
	const workers = keepsWorkers ? last?.workers?.made : ownPool && { pool: ownPool, standby };
	if (!workers || (keepsClient && !last?.client)) {
		giveUp();
		return startSite(config, hooks);
	}
	before?.leave(keepsWorkers);
	// The functions of this site would keep the one before it in memory, and so every site since the start.
	before = known = undefined;
	for (const { engine } of editions.filter(isLoaded)) {
		engine.rename(config.project.name ?? "");
	}
	client = last?.client && keepsClient ? last.client.made : client;
	inOrder(async () => void (await scripting));
	let pool: RenderPool = workers.pool;
	standby = workers.standby;
	/** What the renderer gets, made again when the navigation changes. */
	const sent = editions.map((edition) => (isLoaded(edition) ? renderEdition(edition) : undefined));
	const createPool = () => standby.createPool(config, sent, linkEditions(config, editions));
	let links = JSON.stringify(linkEditions(config, editions));
	pool.setLinks(linkEditions(config, editions));
	for (const [index, edition] of sent.entries()) {
		if (edition) {
			pool.setEdition(index, edition);
			standby.setEdition(index, edition);
		}
	}
	if (pool.problems.length > 0) {
		setBroken("components", pool.problems);
	}

	hooks.report(problems, config.content);
	for (const edition of live) {
		const problems = placed(edition, contentProblems(edition));
		remember(problems);
		if (read.has(edition)) {
			hooks.report(problems, config.content);
		}
	}
	report("nav", navProblems(main));
	hooks.report(rootFiles(config, live).problems, config.content);

	/** Who asked for a file earlier still gets it, because that waited for the same promise before this does. */
	const forget = (edition: Edition) => {
		cached.get(edition)?.files?.forEach((made) => void made.then((files) => files.close()).catch(() => {}));
		cached.delete(edition);
	};
	const cacheOf = (edition: Edition) => {
		const cache = cached.get(edition) ?? {};
		cached.set(edition, cache);
		return cache;
	};

	/** Pages came, went or got a translation, which the links to other languages and versions show. */
	const updateLinks = () => {
		const next = editions.length > 1 ? linkEditions(config, editions) : undefined;
		const json = JSON.stringify(next);
		if (next && json !== links) {
			links = json;
			pool.setLinks(next);
		}
	};
	const show = (edition: LoadedEdition) => {
		const made = renderEdition(edition);
		sent[edition.index] = made;
		pool.setEdition(edition.index, made);
		standby.setEdition(edition.index, made);
		forget(edition);
	};

	/** Says so when nothing is wrong any more with a page that had a mistake. */
	const tellSolved = (updates: [LoadedEdition, UpdateResult][]) => {
		if (wrong.size > 0) {
			const left = new Set(live.flatMap((edition) => placed(edition, contentProblems(edition))).map(({ file }) => file));
			for (const file of [...wrong].filter((name) => !left.has(name))) {
				wrong.delete(file);
				hooks.log(`${color.green("✓")} ${fileLink(pathText(file), diagnosticPath(file, config.content))} ${color.dim("has no mistakes left")}`);
			}
		}
		updates.forEach(([edition, { diagnostics }]) => remember(placed(edition, diagnostics)));
	};

	const apply = (what: string, updates: [LoadedEdition, UpdateResult][], edited?: string) => {
		const navChanged = updates.some(([, update]) => update.navChanged);
		for (const [edition, update] of updates) {
			forget(edition);
			if (update.navChanged || update.postsChanged) {
				show(edition);
			}
		}
		if (navChanged) {
			report("nav", navProblems(main));
		}
		updateLinks();
		const changed = updates.flatMap(([edition, { routes }]) => routes.map((route) => withBase(edition.config.base, route)));
		hooks.changed(navChanged ? "*" : changed);
		hooks.publish({ type: "saved", path: edited });
		const millis = updates.reduce((sum, [, update]) => sum + update.millis, 0);
		hooks.log(`${what} ${color.dim(`updated in ${duration(millis)}${navChanged ? ", sidebar changed" : ""}`)}`);
		for (const [edition, { diagnostics }] of updates) {
			hooks.report(placed(edition, diagnostics), config.content);
		}
		tellSolved(updates);
	};
	const update = (edition: LoadedEdition, paths: string[]): [LoadedEdition, UpdateResult] => [edition, JSON.parse(edition.engine.update(paths))];
	const openable = (path: string, dir: string) => fileLink(pathText(path), join(dir, path));
	/** An editor can save through a file of its own, which is gone by now. */
	const named = (paths: string[], dir = config.root) => {
		const there = paths.filter((path) => existsSync(join(dir, path)));
		const [path = "", ...others] = there.length > 0 ? there : paths;
		return others.length === 0 ? openable(path, dir) : `${openable(path, dir)} and ${plural(others.length, "other file")}`;
	};

	const followers = live.map((edition) => {
		const { engine, config: own } = edition;
		const outside = watchOutside(own.content, (paths) => {
			apply(named(paths.map((path) => relative(config.root, join(own.content, path)))), [update(edition, paths)]);
			outside.follow(engine.outsideFiles());
		}, hooks.follow);
		outside.follow(engine.outsideFiles());
		return { outside, engine };
	});

	const variableFiles = watchOutside(config.content, changeVariables, hooks.follow);
	followVariables();

	const ownerOf = (path: string) => live.find(({ folder }) => folder && `${path}/`.startsWith(folder));
	/** A changed page is part of its own language, and of every language without a translation of it. */
	const changedIn = (paths: string[]): [LoadedEdition, UpdateResult][] =>
		live.flatMap((edition): [LoadedEdition, UpdateResult][] => {
			const { folder, config: own } = edition;
			const inside = paths.flatMap((path) => {
				const owner = ownerOf(path);
				if (owner) {
					return owner === edition ? [path.slice(folder.length)] : [];
				}
				const isTranslated = folder && statSync(join(own.content, path), { throwIfNoEntry: false })?.isFile();
				return isTranslated ? [] : [path];
			});
			if (!inside.includes("")) {
				return inside.length > 0 ? [update(edition, inside)] : [];
			}
			const { stats } = load(edition);
			return [[edition, { routes: [], navChanged: true, postsChanged: true, diagnostics: contentProblems(edition), millis: stats.millis }]];
		});

	function changeContent(changed: string[]): void {
		const paths = changed.filter((path) => path !== config.outline);
		if (config.outline && paths.length < changed.length) {
			live.forEach(show);
			report("nav", navProblems(main));
			hooks.changed("*");
			hooks.log(`${config.outline} ${color.dim("changed the sidebar")}`);
		}
		if (paths.length === 0) {
			return;
		}
		const updates = changedIn(paths);
		for (const path of paths.filter((path) => !PAGE.test(path))) {
			const address = path.startsWith(PUBLIC) ? path.slice(PUBLIC.length) : path;
			hooks.publish({ type: "asset", path: withBase(config.base, `/${address}`) });
		}
		for (const { outside, engine } of followers) {
			outside.follow(engine.outsideFiles());
		}
		const edited = paths.flatMap((path) => {
			const { engine, folder, config: own } = ownerOf(path) ?? main;
			const route = engine.routeOf(path.slice(folder.length));
			return route === null ? [] : [withBase(own.base, route)];
		});
		apply(named(paths, config.content), updates, edited.at(-1));
	}

	function followVariables(): void {
		const sources = variableSources(config.variables).map((file) => slashes(relative(config.content, resolve(dirname(config.variables), file))));
		variableFiles.follow(sources.map((file) => (file.startsWith("../") ? file : `./${file}`)));
	}

	function changeVariables(): void {
		followVariables();
		try {
			apply("variables", live.map((edition) => [edition, JSON.parse(edition.engine.updateVariables()) as UpdateResult]));
		} catch (error) {
			hooks.report([errorDiagnostic(error, "variables/broken")], config.content);
		}
	}

	/** A component, or something that components use: another module, an icon or data. */
	function changeCode(files: string[]): void {
		inOrder(async () => {
			const started = performance.now();
			if (files.some((file) => file.endsWith(".svg") || resolve(config.root, file).startsWith(config.theme))) {
				standby.discard();
			}
			const oldClient = client;
			const [next] = await Promise.all([createPool(), files.every((file) => JSX.test(file)) || makeClient()]);
			if (next.problems.length > 0) {
				next.terminate();
				setBroken("components", next.problems);
				return;
			}
			void pool.retire();
			pool = next;
			setBroken("components", []);
			if (client === oldClient) {
				hooks.changed("*", "everything");
			} else {
				hooks.publish({ type: "reload" });
			}
			hooks.log(`${named(files)} ${color.dim(`reloaded components in ${duration(performance.now() - started)}`)}`);
		});
	}

	function changeClient(files: string[]): void {
		inOrder(async () => {
			const making = makeClient();
			// A page opens while its script is being made, and waits for that at the end.
			const isEarly = files.every((file) => canRead(resolve(config.root, file)));
			if (isEarly) {
				hooks.publish({ type: "reload" });
			}
			if (await making) {
				isEarly || hooks.publish({ type: "reload" });
				hooks.log(`${named(files)} ${color.dim("reloaded")}`);
			}
		});
	}

	function changeStyles(): void {
		inOrder(async () => {
			const before = sheets;
			if (await makeStyles()) {
				changedSheets(before, sheets).forEach(hooks.publish);
				hooks.log(`styles ${color.dim("updated")}`);
			}
		});
	}

	const cards = new Map<string, string>();
	const lists = new RecentTexts(LISTS_SIZE);
	async function html(edition: LoadedEdition, json: string, status = 200): Promise<DevPage> {
		const result = await pool.render(edition.index, [json]);
		result.cards.forEach((svg, path) => cards.set(path, svg));
		result.lists.forEach((list, path) => lists.set(path, list));
		if (standby.isMissing) {
			setTimeout(() => standby.prepare(config, { editions: sent, links: linkEditions(config, editions), page: { edition: edition.index, json, components: result.components } }));
		}
		const { source, fallback } = JSON.parse(json) as Pick<Page, "source" | "fallback">;
		const own = (fallback && edition.original ? edition.original : edition).config;
		report(edition.path + source, placed(edition, result.problems));
		const failures = [...broken.values()].flat();
		const inContent = fallback ? [] : (cacheOf(edition).problems ??= contentProblems(edition)).filter(({ file }) => (file ?? "") === source);
		return new DevPage(result.html[0] ?? "", status, { source, problems: [...result.problems, ...inContent], failures, config: own });
	}

	function text(body: string, type: string): Response {
		return new Response(body, { headers: { "content-type": type, "cache-control": "no-cache" } });
	}

	/** Old versions are read when a page of theirs is opened, so they do not make the start slower. */
	function open(edition: Edition): LoadedEdition {
		if (isLoaded(edition)) {
			return edition;
		}
		const loaded = load(edition);
		show(loaded);
		updateLinks();
		return loaded;
	}

	function redirect(location: string): Response {
		return new Response(null, { status: 302, headers: { location } });
	}

	async function respond(path: string, wantsCopy = false): Promise<Response | DevPage> {
		const local = pathInFolder(path.startsWith(config.base) ? path.slice(config.base.length) : path);
		const sheet = SHEETS.find((name) => local === `/${DEV_STYLES[name]}`);
		if (sheet) {
			return text(sheets[sheet], "text/css");
		}
		const styleFile = styleFiles.get(local.slice(1));
		if (styleFile) {
			return new Response(styleFile, { headers: { "content-type": Bun.file(local).type } });
		}
		const list = lists.get(local.slice(1));
		if (list !== undefined) {
			return text(list, "text/html; charset=utf-8");
		}
		const packageFile = config.packageFiles.get(local.slice(1));
		if (packageFile) {
			return new Response(Bun.file(packageFile));
		}
		if (LATER_STYLES.has(local.slice(ASSET_PREFIX.length + 2, -".css".length))) {
			return text("", "text/css");
		}
		if (local === `/${CLIENT}`) {
			await scripting;
			return text(script().code, "text/javascript");
		}
		const words = config.languages.find(({ code }) => local === `/${ASSET_PREFIX}/${textFile(code)}`);
		if (words) {
			await scripting;
			return text(textScript(client, words.text), "text/javascript");
		}
		const inside = editions.filter((edition) => edition.path && `${local}/`.startsWith(`/${edition.path}/`));
		const found = inside.sort((a, b) => b.path.length - a.path.length)[0] ?? main;
		if (!found) {
			return new Response("Not found", { status: 404 });
		}
		const isFirst = !isLoaded(found);
		return respondIn(open(found), { path, whole: local, isFirst, wantsCopy });
	}

	/** A file of the search index, a Markdown copy or another file that the engine writes. */
	async function exported(edition: LoadedEdition, file: string): Promise<string | undefined> {
		const part = exportPart(file);
		if (part === undefined) {
			return undefined;
		}
		const files = (cacheOf(edition).files ??= new Map());
		const made = files.get(part) ?? edition.engine.exportWith(file, JSON.stringify(exportOptions(edition.config, edition.engine)));
		files.set(part, made);
		return (await made).get(file) ?? undefined;
	}

	async function respondIn(edition: LoadedEdition, { path, whole, isFirst, wantsCopy }: { path: string; whole: string; isFirst: boolean; wantsCopy: boolean }): Promise<Response | DevPage> {
		const local = edition.path ? whole.slice(edition.path.length + 1) : whole;
		const { engine, site, config: own } = edition;
		const page = engine.page(local.endsWith("/") ? local : `${local}/`);
		if (page) {
			if (!local.endsWith("/")) {
				return redirect(`${encodeURI(path)}/`);
			}
			const copies = wantsCopy ? await Promise.all(copiesOfPage(local).map((file) => exported(edition, file))) : [];
			const copy = copies.find((made) => made !== undefined);
			return copy === undefined ? html(edition, page) : text(copy, "text/markdown; charset=utf-8");
		}
		const home = local === "/" ? homeRedirect(edition) : undefined;
		if (home) {
			return redirect(home);
		}
		const file = local.slice(1);
		const made = await exported(edition, file);
		if (made !== undefined) {
			return text(made, contentType(file));
		}
		if (file.startsWith(OUTSIDE) && MEDIA.test(file) && !file.includes("..")) {
			const asset = Bun.file(assetFile(own, file));
			if ((await asset.exists()) && maySend(own, assetFile(own, file))) {
				return new Response(asset);
			}
		}
		if (isSiteFile(file, { isProject: config.contentIsProject, ignore: config.contentIgnore })) {
			for (const path of [file, `${PUBLIC}${file}`]) {
				const asset = Bun.file(join(own.content, path));
				if ((await asset.exists()) && maySend(own, join(own.content, path))) {
					return new Response(asset);
				}
			}
		}
		const card = cards.get(file);
		if (card !== undefined) {
			return new Response(await cardPng(config.root, card), { headers: { "content-type": "image/png" } });
		}
		if (isFirst) {
			return redirect(own.base);
		}
		const icon = edition.path ? undefined : icons.files.get(file);
		if (icon !== undefined) {
			return new Response(icon, { headers: { "content-type": site.icons[0]?.type ?? "image/svg+xml" } });
		}
		const root = rootFiles(config, live);
		const moved = root.host.redirects.find(({ from }) => from === (whole.endsWith("/") ? whole : `${whole}/`));
		if (moved) {
			return new Response(null, { status: 302, headers: { location: moved.to } });
		}
		const special = edition.path ? undefined : root.files.get(file);
		if (special !== undefined) {
			return text(special, "text/plain; charset=utf-8");
		}
		return html(edition, notFoundPage(edition), 404);
	}

	const missed = waiting;
	waiting = undefined;
	missed.forEach((work) => work());

	let isFollowing = true;
	/** Whether the next site renders with the workers of this one. */
	let gaveWorkers = false;
	const leave = (withWorkers: boolean) => {
		gaveWorkers ||= withWorkers;
		if (isFollowing) {
			isFollowing = false;
			unwatch();
			followers.forEach(({ outside }) => outside.close());
			variableFiles.close();
			live.forEach(forget);
		}
	};
	return {
		config,
		stats: main.stats,
		get sheets() {
			return sheets;
		},
		versions() {
			const styles = SHEETS.map((name): [string, string] => [DEV_STYLES[name], versionOf(sheets[name])]);
			return new Map(scripting ? styles : [...styles, [CLIENT, script().version]]);
		},
		client: async () => {
			await scripting;
			return client;
		},
		respond,
		async handOver() {
			for (let last: Promise<void> | undefined; last !== queue; ) {
				last = queue;
				await last;
			}
			return {
				engines: new Map(editions.filter(isLoaded).map((edition) => [engineFrom(optionsOf(edition)), { engine: edition.engine, stats: edition.stats }])),
				workers: broken.has("components") ? undefined : { from: workersFrom(config), made: { pool, standby } },
				client: broken.has("scripts") ? undefined : { from: clientFrom(config), made: client },
			};
		},
		leave,
		stop: async () => {
			leave(false);
			if (!gaveWorkers) {
				standby.stop();
				await pool.retire();
			}
		},
	};
}

/** Whether a script has no mistakes in how it is written. It can still name files that do not exist. */
function canRead(file: string): boolean {
	try {
		new Bun.Transpiler({ loader: "ts" }).transformSync(readFileSync(file, "utf8"));
		return true;
	} catch {
		return !existsSync(file);
	}
}

/** The messages for a browser that has the styles from before. */
export function changedSheets(before: Sheets, after: Sheets): LiveMessage[] {
	return SHEETS.filter((name) => before[name] !== after[name]).map((name) => ({ type: "css", path: DEV_STYLES[name], css: after[name] }));
}

function contentProblems({ engine }: LoadedEdition): Diagnostic[] {
	return JSON.parse(engine.diagnostics()) as Diagnostic[];
}

function contentType(path: string): string {
	if (path.endsWith(".json")) {
		return "application/json";
	}
	if (path.endsWith(".xml")) {
		return "application/xml";
	}
	return path.endsWith(".txt") ? "text/plain; charset=utf-8" : "text/markdown; charset=utf-8";
}
