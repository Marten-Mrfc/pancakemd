import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { LAYOUT_PARTS } from "./components";
import type { ResolvedConfig } from "./config";

export const LAYERS = ["reset", "tokens", "base", "layout", "components", "utilities"] as const;

export type Layer = (typeof LAYERS)[number];

export interface ThemeStyle {
	layer: Layer;
	file: string;
}

export interface SourceFiles {
	/** Component name to file: the user's, otherwise that of the last package that has it, otherwise the default. */
	components: Map<string, string>;
	/** Client script name to file, in the same order. */
	clients: Map<string, string>;
	/** What goes before or after a layout part, such as "Footer.before", to file. */
	slots: Map<string, string>;
	/** Default styles, each in its cascade layer. */
	themeStyles: ThemeStyle[];
	/** The styles of each package in `extends`, which win over the defaults and those of the packages before it. */
	packageStyles: string[][];
	/** The user's styles, which stay outside the layers so they win over everything. */
	userStyles: string[];
}

const COMPONENT = /^([A-Z][\w-]*)\.(tsx|ts|jsx|js)$/;
const CLIENT = /^([\w-]+(?:\.(?:before|after))?)\.client\.(ts|js)$/;
const SLOT = /^([A-Z]\w*\.(?:before|after))\.(tsx|jsx)$/;
const STARTS_UPPER = /^[A-Z]/;

export function sourceFiles(config: Pick<ResolvedConfig, "theme" | "components" | "packages" | "look" | "styles">): SourceFiles {
	const theme = list(config.theme);
	const packages = config.packages.map(({ components }) => files(components));
	const user = files(config.components);
	const css = (names: string[]) => names.filter((file) => file.endsWith(".css"));
	const layered = LAYERS.flatMap((layer): ThemeStyle[] => {
		if (layer === "layout" || layer === "components") {
			return css(theme)
				.filter((file) => LAYOUT_PARTS.has(file.replace(/\.css$/, "")) === (layer === "layout"))
				.map((file) => ({ layer, file: join(config.theme, file) }));
		}
		const names = layer === "tokens" && config.look ? [layer, `looks/${config.look}`] : [layer];
		return names.map((name) => ({ layer, file: join(config.theme, "styles", `${name}.css`) })).filter(({ file }) => existsSync(file));
	});
	const all = [{ dir: config.theme, names: theme }, ...packages, user];
	const byName = (pattern: RegExp) => new Map(all.flatMap(({ dir, names }) => named(dir, names, pattern)));
	return {
		components: byName(COMPONENT),
		clients: byName(CLIENT),
		slots: byName(SLOT),
		themeStyles: layered,
		packageStyles: packages.map(styles),
		userStyles: [...styles(user), ...config.styles],
	};
}

interface Files {
	dir: string;
	names: string[];
}

function files(dir: string): Files {
	return { dir, names: list(dir) };
}

/** Styles for the whole site come before those of single components. */
function styles({ dir, names }: Files): string[] {
	const css = names.filter((file) => file.endsWith(".css"));
	const shared = css.filter((file) => !STARTS_UPPER.test(file));
	return [...shared, ...css.filter((file) => STARTS_UPPER.test(file))].map((file) => join(dir, file));
}

function list(dir: string): string[] {
	return existsSync(dir) ? readdirSync(dir).sort() : [];
}

function named(dir: string, files: string[], pattern: RegExp): [string, string][] {
	return files.flatMap((file): [string, string][] => {
		const name = pattern.exec(file)?.[1];
		return name ? [[name, join(dir, file)]] : [];
	});
}
