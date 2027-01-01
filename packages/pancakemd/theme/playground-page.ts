export interface Sources {
	html: string;
	css: string;
	js: string;
}

export interface Look {
	dark: boolean;
	font: string;
	color: string;
	background: string;
	accent: string;
}

/** Runs in the frame: sends what the code logs, and its mistakes, to the page around it. */
const REPORT = `(()=>{
const send=(level,values)=>parent.postMessage({pcPlayground:level,text:values.map(show).join(" ")},"*");
const show=(value)=>{
if(typeof value==="string")return value;
if(value instanceof Error)return String(value);
if(value instanceof Element)return value.outerHTML;
if(typeof value==="function"||typeof value==="symbol"||typeof value==="bigint"||value===undefined)return String(value);
if(value instanceof Map||value instanceof Set)return value.constructor.name+" "+show([...value]);
try{const json=(space)=>JSON.stringify(value,(key,item)=>typeof item==="bigint"?String(item):item,space)??String(value);const text=json(1).replace(/\\n */g," ");return text.length>72?json(2):text}catch{return String(value)}
};
for(const level of["log","info","debug","warn","error"]){const own=console[level];console[level]=(...values)=>{send(level,values);own(...values)}}
addEventListener("error",(event)=>{if(event.message){event.preventDefault();send("error",[event.message])}});
addEventListener("unhandledrejection",(event)=>{event.preventDefault();send("error",[event.reason])});
})()`;

/** A script with imports or a loose \`await\` has to be a module. Others share their names with \`onclick\` in the HTML. */
export const isModule = (js: string) => /^\s*(?:import\b(?!\s*\()|export\b)|^(?:const|let|var)?[^\n(){}]*\bawait\b/m.test(js);

const inside = (code: string, tag: string) => code.replaceAll(new RegExp(`</(?=${tag})`, "gi"), "<\\/");

/** A whole page for a frame. It has a look of its own, close to that of the site, so that plain HTML fits in. */
export function playgroundPage({ html, css, js }: Sources, { dark, font, color, background, accent }: Look): string {
	const base = `:root{color-scheme:${dark ? "dark" : "light"};accent-color:${accent}}body{margin:1rem 1.125rem;font:1rem/1.6 ${font.replaceAll('"', "'")};color:${color};background:${background}}:is(button,input,select,textarea){font:inherit}`;
	const script = js.trim() && `<script${isModule(js) ? ' type="module"' : ""}>${inside(js, "script")}\n</script>`;
	return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${base}</style><style>${inside(css, "style")}</style><script>${REPORT}</script></head><body>${html}${script}</body></html>`;
}

/** The first that fits wins. Enough colours to read by while somebody types. */
const TOKENS: Record<string, [kind: string, pattern: string][]> = {
	html: [
		["c", "<!--[\\s\\S]*?(?:-->|$)"],
		["k", "</?[a-zA-Z][\\w-]*|/?>"],
		["a", "[\\w:@-]+(?==)"],
		["s", "\"[^\"]*\"|'[^']*'"],
	],
	css: [
		["c", "/\\*[\\s\\S]*?(?:\\*/|$)"],
		["s", "\"[^\"]*\"|'[^']*'"],
		["k", "@[\\w-]+|!important"],
		["y", "--[\\w-]+|[\\w-]+(?=\\s*:[^{}]*[;}])"],
		["n", "#[0-9a-fA-F]{3,8}\\b|-?\\b\\d[\\d.]*(?:[a-z]+|%)?"],
	],
	js: [
		["c", "//.*|/\\*[\\s\\S]*?(?:\\*/|$)"],
		["s", "\"(?:[^\"\\\\\\n]|\\\\.)*\"|'(?:[^'\\\\\\n]|\\\\.)*'|`(?:[^`\\\\]|\\\\.)*(?:`|$)"],
		["k", "\\b(?:import|export|default|from|function|return|const|let|var|if|else|for|while|do|of|in|new|throw|try|catch|finally|async|await|class|extends|typeof|instanceof|switch|case|break|continue|delete|void|this)\\b"],
		["n", "\\b(?:true|false|null|undefined|\\d[\\d._]*)\\b"],
		["f", "[\\w$]+(?=\\()"],
	],
};
const patterns = new Map<string, RegExp>();

const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

/** Code as the lines of a code block. */
export function colouredLines(code: string, language: "html" | "css" | "js"): string {
	const kinds = TOKENS[language] ?? [];
	const pattern = patterns.get(language) ?? new RegExp(kinds.map(([, source]) => `(${source})`).join("|"), "g");
	patterns.set(language, pattern);
	const lines = [""];
	const add = (text: string, kind?: string) => {
		for (const [i, part] of text.split("\n").entries()) {
			if (i > 0) {
				lines.push("");
			}
			lines[lines.length - 1] += kind && part ? `<span class="pc-${kind}">${escape(part)}</span>` : escape(part);
		}
	};
	let end = 0;
	for (const match of code.matchAll(pattern)) {
		add(code.slice(end, match.index));
		add(match[0], kinds[match.slice(1).findIndex((group) => group !== undefined)]?.[0]);
		end = match.index + match[0].length;
	}
	add(code.slice(end));
	return lines.map((line) => `<span class="pc-line">${line}\n</span>`).join("");
}
