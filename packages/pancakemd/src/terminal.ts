import { fstatSync, writeSync } from "node:fs";

type Environment = Record<string, string | undefined>;

/** What a terminal can do besides colours. */
export interface Features {
	links: boolean;
	/** A wavy line in its own colour below a text. */
	wavy: boolean;
	/** Shows how far the work is in the tab, the taskbar or the dock. */
	progress: boolean;
	title: boolean;
	/** Copies a text for us, also from another computer. */
	clipboard: boolean;
	/** The number of the code that shows a message outside of the terminal. */
	messages?: 9 | 99 | 777;
}

const NONE: Features = { links: false, wavy: false, progress: false, title: false, clipboard: false };
const ALL: Features = { links: true, wavy: true, progress: true, title: true, clipboard: true };

const PROGRAMS: Record<string, Features> = {
	vscode: { ...ALL, messages: 99 },
	zed: { ...ALL, progress: false },
	"iTerm.app": { ...ALL, messages: 9 },
	WezTerm: { ...ALL, messages: 777 },
	ghostty: { ...ALL, messages: 777 },
	kitty: { ...ALL, messages: 99 },
	alacritty: { ...ALL, progress: false },
	rio: { ...ALL, progress: false },
	mintty: { ...ALL, clipboard: false },
};

/** Terminals that say who they are in TERM. */
const TERMS: [name: RegExp, features: Features][] = [
	[/ghostty/, PROGRAMS.ghostty as Features],
	[/kitty/, PROGRAMS.kitty as Features],
	[/alacritty/, PROGRAMS.alacritty as Features],
	[/foot/, { ...ALL, progress: false, messages: 777 }],
];

/** What the terminal with these variables can do. One that is not known gets only what every terminal has. */
export function featuresOf(env: Environment, platform: string = process.platform): Features {
	if (env.CI || env.TMUX || env.STY) {
		return NONE;
	}
	const named = PROGRAMS[env.TERM_PROGRAM ?? ""] ?? TERMS.find(([name]) => name.test(env.TERM ?? ""))?.[1];
	if (named) {
		return named;
	}
	if (env.WT_SESSION) {
		return { ...ALL, messages: 777 };
	}
	if (Number(env.VTE_VERSION) >= 5200) {
		return { ...ALL, progress: Number(env.VTE_VERSION) >= 8000, clipboard: false };
	}
	if (env.KONSOLE_VERSION) {
		return { ...ALL, wavy: false, progress: Number(env.KONSOLE_VERSION) >= 260400, clipboard: false };
	}
	// Windows Terminal does not say so when it opens for a program that was started elsewhere. The older console skips what it does not know.
	return platform === "win32" ? { ...ALL, wavy: false, clipboard: false } : NONE;
}

/** With FORCE_COLOR the colours say nothing about the terminal. A file or pipe gets no codes. */
function isTerminal(): boolean {
	return Bun.enableANSIColors && (!process.env.FORCE_COLOR || fstatSync(1).isCharacterDevice());
}

let known: Features | undefined;

export function features(): Features {
	return (known ??= find());
}

/** FORCE_HYPERLINK is for a terminal that knows links and is not in the list, or the other way around. */
function find(): Features {
	const { FORCE_HYPERLINK } = process.env;
	const found = isTerminal() ? featuresOf(process.env) : NONE;
	return FORCE_HYPERLINK && Bun.enableANSIColors ? { ...found, links: FORCE_HYPERLINK !== "0" } : found;
}

/** Writes a code. Asking for `process.stdout` takes 7 ms, and a code that does not arrive is no reason to stop. */
function send(code: string): void {
	try {
		writeSync(1, code);
	} catch {
		// The terminal is busy or gone.
	}
}

const osc = (text: string) => `\x1b]${text}\x1b\\`;

/** What to undo when the program ends, whatever ends it. */
const undo = new Map<string, string>();

/** Gives the terminal back as it was. */
export function restoreTerminal(): void {
	if (undo.size > 0) {
		send([...undo.values()].join(""));
		undo.clear();
	}
}

let isWatched = false;

function undoLater(name: string, code: string): void {
	undo.set(name, code);
	if (!isWatched) {
		isWatched = true;
		process.on("exit", restoreTerminal);
	}
}

let lastProgress: Progress = "none";

export type Progress = "busy" | "failed" | "none" | number;

/** Shows work in the tab and the taskbar: how far it is between 0 and 1, that it runs, or that it failed. */
export function showProgress(state: Progress): void {
	if (!features().progress || state === lastProgress) {
		return;
	}
	lastProgress = state;
	if (state === "none") {
		undo.delete("progress") && send(osc("9;4;0;0"));
		return;
	}
	undoLater("progress", osc("9;4;0;0"));
	send(osc(state === "busy" ? "9;4;3;0" : state === "failed" ? "9;4;2;100" : `9;4;1;${Math.round(Math.min(1, state) * 100)}`));
}

/** Codes in a name of a file or a page would do something else here. */
const plain = (text: string) => text.replace(/[\x00-\x1f\x7f-\x9f]/g, " ");

let lastTitle: string | undefined;

/** The name of the tab. The terminal keeps the one from before, or makes its own again after an empty one. */
export function setTitle(title: string): void {
	if (!features().title || title === lastTitle) {
		return;
	}
	if (!undo.has("title")) {
		send("\x1b[22;0t");
		undoLater("title", `${osc("0;")}\x1b[23;0t`);
	}
	lastTitle = title;
	send(osc(`0;${plain(title)}`));
}

export function hideCursor(): void {
	undoLater("cursor", "\x1b[?25h");
	send("\x1b[?25l");
}

export function showCursor(): void {
	undo.delete("cursor") && send("\x1b[?25h");
}

/** The terminal shows everything between these at once, so that a line that is drawn again does not flicker. */
export const atOnce = (text: string) => `\x1b[?2026h${text}\x1b[?2026l`;

/** A message for somebody who went to do something else. */
export function notify(title: string, text: string): void {
	const code = features().messages;
	if (code === 777) {
		send(osc(`777;notify;${plain(title).replaceAll(";", ",")};${plain(text)}`));
	} else if (code === 99) {
		send(osc(`99;o=unfocused;${plain(`${title}: ${text}`)}`));
	} else if (code === 9) {
		send(osc(`9;${plain(`${title}: ${text}`)}`));
	}
}

/** The command that copies what it reads, on systems that have one. It copies on the computer it runs on. */
function copyCommand(): string[] | undefined {
	if (process.env.SSH_CONNECTION) {
		return undefined;
	}
	return { win32: ["clip"], darwin: ["pbcopy"] }[process.platform as string];
}

export function canCopy(): boolean {
	return features().clipboard || copyCommand() !== undefined;
}

export function copy(text: string): void {
	const command = copyCommand();
	if (command) {
		Bun.spawn(command, { stdin: Buffer.from(text), stdout: "ignore", stderr: "ignore" });
		return;
	}
	send(osc(`52;c;${Buffer.from(text).toString("base64")}`));
}

/** Text that opens an address when somebody clicks on it. */
export function hyperlink(text: string, address: string): string {
	return features().links ? `\x1b]8;;${address}\x1b\\${text}\x1b]8;;\x1b\\` : text;
}
