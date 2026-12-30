import { existsSync, readFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { checkConfig } from "./config-options";
import type { Diagnostic } from "./diagnostics";
import type { ExtendedPackage } from "./packages";
import { hashedName } from "./publish/names";
import type { UserConfig } from "./types";

/** The only config file a package can have. It is data, so installing a theme does not run anything to read its options. */
export const PACKAGE_CONFIG = "pancakemd.config.json";

/** Options about how a site looks. The others say something about one site: its name, address, pages or folders. */
const SHARED = ["logo", "look", "links", "footer", "announcement", "head", "assistants", "code"] as const;
const ELSEWHERE = /^(?:https?:)?\//;

export interface PackageOptions {
	options: Pick<UserConfig, (typeof SHARED)[number]>;
	/** Files of the package that the options name, by path in the published site. */
	files: [string, string][];
	problems: Diagnostic[];
}

/** `config` is what the file holds. Paths in it start from the package, unless they start with a slash. */
export function packageOptions({ name, folder }: ExtendedPackage, config: UserConfig): PackageOptions {
	const file = join(folder, PACKAGE_CONFIG);
	const known = Object.fromEntries(SHARED.flatMap((option) => (config[option] === undefined ? [] : [[option, config[option]]])));
	const found: PackageOptions = { options: known, files: [], problems: checkConfig(config, file) };
	const refused = new Set(found.problems.filter(({ level }) => level === "error").map(({ near }) => near));
	const reported = new Set(found.problems.map(({ near }) => near));
	for (const option of Object.keys(config)) {
		if (option !== "$schema" && !(option in known) && !reported.has(option)) {
			const hint = `Sites that use ${name} can set it in their own config. A package can set ${SHARED.join(", ")}`;
			found.problems.push({ level: "warning", code: "config/package-option", message: `a package cannot set ${option}`, file, near: option, hint });
		}
	}
	const existing = (path: string, option: string): string => {
		const source = resolve(folder, path);
		if (!existsSync(source)) {
			const message = `${option} names ${path}, which is not in the package`;
			const hint = 'If it is there on your computer, add it to "files" in the package.json of the package';
			found.problems.push({ level: "error", code: "config/missing-path", message, file, near: option, hint });
		}
		return source;
	};
	const { logo, code } = found.options;
	if (logo && !refused.has("logo")) {
		const publish = (path: string): string => {
			if (ELSEWHERE.test(path)) {
				return path;
			}
			const source = existing(path, "logo");
			if (!existsSync(source)) {
				return path;
			}
			const extension = extname(source);
			const address = hashedName(basename(source, extension).replace(/[^\w-]+/g, "-"), extension, readFileSync(source));
			found.files.push([address, source]);
			return address;
		};
		found.options.logo = typeof logo === "string" ? publish(logo) : { ...logo, light: publish(logo.light), dark: publish(logo.dark) };
	}
	if (code && !refused.has("code")) {
		const theme = (value: string | undefined) => (value?.endsWith(".json") ? existing(value, "code") : value);
		found.options.code = { ...code, light: theme(code.light), dark: theme(code.dark) };
	}
	return found;
}
