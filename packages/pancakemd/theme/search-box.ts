import type { RenderContext } from "pancakemd";
import { type Action, pageActions } from "./search-actions";
import { type Area, createEngine, filesIn, type Manifest, mark, PAGES, type PageResult, type Piece, type Results } from "./search-engine";
import { type HostedSearch, hostedResults } from "./search-hosted";
import { forgetPages, preview } from "./search-preview";
import { fold, words } from "./search-words";

type Translate = RenderContext["t"];

interface Row {
	label: Piece[];
	href?: string;
	run?: () => void | Promise<string>;
	/** Where a page sits, such as "Guide › Setup". */
	trail?: string[];
	detail?: Piece[];
	code?: boolean;
	inside?: boolean;
	/** Stored with recent pages when chosen. */
	page?: Recent;
	/** Selected first, because it is the best match. */
	best?: boolean;
}

/** A page as it is stored, so that it can be listed without its file from the index. */
type Recent = [url: string, title: string, trail: string[]];

interface Group {
	title?: string;
	rows: Row[];
}

const TYPING = 40;
const SLOW = 400;
/** After this many milliseconds on a result, the browser prepares its page. See the rules in Head.tsx. */
const SETTLED = 250;
/** A screen reader first says that search is open. A result that is named in the same moment would take the place of that. */
const HEARD = 500;
const RECENT = 5;
const NOTHING: Set<string> = new Set();

export function searchBox(dialog: HTMLDialogElement, arrived: string, signal: AbortSignal, t: Translate, hosted?: HostedSearch): { opened(): void } {
	const find = <E extends HTMLElement>(name: string) => dialog.querySelector(name) as E;
	const input = find<HTMLInputElement>("input");
	const list = find(".pc-search-list");
	const status = find(".pc-search-status");
	const areas = find(".pc-search-areas");
	const side = find(".pc-search-preview");
	const base = document.documentElement.dataset.pcBase ?? "/";
	const engine = createEngine(filesIn(`${base}search/`));
	/** The index is fetched as soon as the reader is about to search, and again each time the box opens after that. */
	engine.refresh().catch(() => {});
	let used = false;

	let rows: { row: Row; element: HTMLElement }[] = [];
	let active = -1;
	let settled: ReturnType<typeof setTimeout> | undefined;
	let naming: ReturnType<typeof setTimeout> | undefined;
	let openedAt = Number.NEGATIVE_INFINITY;
	let matched = NOTHING;
	let turn = 0;
	/** The part of the site that the reader wants results from. */
	let only: string | undefined;
	/** How many pages to show; grows when the reader asks for more. */
	let limit = PAGES;
	/** What was typed when the rows on screen were made. */
	let shown: string | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** Results that a key press waits for. */
	let settling: Promise<void> | undefined;

	function select(next: number, scroll = true): void {
		clearTimeout(settled);
		clearTimeout(naming);
		rows[active]?.element.setAttribute("aria-selected", "false");
		rows[active]?.element.removeAttribute("data-pc-next");
		active = next;
		const current = rows[active];
		if (!current) {
			input.removeAttribute("aria-activedescendant");
			preview(side, undefined, matched);
			return;
		}
		current.element.setAttribute("aria-selected", "true");
		if (current.row.page && input.value.trim()) {
			settled = setTimeout(() => dialog.open && current.element.setAttribute("data-pc-next", ""), SETTLED);
		}
		const name = () => input.setAttribute("aria-activedescendant", current.element.id);
		const early = openedAt + HEARD - performance.now();
		if (early > 0 && !input.value) {
			naming = setTimeout(name, early);
		} else {
			name();
		}
		if (scroll) {
			current.element.scrollIntoView({ block: active === 0 ? "end" : "nearest" });
		}
		preview(side, current.row.page === undefined ? undefined : current.row.href, matched);
	}

	function show(groups: Group[], message = "", quiet = false): void {
		rows = [];
		const blocks = groups
			.filter((group) => group.rows.length > 0)
			.map((group, g) => {
				const block = element("div", "pc-search-group");
				block.setAttribute("role", "group");
				if (group.title) {
					const title = element("div", "pc-search-title", group.title);
					title.id = `pc-search-group-${g}`;
					block.setAttribute("aria-labelledby", title.id);
					block.append(title);
				}
				for (const row of group.rows) {
					const item = option(row, `pc-search-${rows.length}`);
					rows.push({ row, element: item });
					block.append(item);
				}
				return block;
			});
		list.replaceChildren(...blocks);
		list.hidden = rows.length === 0;
		list.scrollTop = 0;
		input.setAttribute("aria-expanded", String(rows.length > 0));
		dialog.toggleAttribute("data-pc-preview", rows.some(({ row }) => row.page !== undefined));
		say(message, quiet);
		active = -1;
		const best = rows.findIndex(({ row }) => row.best);
		select(rows.length > 0 ? Math.max(0, best) : -1, best > 0);
	}

	/** Buttons that limit the results to one part of the site. */
	function showAreas(found: Area[]): void {
		const focused = areas.contains(document.activeElement);
		const current = found.some((area) => area.id === only) ? only : undefined;
		const total: Area = { id: "", title: t("search.all"), count: 0 };
		const buttons = (found.length > 1 ? [total, ...found] : []).map(({ id, title, count }) => {
			const button = element("button", "pc-search-area", title) as HTMLButtonElement;
			button.type = "button";
			button.dataset.area = id;
			button.setAttribute("aria-pressed", String(id === (current ?? "")));
			if (count > 0) {
				button.append(" ", element("span", "pc-search-count", String(count)));
			}
			return button;
		});
		areas.replaceChildren(...buttons);
		areas.hidden = buttons.length === 0;
		if (focused) {
			(buttons.find((button) => button.ariaPressed === "true") ?? input).focus();
		}
	}

	/** A quiet message is for screen readers only. */
	function say(message: string, quiet = false): void {
		status.classList.toggle("pc-sr", quiet);
		status.removeAttribute("data-pc-none");
		if (status.textContent !== message) {
			status.textContent = message;
		}
	}

	function option(row: Row, id: string): HTMLElement {
		const item = row.href ? element("a", "pc-search-option") : element("div", "pc-search-option");
		if (row.href) {
			(item as HTMLAnchorElement).href = row.href;
		}
		item.id = id;
		item.tabIndex = -1;
		item.setAttribute("role", "option");
		item.setAttribute("aria-selected", "false");
		item.toggleAttribute("data-inside", Boolean(row.inside));
		const text = element("span", "pc-search-text");
		const label = element("span", "pc-search-label");
		label.append(...pieces(row.label));
		text.append(label);
		if (row.trail && row.trail.length > 0) {
			text.append(element("span", "pc-search-trail", row.trail.join(" › ")));
		}
		if (row.detail && row.detail.length > 0) {
			const detail = element(row.code ? "code" : "span", "pc-search-detail");
			detail.append(...pieces(row.detail));
			text.append(detail);
		}
		item.append(text);
		return item;
	}

	function choose(row: Row, newTab: boolean): void {
		if (row.href) {
			remember(row, matched);
			if (newTab) {
				open(row.href, "_blank", "noopener");
				return;
			}
			dialog.close();
			location.assign(row.href);
			return;
		}
		const done = row.run?.();
		if (!done) {
			return;
		}
		done.then(
			(message) => say(message),
			() => say(t("search.action.failed")),
		);
	}

	function remember(row: Row, found: Set<string>): void {
		if (row.page === undefined || !row.href) {
			return;
		}
		saveRecent(base, row.page);
		if (found.size > 0) {
			const { pathname: path } = new URL(row.href, location.href);
			sessionStorage.setItem(arrived, JSON.stringify({ path, matched: [...found].slice(0, 200) }));
		}
	}

	async function update(): Promise<void> {
		const mine = ++turn;
		const typed = input.value;
		const late = setTimeout(() => mine === turn && say(t("search.busy")), SLOW);
		try {
			const view = await compose(typed);
			if (mine === turn) {
				matched = view.matched;
				shown = typed;
				showAreas(view.areas ?? []);
				show(view.groups, view.message, view.quiet);
				const isNothing = view.matched === NOTHING && Boolean(view.message);
				status.toggleAttribute("data-pc-none", isNothing);
				document.dispatchEvent(new CustomEvent("pancakemd:event", { detail: { name: "search", data: { query: typed.trim(), found: !isNothing } } }));
			}
		} catch (error) {
			if (mine === turn) {
				console.warn("[pancakemd] search failed", error);
				matched = NOTHING;
				shown = typed;
				const problem = navigator.onLine ? t("search.failed") : t("search.offline");
				const again: Row = { label: [[t("search.again"), false]], run: () => void update() };
				showAreas([]);
				show([{ rows: [again] }], problem);
			}
		} finally {
			clearTimeout(late);
		}
	}

	async function compose(typed: string): Promise<{ groups: Group[]; message?: string; quiet?: boolean; matched: Set<string>; areas?: Area[] }> {
		const text = typed.trim();
		if (text.startsWith(">")) {
			return listed(t("search.actions"), actionRows(text.slice(1)), t("search.actions.none"));
		}
		if (text.startsWith("#") && !/^#\d/.test(text)) {
			return listed(t("toc"), headingRows(text.slice(1)), t("search.headings.none"));
		}
		if (!text) {
			return { groups: startGroups(await engine.index(), base, close, t), matched: NOTHING };
		}
		const category = document.querySelector<HTMLElement>("[data-pc-category]")?.dataset.pcCategory;
		const results = await (hosted ? hostedResults(hosted, text, base) : engine.search(text, category, only, limit));
		const groups = results.pages.map((page) => pageGroup(page, base, results.matched));
		const actions = { title: t("search.actions"), rows: actionRows(text) };
		if (groups.length === 0) {
			const other = await helpRows(results, text);
			return { groups: [actions, { rows: other }], message: t("search.none", { text }), matched: NOTHING };
		}
		if (results.more > 0) {
			groups.push({ rows: [{ label: [[t("search.more", { count: results.more }), false]], run: () => void showMore() }] });
		}
		return { groups: [...groups, actions], ...summary(results, t), matched: results.matched, areas: results.areas };
	}

	/** Adds pages below the ones on screen and goes on from there. */
	async function showMore(): Promise<void> {
		const at = active;
		const { scrollTop } = list;
		limit += PAGES * 2;
		await update();
		list.scrollTop = scrollTop;
		select(Math.min(at, rows.length - 1));
	}

	async function helpRows(results: Results, text: string): Promise<Row[]> {
		const found: Row[] = results.suggestions.map((word) => ({
			label: mark(t("search.instead", { word }), new Set([word])),
			run: () => {
				input.value = word;
				input.focus();
				void update();
			},
		}));
		const { report } = await engine.index();
		if (report) {
			found.push({ label: [[t("search.report"), false]], href: report.replaceAll("{query}", encodeURIComponent(text)) });
		}
		return found;
	}

	function actionRows(typed: string): Row[] {
		return matching(pageActions(t), typed).map((action) => ({
			label: [[action.label, false]],
			href: action.href,
			run: action.run && (() => {
				const done = action.run?.();
				return done ?? close();
			}),
		}));
	}

	function close(): void {
		dialog.close();
	}

	input.addEventListener(
		"input",
		() => {
			clearTimeout(timer);
			turn++;
			limit = PAGES;
			timer = setTimeout(() => void update(), TYPING);
		},
		{ signal },
	);
	dialog.addEventListener(
		"keydown",
		(event) => {
			const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
			if (step !== 0 && areas.contains(event.target as Node)) {
				input.focus();
			} else if (event.isComposing || event.target !== input) {
				return;
			}
			if (step !== 0) {
				event.preventDefault();
				void settle(() => rows.length > 0 && select((active + step + rows.length) % rows.length));
				return;
			}
			if (event.key !== "Enter") {
				return;
			}
			event.preventDefault();
			void settle(() => {
				const row = rows[active]?.row;
				if (row) {
					choose(row, event.ctrlKey || event.metaKey);
				}
			});
		},
		{ signal },
	);

	/** A key right after typing waits for the results of what was typed, instead of using older ones. */
	async function settle(act: () => void): Promise<void> {
		// Opening the box also looks something up, and when that starts later it takes the place of this one.
		while (shown !== input.value) {
			clearTimeout(timer);
			settling ??= update().finally(() => {
				settling = undefined;
			});
			await settling;
		}
		act();
	}

	list.addEventListener(
		"pointermove",
		(event) => {
			const at = rows.findIndex(({ element }) => element.contains(event.target as Node));
			if (at >= 0 && at !== active && event.pointerType === "mouse") {
				select(at, false);
			}
		},
		{ signal },
	);
	for (const place of [list, areas]) {
		place.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
	}
	areas.addEventListener(
		"click",
		(event) => {
			const area = (event.target as Element).closest<HTMLElement>("[data-area]")?.dataset.area;
			if (area !== undefined) {
				only = area || undefined;
				limit = PAGES;
				void update();
			}
		},
		{ signal },
	);
	dialog.addEventListener(
		"click",
		(event) => {
			if (event.target === dialog) {
				close();
				return;
			}
			const chosen = rows.find(({ element }) => element.contains(event.target as Node));
			if (!chosen) {
				return;
			}
			if (chosen.row.href && (event.ctrlKey || event.metaKey || event.shiftKey)) {
				remember(chosen.row, matched);
				return;
			}
			event.preventDefault();
			choose(chosen.row, false);
		},
		{ signal },
	);
	dialog.addEventListener(
		"close",
		() => {
			only = undefined;
			preview(side, undefined, NOTHING);
		},
		{ signal },
	);
	signal.addEventListener("abort", () => clearTimeout(timer));

	return {
		opened() {
			forgetPages();
			if (used) {
				engine.refresh().catch(() => {});
			}
			used = true;
			openedAt = performance.now();
			input.removeAttribute("aria-activedescendant");
			void update();
		},
	};
}

function listed(title: string, rows: Row[], none: string) {
	return { groups: [{ title, rows }], message: rows.length > 0 ? "" : none, matched: NOTHING };
}

function summary({ corrected, query, partial, missing, pages }: Results, t: Translate): { message: string; quiet?: boolean } {
	const quote = (list: string[]) => list.map((word) => `“${word}”`).join(", ");
	if (corrected.length > 0) {
		return { message: t("search.corrected", { text: query }) };
	}
	if (missing.length > 0) {
		return { message: t("search.missing", { words: quote(missing) }) };
	}
	if (partial) {
		return { message: t("search.partial") };
	}
	return { message: t("search.count", { count: pages.length }), quiet: true };
}

function pageGroup({ title, trail, url, hits }: PageResult, base: string, matched: Set<string>): Group {
	const own = hits.find((hit) => hit.section === 0);
	const page: Recent = [url, title, trail];
	const top: Row = { label: mark(title, matched), href: address(base, url), trail, detail: own?.excerpt, code: own?.code, page, best: hits[0] === own };
	const inside = hits
		.filter((hit) => hit !== own)
		.map((hit): Row => ({
			label: mark(hit.heading, matched),
			href: address(base, hit.url),
			detail: hit.excerpt,
			code: hit.code,
			inside: true,
			page,
			best: hits[0] === hit,
		}));
	return { rows: [top, ...inside] };
}

/** Hosted search can also find pages outside this site. */
function address(base: string, url: string): string {
	return /^(?:https?:|\/)/.test(url) ? url : base + url;
}

function startGroups({ start }: Manifest, base: string, close: () => void, t: Translate): Group[] {
	const here = location.pathname.slice(base.length);
	const row = (page: Recent): Row => ({ label: [[page[1], false]], href: base + page[0], trail: page[2], page });
	const recent = readRecent(base).filter(([url]) => url !== here);
	const top = start.filter(([url]) => url !== here && !recent.some((page) => page[0] === url));
	const clear: Row = {
		label: [[t("search.recent.clear"), false]],
		run: () => {
			localStorage.removeItem(recentKey(base));
			close();
		},
	};
	const actions = pageActions(t).slice(0, 3);
	return [
		{ title: t("search.recent"), rows: recent.map((page) => row(page)) },
		{ title: t("search.start"), rows: top.slice(0, RECENT).map(([url, title]) => row([url, title, []])) },
		{
			title: t("search.actions"),
			rows: [
				...actions.map((action): Row => ({ label: [[action.label, false]], href: action.href, run: action.run && (() => action.run?.() ?? close()) })),
				...(recent.length > 0 ? [clear] : []),
			],
		},
	];
}

function headingRows(typed: string): Row[] {
	const headings = [...document.querySelectorAll<HTMLElement>(".pc-content :is(h2, h3, h4)[id]")];
	const items = headings.map((heading) => ({ label: headingText(heading), heading }));
	return matching(items, typed).map(({ label, heading }) => ({
		label: [[label, false]],
		href: `#${encodeURIComponent(heading.id)}`,
		inside: heading.tagName !== "H2",
	}));
}

function headingText(heading: HTMLElement): string {
	const copy = heading.cloneNode(true) as HTMLElement;
	for (const extra of copy.querySelectorAll("button, .pc-sr, [aria-hidden='true']")) {
		extra.remove();
	}
	return copy.textContent.trim();
}

/** Items with every typed word at the start of one of their words. */
function matching<T extends Pick<Action, "label">>(items: T[], typed: string): T[] {
	const wanted = fold(typed).split(/\s+/).filter(Boolean);
	return items.filter(({ label }) => {
		const own = [...words(label).map((word) => word.term), ...fold(label).split(/\s+/)];
		return wanted.every((word) => own.some((other) => other.startsWith(word)));
	});
}

const recentKey = (base: string) => `pc-recent:${base}`;

function readRecent(base: string): Recent[] {
	try {
		const list: unknown = JSON.parse(localStorage.getItem(recentKey(base)) ?? "[]");
		return Array.isArray(list) ? list.filter((page): page is Recent => Array.isArray(page) && Array.isArray(page[2])) : [];
	} catch {
		return [];
	}
}

function saveRecent(base: string, page: Recent): void {
	try {
		localStorage.setItem(recentKey(base), JSON.stringify([page, ...readRecent(base).filter(([url]) => url !== page[0])].slice(0, RECENT)));
	} catch {}
}

function element(tag: string, name: string, text = ""): HTMLElement {
	const created = document.createElement(tag);
	created.className = name;
	created.textContent = text;
	return created;
}

function pieces(list: Piece[]): Node[] {
	return list.map(([text, marked]) => {
		if (!marked) {
			return document.createTextNode(text);
		}
		return element("mark", "pc-search-mark", text);
	});
}
