import type { Diagnostic } from "./types";

/**
 * What got another name or went away between two versions of PancakeMD. A site that still uses the old name hears what
 * to write instead, and `check --fix` and `upgrade` change it. Keep an entry for good: people skip versions.
 */
export interface Rename {
	/** The version that has the new name. */
	since: string;
	/** A component is written as in a tag, `Aside`; its directive comes along. Names in CSS as in `--pc-accent`, `.pc-tab` and `data-pc-tabs`. */
	kind: "option" | "field" | "component" | "style";
	from: string;
	/** Without this, it went away. */
	to?: string;
	/** What to do when a new name is not enough. */
	advice?: string;
}

export const RENAMES: Rename[] = [];

const KINDS: Record<string, Rename["kind"]> = {
	"config/unknown-option": "option",
	"frontmatter/unknown": "field",
	"component/unknown": "component",
	"directive/unknown": "component",
	"styles/unknown-name": "style",
};

const NAME = /\bunknown (?:\w+ )?["`]?([\w.:-]+)/;

const kebab = (name: string) => name.replace(/(?<=[a-z\d])[A-Z]/g, "-$&").toLowerCase();

/** The same problem with what the name is now, when it was good in an older version. */
export function withRename(problem: Diagnostic): Diagnostic {
	const kind = KINDS[problem.code];
	if (!kind || RENAMES.length === 0) {
		return problem;
	}
	const isDirective = problem.code === "directive/unknown";
	const written = (name: string) => (isDirective ? kebab(name) : name);
	const name = NAME.exec(problem.message)?.[1];
	const found = RENAMES.find((rename) => rename.kind === kind && written(rename.from) === name);
	if (!found || name === undefined) {
		return problem;
	}
	const { since, to, advice } = found;
	const mark = isDirective ? ":" : kind === "component" ? "<" : "";
	const news = to ? `It is ${mark}${written(to)}${mark === "<" ? ">" : ""} since PancakeMD ${since}` : `PancakeMD ${since} no longer has it`;
	return {
		...problem,
		hint: advice ? `${news}. ${advice}` : news,
		fix: to ? [{ find: mark + name, replace: mark + written(to) }] : undefined,
		since,
	};
}
