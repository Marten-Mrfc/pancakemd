import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { LAYOUT_PARTS, hasSlots } from "../components";
import type { ResolvedConfig } from "../config";
import { linkedPath } from "../file-link";
import { VERSION, banner, color, heading, info, rows, success, terminalWidth } from "../log";
import { importPath } from "../packages";
import { privateHelpers } from "../public-helpers";
import { nearest } from "../suggest";

export interface EjectOptions {
	full?: boolean;
	css?: boolean;
	script?: boolean;
	diff?: boolean;
}

type Kind = "tsx" | "css" | "client.ts";

/** Where the version comes from that a new file adds to or copies. */
export interface Origin {
	dir: string;
	/** The same folder, as an import in the components of the project. */
	path: string;
}

const SLOT = /^(\w+)\.(before|after)$/i;
/** Parts whose props are likely to change between versions; wrapping them is safer than copying. */
const CHANGES_OFTEN = new Set(["Layout", "Head", "Search", "Sidebar"]);
const NOUNS: Record<Kind, string> = { tsx: "component file", css: "styles", "client.ts": "browser script" };
/** The first line of a full copy: the version it came from, and a mark of how the original was. */
export const COPIED = /^\/\/ Copied from pancakemd (\S+) \((\w+)\)/;

export function eject(config: ResolvedConfig, names: string[], options: EjectOptions): void {
	const origins = originsOf(config);
	const known = listComponents(origins);
	if (options.diff) {
		compare(config, names.length > 0 ? names.map((name) => existing(name, known)) : known);
		return;
	}
	banner("eject");
	const kinds: Kind[] = [options.css && "css", options.script && "client.ts"].filter((kind) => kind) as Kind[];
	if (names.length === 0) {
		list(config, known, kinds);
		return;
	}
	for (const given of names) {
		const slot = SLOT.exec(given);
		if (slot) {
			writeSlot(config, existing(slot[1] as string, known), (slot[2] as string).toLowerCase());
			continue;
		}
		const name = existing(given, known);
		for (const kind of kinds.length > 0 ? kinds : (["tsx"] as const)) {
			write(config, origins, name, kind, options.full === true);
		}
	}
	console.log("");
}

/** The theme and the packages of the site, the one that wins first. */
export function originsOf(config: ResolvedConfig): Origin[] {
	const packages = config.packages.filter((item) => existsSync(item.components)).map((item) => ({ dir: item.components, path: importPath(item, config.components) }));
	return [{ dir: config.theme, path: "pancakemd/theme" }, ...packages].reverse();
}

function listComponents(origins: Origin[]): string[] {
	const files = origins.flatMap(({ dir }) => readdirSync(dir));
	const names = files.flatMap((file) => /^([A-Z]\w*)\.(tsx|css|client\.ts)$/.exec(file)?.[1] ?? []);
	return [...new Set(names)].sort();
}

function existing(name: string, known: string[]): string {
	const exact = known.find((other) => other.toLowerCase() === name.toLowerCase());
	if (exact) {
		return exact;
	}
	const close = nearest(name, known);
	throw new Error(`There is no default component ${name}.${close ? ` Did you mean ${close}?` : " Run pancakemd eject for the list."}`);
}

const ALL_KINDS: Kind[] = ["tsx", "css", "client.ts"];

/** The components that have all of `kinds`. */
function list(config: ResolvedConfig, known: string[], kinds: Kind[]): void {
	const origins = originsOf(config);
	const all = known.map((name) => ({
		name,
		files: ALL_KINDS.filter((kind) => origins.some(({ dir }) => existsSync(join(dir, `${name}.${kind}`)))),
		isOwn: ALL_KINDS.some((kind) => existsSync(join(config.components, `${name}.${kind}`))),
	}));
	const shown = all.filter(({ files }) => kinds.every((kind) => files.includes(kind)));
	const what = kinds.length > 0 ? `with ${kinds.map((kind) => (kind === "css" ? "styles" : `a ${NOUNS[kind]}`)).join(" and ")}` : undefined;
	for (const [title, isPart] of [["Page layout", true], ["In content", false]] as const) {
		const group = shown.filter(({ name }) => LAYOUT_PARTS.has(name) === isPart);
		if (group.length === 0) {
			continue;
		}
		heading(title, what);
		columns(group.map(({ name, isOwn }) => ({ text: name, mark: isOwn ? color.green("✓") : CHANGES_OFTEN.has(name) ? color.yellow("~") : " " })));
		console.log("");
	}
	if (shown.some(({ isOwn }) => isOwn)) {
		console.log(`  ${color.green("✓")} ${color.dim("changed by you")}`);
	}
	console.log(`  ${color.yellow("~")} ${color.dim("changes often, so add to it instead of copying it")}\n`);
	rows([
		{ name: "pancakemd eject Footer", text: "Add to the default footer" },
		{ name: "pancakemd eject --css", text: "List those with styles" },
		{ name: "pancakemd eject --script", text: "List those with a browser script" },
	]);
	console.log("");
}

/** Names from top to bottom, in as many columns as fit. A pipe gets one name on each line. */
function columns(items: { text: string; mark: string }[]): void {
	const width = Math.max(...items.map(({ text }) => text.length)) + 4;
	const room = terminalWidth();
	const count = Number.isFinite(room) ? Math.max(1, Math.min(6, Math.floor((room - 2) / width))) : 1;
	const height = Math.ceil(items.length / count);
	for (let row = 0; row < height; row++) {
		const line = items.filter((_, i) => i % height === row).map(({ text, mark }) => `${mark} ${text.padEnd(width - 2)}`);
		console.log(`  ${line.join("").trimEnd()}`);
	}
}

function writeSlot(config: ResolvedConfig, part: string, side: string): void {
	if (!hasSlots(part)) {
		throw new Error(`${part} has no place before or after it. Run pancakemd eject ${part} to wrap it instead.`);
	}
	const target = join(config.components, `${part}.${side}.tsx`);
	create(target, `import type { LayoutProps } from "pancakemd";

export default function ${side === "before" ? "Before" : "After"}${part}({ page }: LayoutProps) {
	return <p>{page.title}</p>;
}
`);
	success(`${linkedPath(target)} ${color.dim(`is shown ${side} the ${part} on every page that has one`)}`);
}

function write(config: ResolvedConfig, origins: Origin[], name: string, kind: Kind, full: boolean): void {
	const origin = origins.find(({ dir }) => existsSync(join(dir, `${name}.${kind}`))) ?? (origins.at(-1) as Origin);
	const original = join(origin.dir, `${name}.${kind}`);
	const target = join(config.components, `${name}.${kind}`);
	if (!existsSync(original) && !(kind === "css" && !full)) {
		throw new Error(`${name} has no ${NOUNS[kind]} of its own`);
	}
	const text = full && kind !== "css" ? copy(original, origin) : STARTS[kind](name, original, origin.path);
	create(target, text);
	const what = { tsx: "adds to the default", css: "is added after the default styles", "client.ts": "runs around the default script" }[kind];
	success(`${linkedPath(target)} ${color.dim(full && kind !== "css" ? "is a full copy and no longer follows updates" : what)}`);
	const helpers = full ? privateHelpers(text) : [];
	if (helpers.length > 0) {
		info(`It uses parts of the default theme that any update can change: ${helpers.join(", ")}`);
	}
}

function create(target: string, text: string): void {
	if (existsSync(target)) {
		throw new Error(`${linkedPath(target)} already exists. Remove it first to start again.`);
	}
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, text);
}

const STARTS: Record<Kind, (name: string, original: string, path: string) => string> = {
	tsx: (name, _original, path) => `import Default from "${path}/${name}";

type Props = Parameters<typeof Default>[0];

export default function ${name}(props: Props) {
	return (
		<>
			<Default {...props} />
		</>
	);
}
`,
	css: (name, original) => {
		const css = existsSync(original) ? readFileSync(original, "utf8") : "";
		const classes = [...new Set(css.match(/\.pc-[\w-]+/g) ?? [])];
		const [first = `.pc-${name.toLowerCase()}`] = classes;
		return `/* These rules win over the default ones.${classes.length > 1 ? `\n   Classes: ${classes.join(" ")}` : ""} */\n\n${first} {\n}\n`;
	},
	"client.ts": (name, _original, path) => `import base from "${path}/${name}.client";

export default {
	...base,
	setup(element, context) {
		const stop = base.setup(element, context);
		return stop;
	},
} satisfies typeof base;
`,
};

/** The file itself, with imports that work from the project and a mark to tell later whether the original changed. */
export function copy(original: string, { dir, path }: Origin): string {
	const source = readFileSync(original, "utf8");
	const body = source.replace(/(from\s+|import\s+|import\()"\.\/([\w./-]+)"/g, (_match, start: string, file: string) => {
		const isShared = path === "pancakemd/theme" && existsSync(join(dir, `${file}.ts`)) && !file.endsWith(".client");
		return `${start}"${path}/${isShared ? "lib/" : ""}${file}"`;
	});
	return `// Copied from pancakemd ${VERSION} (${fingerprint(source)}). Take in later changes: pancakemd eject --update\n${body}`;
}

export function fingerprint(source: string): string {
	return Bun.hash(source).toString(36);
}

function compare(config: ResolvedConfig, names: string[]): void {
	banner("eject --diff");
	const files = names.flatMap((name) => [`${name}.tsx`, `${name}.client.ts`]);
	const copies = files.filter((file) => COPIED.test(readIfExists(join(config.components, file))));
	if (copies.length === 0) {
		info("There are no full copies of default components in this project. Files that wrap a default follow it by themselves.\n");
		return;
	}
	for (const file of copies) {
		const own = join(config.components, file);
		const origin = originsOf(config).find(({ dir }) => existsSync(join(dir, file)));
		const before = COPIED.exec(readFileSync(own, "utf8"))?.[2];
		if (!origin) {
			info(`${linkedPath(own)}: this default component no longer exists\n`);
			continue;
		}
		const original = join(origin.dir, file);
		if (before === fingerprint(readFileSync(original, "utf8"))) {
			success(`${linkedPath(own)}: the default has not changed since you copied it\n`);
			continue;
		}
		info(`${linkedPath(own)}: the default has changed. From your file to a fresh copy of pancakemd ${VERSION}:\n`);
		console.log(difference(own, copy(original, origin)));
	}
}

function readIfExists(file: string): string {
	return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function difference(own: string, fresh: string): string {
	const body = (text: string) => text.slice(text.indexOf("\n") + 1);
	const dir = mkdtempSync(join(tmpdir(), "pancakemd-diff-"));
	try {
		writeFileSync(join(dir, "yours"), body(readFileSync(own, "utf8")));
		writeFileSync(join(dir, "default"), body(fresh));
		const command = ["git", "diff", "--no-index", color.red("") ? "--color=always" : "--color=never", "yours", "default"];
		const result = Bun.spawnSync(command, { cwd: dir, stderr: "ignore" });
		return result.stdout.toString().split("\n").slice(4).join("\n");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
