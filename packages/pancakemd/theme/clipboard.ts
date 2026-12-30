import { t } from "pancakemd/client";

const CONFIRM_MILLIS = 1600;

const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
/** A screen reader needs a moment before it follows a region that was not there yet. */
const HEARD_MILLIS = 250;

/** Made with the page: screen readers do not follow a region that appears together with its first message. */
if (typeof document !== "undefined") {
	region(document.body);
}

/** Copies text and marks the target with data-copied (or data-copy-failed) for a moment. */
export async function copy(text: string, target: HTMLElement): Promise<void> {
	const done = await write(text);
	clearTimeout(timers.get(target));
	target.toggleAttribute("data-copied", done);
	target.toggleAttribute("data-copy-failed", !done);
	announce(t(done ? "copy.done" : "copy.failed"));
	timers.set(
		target,
		setTimeout(() => {
			target.removeAttribute("data-copied");
			target.removeAttribute("data-copy-failed");
		}, CONFIRM_MILLIS),
	);
}

/** Tells screen readers something that sighted readers see happen. */
export function announce(message: string): void {
	// Everything outside an open window is silent, so a window gets a region of its own.
	const host = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document.body;
	const target = host.querySelector(":scope > .pc-sr[role=status]") ?? region(host);
	target.textContent = "";
	setTimeout(() => {
		target.textContent = message;
	}, HEARD_MILLIS);
}

function region(host: Element): HTMLElement {
	host.insertAdjacentHTML("beforeend", '<div class="pc-sr" role="status"></div>');
	return host.lastElementChild as HTMLElement;
}

/** Loaded ahead of the click, because Safari only lets a script copy right after one. */
const selection = typeof document !== "undefined" && !navigator.clipboard ? import("./clipboard-selection") : undefined;

async function write(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		return (await (selection ?? import("./clipboard-selection"))).writeWithSelection(text);
	}
}
