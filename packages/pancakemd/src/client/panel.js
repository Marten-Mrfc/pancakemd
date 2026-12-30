/** Shared by the overlay and the toolbar. Both live in a shadow root, so the site's styles and theirs never mix. */
export const BASE_STYLE = `
	:host { all: initial; }
	* { box-sizing: border-box; }
	.root {
		--bg: light-dark(#fff, #18191c);
		--raised: light-dark(#f4f5f6, #232529);
		--text: light-dark(#1b1d21, #eceef0);
		--muted: light-dark(#5c626b, #a2a8b1);
		--line: light-dark(#d9dce0, #383b41);
		--error: light-dark(#b3261e, #ff8a80);
		--warning: light-dark(#855300, #f2b84b);
		--focus: light-dark(#1a66d6, #7db2ff);
		--solid: #1f55d6;
		--tip: light-dark(#eaf1fd, #20293a);
		--string: light-dark(#1f7a3a, #8fd19e);
		--keyword: light-dark(#8b2fb0, #d7a1ee);
		--quiet: light-dark(#68707b, #98a0ab);
		color: var(--text);
		font: 14px/1.5 system-ui, sans-serif;
	}
	.mono, pre { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 13px; }
	button {
		font: inherit; color: inherit; background: none; border: 1px solid var(--line); border-radius: 6px;
		padding: 4px 10px; cursor: pointer;
	}
	button:hover { background: var(--raised); }
	:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
	.link { border: 0; padding: 0; text-align: start; text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }
	.link:hover { background: none; }
	pre { margin: 0; padding: 10px 0; overflow-x: auto; background: var(--raised); border-radius: 8px; tab-size: 2; }
	pre em { font-style: normal; }
	pre div { display: block; min-width: max-content; padding: 0 12px; }
	pre i { display: inline-block; min-width: 3ch; margin-inline-end: 12px; text-align: end; font-style: normal; color: var(--muted); user-select: none; }
	pre .hit { background: color-mix(in srgb, currentColor 0%, var(--error) 16%); }
	.warning pre .hit { background: color-mix(in srgb, currentColor 0%, var(--warning) 18%); }
	h2, p { margin: 0; }
`;

export function element(tag, properties = {}, ...children) {
	const { class: className, ...rest } = properties;
	const node = Object.assign(document.createElement(tag), rest);
	if (className) {
		node.className = className;
	}
	node.append(...children.filter((child) => child !== undefined && child !== null && child !== false));
	return node;
}

export function mount(name, style) {
	const host = document.createElement(name);
	const shadow = host.attachShadow({ mode: "open" });
	const theme = document.documentElement.dataset.pcTheme;
	const root = element("div", { class: "root" });
	root.style.colorScheme = theme ?? "light dark";
	shadow.append(element("style", { textContent: BASE_STYLE + style }), root);
	document.documentElement.append(host);
	return { host, root };
}

/** Opens a file in the editor, or copies its place when there is no editor that dev can start. */
export async function openFile(position, button) {
	const response = await fetch("/__pancakemd/open", { method: "POST", body: JSON.stringify(position) });
	if (response.ok) {
		return;
	}
	const label = button.textContent;
	const path = [position.file, position.line].filter(Boolean).join(":");
	const copied = await navigator.clipboard?.writeText(path).then(() => true, () => false);
	button.textContent = copied ? "No editor found, so the path was copied" : path;
	setTimeout(() => {
		button.textContent = label;
	}, 2500);
}

export function problemView(problem) {
	const { excerpt } = problem;
	const place = [problem.file, excerpt?.line, excerpt?.line && excerpt.column].filter(Boolean).join(":");
	const link =
		excerpt &&
		element("button", { class: "link mono", type: "button", textContent: place, title: "Open in your editor" });
	link?.addEventListener("click", () => openFile(excerpt, link));
	return element(
		"section",
		{ class: problem.level },
		element("p", { class: "message", textContent: problem.message }),
		link ?? (place && element("p", { class: "mono", textContent: place })),
		excerpt && sourceView(excerpt),
		problem.hint && element("p", { class: "hint", textContent: problem.hint }),
	);
}

/** The first that fits wins: comments, texts, words of the language, tags. Enough to read a few lines by. */
const TOKENS = [
	["quiet", String.raw`\/\/.*|\/\*.*?\*\/|<!--.*?-->`],
	["string", String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\`(?:[^\`\\]|\\.)*\``],
	["keyword", String.raw`\b(?:import|export|default|from|function|return|const|let|if|else|for|of|in|new|throw|async|await|class|extends|type|interface|true|false|null|undefined)\b`],
	["focus", String.raw`<\/?[A-Za-z][\w.]*`],
];
const TOKEN = new RegExp(TOKENS.map(([, pattern]) => `(${pattern})`).join("|"), "g");
const IS_CODE = /\.[cm]?[jt]sx?$/;

function coloured(text, file) {
	if (!IS_CODE.test(file)) {
		return [text];
	}
	const parts = [];
	let end = 0;
	for (const match of text.matchAll(TOKEN)) {
		const kind = TOKENS[match.slice(1).findIndex((group) => group !== undefined)][0];
		const part = element("em", { textContent: match[0] });
		part.style.color = `var(--${kind})`;
		parts.push(text.slice(end, match.index), part);
		end = match.index + match[0].length;
	}
	return [...parts, text.slice(end)];
}

/** With a wavy line under the word where it went wrong. */
function lineParts(text, column, file) {
	const word = column && /^(?:[\w$.-]+|\S)/.exec(text.slice(column - 1))?.[0];
	if (!word) {
		return coloured(text || " ", file);
	}
	const end = column - 1 + word.length;
	return [...coloured(text.slice(0, column - 1), file), element("span", { class: "at", textContent: word }), ...coloured(text.slice(end), file)];
}

export function sourceView({ file, lines, start, line, column }) {
	const rows = lines.map((text, i) => {
		const isHit = start + i === line;
		return element("div", { class: isHit ? "hit" : "" }, element("i", { textContent: start + i }), ...lineParts(text, isHit && column, file));
	});
	return element("pre", { tabIndex: 0 }, ...rows);
}
