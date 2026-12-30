import type { ServerWebSocket } from "bun";
import type { DevPage, LiveMessage, TabMessage } from "./live";
import { changeBetween, wholeRegions } from "./parts";

/** One tab of a browser. */
export interface Viewer {
	/** Address of the page, once the tab told it. */
	path?: string;
	/** What the tab shows. */
	page?: DevPage;
	/** The problems that the tab knows about. */
	problems: string;
	needs: "nothing" | "content" | "everything";
	/** Whether the blocks of its text are the ones that the server knows. */
	hasBlocks: boolean;
}

type Socket = ServerWebSocket<Viewer>;

/** Pages that were sent last, for tabs that have yet to say which one they show. */
const REMEMBERED = 40;

export function newViewer(): Viewer {
	return { problems: "", needs: "nothing", hasBlocks: true };
}

/**
 * Knows what every open tab shows, so that a change on the disk goes there as the few parts of the page that became
 * different. The browser then does not have to ask for the page, nor read it all again.
 */
export class OpenPages {
	private tabs = new Set<Socket>();
	private remembered = new Map<string, { page: DevPage; changes: number }>();
	private changes = 0;
	/** How often styles, scripts or files changed. A tab that opens meanwhile can have old ones. */
	assets = 0;
	private sending = Promise.resolve();

	/** `make` gives a page as it is now, or nothing when the address does not have one. */
	constructor(private make: (path: string) => Promise<DevPage | undefined>) {}

	remember(page: DevPage): void {
		this.remembered.delete(page.details.version);
		this.remembered.set(page.details.version, { page, changes: this.changes });
		const [oldest] = this.remembered.keys();
		if (oldest !== undefined && this.remembered.size > REMEMBERED) {
			this.remembered.delete(oldest);
		}
	}

	opened(tab: Socket): void {
		this.tabs.add(tab);
	}

	closed(tab: Socket): void {
		this.tabs.delete(tab);
	}

	/** A tab tells what it shows. Something may have changed since it got that. */
	told(tab: Socket, message: TabMessage): void {
		if ("isLost" in message) {
			tab.data.hasBlocks = false;
			const { page } = tab.data;
			page && send(tab, { type: "page", details: page.details, title: page.parts.title, whole: false, ...wholeRegions(page.parts) });
			return;
		}
		const { path, version, assets } = message;
		if (assets !== this.assets) {
			send(tab, { type: "reload" });
			return;
		}
		const known = this.remembered.get(version);
		tab.data.path = path;
		tab.data.page = known?.page;
		tab.data.problems = problemsOf(known?.page);
		if (known?.changes !== this.changes) {
			tab.data.needs = "everything";
			this.send();
		}
	}

	/** `everything` is for a change that can also be outside of the content, such as in a component. */
	changed(paths: string[] | "*", what: "content" | "everything" = "content"): void {
		this.changes++;
		for (const { data } of this.tabs) {
			const isAffected = paths === "*" || (data.path !== undefined && paths.includes(data.path));
			if (isAffected && data.needs !== "everything") {
				data.needs = what;
			}
		}
		this.send();
	}

	/** Changes that come in while pages are being made go together in the next round. A tab that has yet to tell its page catches up in `told`. */
	private send(): void {
		this.sending = this.sending.then(() => this.sendAll());
	}

	private async sendAll(): Promise<void> {
		const waiting = [...this.tabs].filter(({ data }) => data.needs !== "nothing");
		for (const [path, tabs] of Map.groupBy(waiting, ({ data }) => data.path)) {
			if (path === undefined) {
				continue;
			}
			const needs = new Map(tabs.map((tab) => [tab, tab.data.needs]));
			tabs.forEach(({ data }) => (data.needs = "nothing"));
			const next = await this.make(path).catch(() => undefined);
			for (const tab of tabs) {
				const message = messageFor(tab.data, next, needs.get(tab) === "everything");
				message && send(tab, message);
			}
		}
	}
}

function send(tab: Socket, message: LiveMessage): void {
	tab.send(JSON.stringify(message));
}

/** What a tab needs to get from what it shows to the new version of its page. */
function messageFor(viewer: Viewer, next: DevPage | undefined, everything: boolean): LiveMessage | undefined {
	const { page } = viewer;
	if (!page || !next || page.status !== next.status) {
		return { type: "reload" };
	}
	const { details } = next;
	const before = page.parts;
	const after = next.isIncomplete ? before : next.parts;
	if (before.head !== after.head) {
		return { type: "reload" };
	}
	const change = changeBetween(before, after, { code: everything, inBlocks: viewer.hasBlocks });
	const problems = problemsOf(next);
	const isSame = !change && before.title === after.title && problems === viewer.problems;
	viewer.problems = problems;
	if (!next.isIncomplete) {
		viewer.page = next;
	}
	return isSame ? undefined : { type: "page", details, title: after.title, whole: everything, ...(change ?? { regions: [] }) };
}

function problemsOf(page: DevPage | undefined): string {
	return JSON.stringify(page?.details.problems ?? []);
}
