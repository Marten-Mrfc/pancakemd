import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join, sep } from "node:path";
import { LAYOUT_PARTS, hasSlots } from "./components";
import type { WorkerConfig } from "./config";
import { loadData } from "./data";
import { type Diagnostic, errorDiagnostic } from "./diagnostics";
import { sourceFiles } from "./files";
import { type IconFiles, useIcons } from "./icons";
import type { Around } from "./jsx-runtime";
import { ownImport } from "./own-modules";
import { CODE } from "./package-dir";
import { displayPath } from "./paths";
import { nearest } from "./suggest";
import type { Component } from "./types";

const require = createRequire(join(CODE, "index.ts"));

interface Directives {
	default: Record<string, string>;
}

export interface Registry {
	components: Map<string, Component>;
	/** What goes before and after a layout part. */
	slots: Map<string, Around>;
	/** Names of the components that are the user's or from a package, or that have something of them around them. */
	own: Set<string>;
	directives: Record<string, string>;
	/** Contents of the files in `content/data`. */
	data: Record<string, unknown>;
	/** Files that could not be loaded; the default component of that name is used instead, if there is one. */
	problems: Diagnostic[];
}

/** Default components that this worker has shown, in the order in which it needed them. */
export const usedDefaults = new Set<string>();

export async function loadRegistry(config: WorkerConfig): Promise<Registry> {
	useIcons(iconFiles(config));
	const { data, problems } = loadData(config);
	const { default: defaults } = ownImport(join(config.theme, "directives.ts")) as Directives;
	const components = new Map<string, Component>();
	const own = new Set<string>();
	const loading: Promise<void>[] = [];
	const files = sourceFiles(config);
	const isFromPackage = (file: string) => config.packages.some((item) => file.startsWith(item.components + sep));
	for (const [name, file] of files.components) {
		const original = join(config.theme, `${name}.tsx`);
		if (existsSync(original)) {
			components.set(name, whenUsed(original));
		}
		if (isFromPackage(file) && /x$/.test(file)) {
			components.set(name, fromPackage(name, file));
			own.add(name);
			continue;
		}
		if (file !== original) {
			loading.push(
				importComponent(name, file, problems).then((component) => {
					if (component) {
						components.set(name, component);
						own.add(name);
					}
				}),
			);
		}
	}
	const slots = new Map<string, Around>();
	for (const [slot, file] of files.slots) {
		const [name = "", side = ""] = slot.split(".");
		if (!hasSlots(name)) {
			problems.push(slotProblem(name, slot, file));
			continue;
		}
		loading.push(
			importComponent(slot.replace(".", "_"), file, problems).then((component) => {
				if (component) {
					slots.set(name, { ...slots.get(name), [side]: component });
					own.add(name);
				}
			}),
		);
	}
	await Promise.all(loading);
	return { components, slots, own, directives: { ...defaults, ...config.directives }, data, problems };
}

function slotProblem(name: string, slot: string, file: string): Diagnostic {
	const known = nearest(name, [...LAYOUT_PARTS].filter(hasSlots));
	const hints: Record<string, string> = {
		Head: `For tags in the head, use ${slot.replace("Head", "Meta")}.tsx`,
		Layout: "Use a part of the layout, such as Header or Footer",
	};
	const hint = hints[name] ?? (known ? `Did you mean ${slot.replace(name, known)}.tsx?` : `To add to a component, wrap it in ${name}.tsx`);
	return { level: "error", code: "component/no-slot", message: `${displayPath(file)}: ${name} has no place before or after it`, file, hint };
}

/** Read on first use, like the defaults, because a site may use a few components of a large package. */
function fromPackage(name: string, file: string): Component {
	let component: Component | undefined;
	return (props, context) => {
		component ??= require(file).default as Component | undefined;
		if (typeof component !== "function") {
			throw new Error(`${displayPath(file)} has no "export default function ${name}"`);
		}
		return component(props, context);
	};
}

/** The user's icons come first, then those of the last package. */
function iconFiles({ theme, components, packages }: WorkerConfig): IconFiles {
	const dirs = [components, ...packages.map((item) => item.components).reverse()].map((dir) => join(dir, "icons"));
	return {
		set: () => readFileSync(join(theme, "icons.txt"), "utf8"),
		ownNames: () => dirs.filter(existsSync).flatMap((dir) => readdirSync(dir).flatMap((file) => /^(.+)\.svg$/.exec(file)?.[1] ?? [])),
		own: (name) => {
			const file = dirs.map((dir) => join(dir, `${name}.svg`)).find(existsSync);
			return file && readFileSync(file, "utf8");
		},
	};
}

/**
 * Every default component, loaded ahead of time, for a worker that waits for its work. In dev it has to start over when
 * one of them changes. It asks before each file whether to go on, because a component that is not loaded yet also loads
 * on its first use. The files in `first` go before the others.
 */
export async function defaultRegistry(config: WorkerConfig, first: string[], goOn: () => Promise<boolean>): Promise<Registry> {
	useIcons(iconFiles(config));
	const { default: directives } = ownImport(join(config.theme, "directives.ts")) as Directives;
	const components = new Map<string, Component>();
	const all = readdirSync(config.theme).filter((name) => /^[A-Z][\w-]*\.tsx$/.test(name)).map((name) => join(config.theme, name));
	for (const path of all) {
		components.set(basename(path, ".tsx"), whenUsed(path));
	}
	for (const path of new Set([...first, ...all])) {
		if (!(await goOn())) {
			break;
		}
		try {
			ownImport(path);
		} catch {
			// The page that uses the component shows what is wrong.
		}
	}
	return { components, slots: new Map(), own: new Set(), directives: { ...directives, ...config.directives }, data: {}, problems: [] };
}

/** Most pages use a few of the default components, and loading all of them takes most of the time of a component edit. */
function whenUsed(file: string): Component {
	let component: Component | undefined;
	return (props, context) => {
		if (!component) {
			component = (ownImport(file) as { default: Component }).default;
			usedDefaults.add(file);
		}
		return component(props, context);
	};
}

async function importComponent(name: string, file: string, problems: Diagnostic[]): Promise<Component | undefined> {
	let component: unknown;
	try {
		component = (await import(file)).default;
	} catch (error) {
		const problem = errorDiagnostic(error, "component/broken", `${displayPath(file)} could not be loaded: `);
		problems.push({ ...problem, file: problem.file ?? file });
		return undefined;
	}
	if (typeof component === "function") {
		return component as Component;
	}
	if (/\.[jt]s$/.test(file)) {
		return undefined;
	}
	problems.push({
		level: "error",
		code: "component/no-export",
		message: `${displayPath(file)} has no component`,
		file,
		hint: `Add "export default function ${name}(props) { … }" to ${basename(file)}`,
	});
	return undefined;
}
