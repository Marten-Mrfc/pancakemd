import { type FSWatcher, type WatchEventType, statSync, statfsSync, watch } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Diagnostic } from "../diagnostics";

/** The path is from the folder, with forward slashes. */
export type Changed = (path: string, event: WatchEventType) => void;
/** Follows the files in a folder, until the function that it gives is called or the folder is gone. */
export type Follow = (dir: string, recursive: boolean, changed: Changed, gone?: () => void) => () => void;

/** What a system says when it follows as many files as it may. */
const LIMITS = ["ENOSPC", "EMFILE", "ENFILE"];
/**
 * Drives that do not tell what another computer changes on them, by their number in Linux: 9P, NFS, SMB (three kinds)
 * and VirtualBox. For WSL, Windows is another computer.
 */
const SILENT_DRIVES = [0x01021997, 0x6969, 0x517b, 0xfe534d42, 0xff534d42, 0x786f4256];
const SKIPPED = ["node_modules", ".git"];
const SOONEST = 200;
const LATEST = 5000;
/** How much longer than a look at all files the pause after it is. */
const REST = 8;

/** The time of a file can lag behind the clock this much. */
const TICK = 20;

const BY_ITSELF = "so pancakemd dev looks for changes by itself";
const REASONS = {
	limit: {
		message: `this system cannot follow more files, ${BY_ITSELF}`,
		hint: process.platform === "linux" ? "Edits show sooner after: sudo sysctl fs.inotify.max_user_watches=524288 fs.inotify.max_user_instances=512" : undefined,
	},
	drive: {
		message: `this drive does not tell about every change, ${BY_ITSELF}`,
		hint: "Edits show sooner when the site is on a drive of this computer. In WSL that is a folder such as ~/docs, not one in /mnt/c",
	},
};

/**
 * Lets the system tell about changes, and looks for them now and then where it does not. `looks` is for places that can't
 * be recognised, such as a folder that a container shares with Windows.
 */
export function follower(looks: boolean, report: (problems: Diagnostic[]) => void): Follow {
	const told = new Set<string>();
	const explain = (reason: keyof typeof REASONS) => {
		if (!told.has(reason)) {
			told.add(reason);
			report([{ level: "warning", code: `dev/${reason}`, ...REASONS[reason] }]);
		}
	};
	return (dir, recursive, changed, gone) => {
		const since = Date.now() - TICK;
		let isFollowing = true;
		let watcher: FSWatcher | undefined;
		let files: LookedAt | undefined;
		const look = () => {
			files ??= new LookedAt(dir, recursive, changed, since);
		};
		const failed = (error: Error & { code?: string }): boolean => {
			watcher?.close();
			const isLimit = LIMITS.includes(error.code ?? "");
			if (isLimit && isFollowing) {
				explain("limit");
				look();
			}
			return isLimit;
		};
		try {
			watcher = watch(dir, { recursive }, (event, name) => {
				if (name) {
					const path = name.toString().replaceAll("\\", "/");
					files?.told(path);
					changed(path, event);
				}
			});
			watcher.on("error", (error) => failed(error) || gone?.());
		} catch (error) {
			if (!failed(error as Error)) {
				throw error;
			}
		}
		if (looks) {
			look();
		} else if (isSilent(dir)) {
			explain("drive");
			look();
		}
		return () => {
			isFollowing = false;
			watcher?.close();
			files?.stop();
		};
	};
}

function isSilent(dir: string): boolean {
	try {
		return process.platform === "linux" && SILENT_DRIVES.includes(statfsSync(dir).type >>> 0);
	} catch {
		return false;
	}
}

const FOLDER = "folder";
const stateOf = ({ mtimeMs, size, ino }: { mtimeMs: number; size: number; ino: number }) => `${mtimeMs} ${size} ${ino}`;

/** The files in a folder as they were at the last look, to find out what changed since then. */
export class LookedAt {
	private known: Map<string, string> | undefined;
	private timer: Timer | undefined;
	private stopped = false;

	/** Files that changed after `since` count as changed at the first look. */
	constructor(
		private dir: string,
		private recursive: boolean,
		private changed: Changed,
		private since: number,
	) {
		void this.look();
	}

	/** The system told about this one, so the next look does not. */
	told(path: string): void {
		const found = statSync(join(this.dir, path), { throwIfNoEntry: false });
		if (found) {
			this.known?.set(path, found.isDirectory() ? FOLDER : stateOf(found));
		} else {
			this.known?.delete(path);
		}
	}

	stop(): void {
		this.stopped = true;
		clearTimeout(this.timer);
	}

	private async look(): Promise<void> {
		const started = performance.now();
		const { known } = this;
		const found = new Map<string, string>();
		const late: string[] = [];
		await this.list("", found, late);
		if (this.stopped) {
			return;
		}
		this.known = found;
		if (known) {
			for (const [path, state] of found) {
				if (known.get(path) !== state) {
					this.changed(path, known.has(path) ? "change" : "rename");
				}
			}
			for (const path of known.keys()) {
				if (!found.has(path)) {
					this.changed(path, "rename");
				}
			}
		} else {
			late.forEach((path) => this.changed(path, "change"));
		}
		const pause = Math.min(LATEST, Math.max(SOONEST, REST * (performance.now() - started)));
		this.timer = setTimeout(() => this.look(), pause);
	}

	/** Files that go while this reads them are left out, and so are folders that can't be read. */
	private async list(folder: string, found: Map<string, string>, late: string[]): Promise<void> {
		const entries = await readdir(join(this.dir, folder), { withFileTypes: true }).catch(() => []);
		await Promise.all(
			entries.map(async (entry) => {
				const path = folder ? `${folder}/${entry.name}` : entry.name;
				if (entry.isDirectory()) {
					found.set(path, FOLDER);
					if (this.recursive && !SKIPPED.includes(entry.name)) {
						await this.list(path, found, late);
					}
					return;
				}
				const file = await stat(join(this.dir, path)).catch(() => undefined);
				if (file) {
					found.set(path, stateOf(file));
					if (Math.max(file.mtimeMs, file.ctimeMs) > this.since) {
						late.push(path);
					}
				}
			}),
		);
	}
}
