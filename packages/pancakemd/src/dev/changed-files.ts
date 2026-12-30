import { statSync } from "node:fs";
import { resolve } from "node:path";

/** Editors write a file in a few steps, which arrive as separate events. */
const QUIET = process.platform === "win32" ? 5 : 2;
/** Some editors take a file away before they put the new one in its place, and others empty it before they write. */
const UNFINISHED = 25;
/** The longest that a change waits while others keep coming, such as during a checkout. */
const LONGEST = 250;

/** Gathers files that change shortly after each other, so that a rename or a checkout is taken in as one change. */
export class ChangedFiles {
	private files = new Set<string>();
	private timer: Timer | undefined;
	private since = 0;

	/** Paths can be from `folder`, or full ones. */
	constructor(
		private folder: string,
		private changed: (files: string[]) => void,
	) {}

	add(file: string): void {
		const now = performance.now();
		if (this.files.size === 0) {
			this.since = now;
		}
		this.files.add(file);
		if (now - this.since > LONGEST) {
			clearTimeout(this.timer);
			this.finish();
			return;
		}
		this.wait(QUIET, () => (this.isUnfinished() ? this.wait(UNFINISHED, () => this.finish()) : this.finish()));
	}

	stop(): void {
		clearTimeout(this.timer);
		this.files.clear();
	}

	private wait(time: number, then: () => void): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(then, time);
	}

	/** Only files that went or are empty. With another file next to them it is a rename. */
	private isUnfinished(): boolean {
		return [...this.files].every((file) => !statSync(resolve(this.folder, file), { throwIfNoEntry: false })?.size);
	}

	private finish(): void {
		const files = [...this.files];
		this.files.clear();
		this.changed(files);
	}
}
