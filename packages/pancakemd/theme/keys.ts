export interface Key {
	/** What the reader presses, as in KeyboardEvent.key, in lower case. */
	key: string;
	text: string;
	symbol?: string;
	/** Name for screen readers when the cap shows only a symbol. */
	spoken?: string;
}

export interface Combination {
	keys: Key[];
	/** How the combination is written for the script that lights it up. */
	id: string;
}

const NAMED: Record<string, Key> = {
	ctrl: { key: "control", text: "Ctrl" },
	cmd: { key: "meta", text: "", symbol: "⌘", spoken: "Command" },
	win: { key: "meta", text: "Win" },
	alt: { key: "alt", text: "Alt" },
	option: { key: "alt", text: "", symbol: "⌥", spoken: "Option" },
	shift: { key: "shift", text: "Shift", symbol: "⇧" },
	enter: { key: "enter", text: "Enter", symbol: "↵" },
	tab: { key: "tab", text: "Tab", symbol: "⇥" },
	esc: { key: "escape", text: "Esc" },
	space: { key: " ", text: "Space" },
	backspace: { key: "backspace", text: "Backspace", symbol: "⌫" },
	delete: { key: "delete", text: "Del" },
	capslock: { key: "capslock", text: "Caps Lock", symbol: "⇪" },
	up: { key: "arrowup", text: "", symbol: "↑", spoken: "Up arrow" },
	down: { key: "arrowdown", text: "", symbol: "↓", spoken: "Down arrow" },
	left: { key: "arrowleft", text: "", symbol: "←", spoken: "Left arrow" },
	right: { key: "arrowright", text: "", symbol: "→", spoken: "Right arrow" },
	pageup: { key: "pageup", text: "Page Up" },
	pagedown: { key: "pagedown", text: "Page Down" },
	home: { key: "home", text: "Home" },
	end: { key: "end", text: "End" },
	insert: { key: "insert", text: "Ins" },
	plus: { key: "+", text: "+" },
	comma: { key: ",", text: "," },
};

const ALIASES: Record<string, string> = {
	control: "ctrl",
	command: "cmd",
	meta: "cmd",
	super: "win",
	windows: "win",
	opt: "option",
	return: "enter",
	escape: "esc",
	spacebar: "space",
	del: "delete",
	caps: "capslock",
	arrowup: "up",
	arrowdown: "down",
	arrowleft: "left",
	arrowright: "right",
	pgup: "pageup",
	pgdn: "pagedown",
	ins: "insert",
};

const ON_MAC: Record<string, string> = { ctrl: "cmd", mod: "cmd", win: "cmd", alt: "option" };
const ELSEWHERE: Record<string, string> = { cmd: "ctrl", mod: "ctrl", option: "alt" };

/** "Ctrl+K, Ctrl+S" as combinations of keys. "Ctrl++" and "Ctrl+," mean the plus and comma keys. */
export function parseKeys(source: string): string[][] {
	const text = source.trim().replace(/(^|\+)\s*\+(?=\s*(?:,|$))/g, "$1plus").replace(/(^|\+)\s*,(?=\s*(?:,|$))/g, "$1comma");
	return text
		.split(",")
		.map((part) => part.split("+").flatMap((name) => name.trim() || []))
		.filter((names) => names.length > 0);
}

export function hasPlatformKey(combinations: string[][]): boolean {
	return combinations.flat().some((name) => normal(name) === "mod");
}

export function resolveKeys(names: string[], platform?: "mac" | "other"): Combination {
	const swap = platform === "mac" ? ON_MAC : platform === "other" ? ELSEWHERE : {};
	const keys = names.map((name) => {
		const id = normal(name);
		return NAMED[swap[id] ?? id] ?? { key: name.toLowerCase(), text: name.length === 1 ? name.toUpperCase() : name };
	});
	return { keys, id: keys.map((key) => (key.key === " " ? "space" : key.key)).join(" ") };
}

function normal(name: string): string {
	const id = name.toLowerCase().replace(/[\s_-]+(?=\w)/g, "");
	return ALIASES[id] ?? id;
}
