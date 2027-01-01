import { type Dirent, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { type ResolvedConfig, loadConfig } from "../config";
import { PAGE } from "../content";
import { fileLink } from "../file-link";
import { banner, color, heading, info, pathText, rows, success } from "../log";
import { PACKAGE } from "../package-dir";
import { displayPath, slashes } from "../paths";
import { pageRoute } from "../routes";
import { nearest } from "../suggest";
import { askChoice } from "./ask";
import { ABOUT } from "./sections";

const SECTIONS = join(PACKAGE, "section-files");
const TODAY = "{{today}}";
const CHANGELOG = "CHANGELOG.md";
/** Files whose text can name the day. Others are copied as they are. */
const TEXT = /\.(?:mdx?|ya?ml|json|csv|txt)$/i;

interface Section {
	name: string;
	/** What it is, for the list to choose from. */
	about: string;
	/** A page, or a folder with pages. */
	source: string;
}

export interface Added {
	name: string;
	/** New files, as paths from the content folder. */
	files: string[];
	address: string;
	/** The project's own list of changes, when the page shows that. */
	changelog?: string;
}

/** Ours, and those of the packages that the site extends. When two have the same name, the last one wins. */
function findSections({ packages }: Pick<ResolvedConfig, "packages">): Map<string, Section> {
	const own = Object.entries(ABOUT).map(([name, about]): Section => ({ name, about, source: existsSync(join(SECTIONS, name)) ? join(SECTIONS, name) : join(SECTIONS, `${name}.md`) }));
	const shared = packages.flatMap((item) => entries(item.sections).map((entry): Section => ({ name: nameOf(entry), about: `From ${item.name}`, source: join(item.sections, entry.name) })));
	return new Map([...own, ...shared].map((section) => [section.name, section]));
}

function entries(folder: string): Dirent[] {
	const found = existsSync(folder) ? readdirSync(folder, { withFileTypes: true }) : [];
	return found.filter((entry) => !entry.name.startsWith(".") && (entry.isDirectory() || PAGE.test(entry.name)));
}

/** What a page or folder is called in an address, without the number that gives it a place. */
function nameOf(entry: Dirent): string {
	return pageRoute(entry.name).replaceAll("/", "").toLowerCase();
}

/** Names that an OpenAPI file of the section `api` has when it is not in a folder. */
const API_FILE = /^(?:api|openapi|swagger)\.(?:ya?ml|json)$/i;

/** What in the content folder has the address of a section already. */
function takenBy(name: string, content: string): string | undefined {
	const page = entries(content).find((entry) => nameOf(entry) === name)?.name;
	return page ?? (name === "api" ? readdirSync(content).find((file) => API_FILE.test(file)) : undefined);
}

/** Without a name: a list to choose from in a terminal, and only the list elsewhere. */
export async function askSection(root: string, canAsk: boolean): Promise<void> {
	const config = await loadConfig(root);
	banner("add", root);
	const free = [...findSections(config).values()].filter(({ name }) => !takenBy(name, config.content));
	if (free.length === 0) {
		info("This site has every section already\n");
		return;
	}
	if (!canAsk) {
		heading("Sections", "pancakemd add <name>");
		rows(free.map(({ name, about }) => ({ name, text: about })));
		console.log("");
		return;
	}
	const section = await askChoice("What do you want to add?", free.map((item) => ({ name: item.name, note: item.about, value: item })));
	console.log("");
	print(config, write(config, [section]));
}

/** Copies sections into the content folder. Writes nothing when one of them is not known or already there. */
export async function add(root: string, names: string[], options: { quiet?: boolean } = {}): Promise<Added[]> {
	const config = await loadConfig(root);
	const sections = findSections(config);
	const chosen = [...new Set(names.map((name) => name.toLowerCase()))].map((name) => {
		const section = sections.get(name);
		if (!section) {
			const known = nearest(name, sections.keys());
			throw new Error(`There is no section ${name}. ${known ? `Did you mean ${color.bold(known)}?` : `Choose ${[...sections.keys()].join(", ")}`}`);
		}
		return section;
	});
	const added = write(config, chosen);
	if (!options.quiet) {
		banner("add", root);
		print(config, added);
	}
	return added;
}

function write(config: ResolvedConfig, sections: Section[]): Added[] {
	const { content, root } = config;
	for (const { name } of sections) {
		const taken = takenBy(name, content);
		if (taken) {
			throw new Error(`/${name}/ is on your site already: ${displayPath(join(content, taken))}`);
		}
	}
	return sections.map(({ name, source }) => {
		const changelog = source === join(SECTIONS, "changelog.md") ? findChangelog(root) : undefined;
		const files = statSync(source).isDirectory() ? readdirSync(source, { recursive: true, encoding: "utf8" }).filter((file) => statSync(join(source, file)).isFile()).sort() : [""];
		const places = files.map((file) => slashes(join(name, file)) + (file ? "" : source.slice(source.lastIndexOf("."))));
		for (const [index, file] of files.entries()) {
			const target = join(content, places[index] as string);
			const text = changelog ? includePage(source, slashes(relative(content, changelog))) : filled(join(source, file));
			mkdirSync(dirname(target), { recursive: true });
			writeFileSync(target, text);
		}
		return { name, files: places, address: `${config.base}${name}/`, changelog };
	});
}

function filled(file: string): string | Buffer {
	return TEXT.test(file) ? readFileSync(file, "utf8").replaceAll(TODAY, today()) : readFileSync(file);
}

/** The day where the writer is, which is not always the day in UTC. */
function today(): string {
	const now = new Date();
	return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}

/** The frontmatter of our page, with the file of the project below it. */
function includePage(source: string, file: string): string {
	const front = /^---\n[\s\S]*?\n---\n/.exec(readFileSync(source, "utf8"))?.[0] ?? "";
	return `${front}\n::include{file="${file}"}\n`;
}

/** In the site or a folder above it, no further than the repository. */
function findChangelog(root: string): string | undefined {
	for (let dir = root; ; dir = dirname(dir)) {
		const name = readdirSync(dir).find((file) => file.toLowerCase() === CHANGELOG.toLowerCase());
		if (name) {
			return join(dir, name);
		}
		if (dir === dirname(dir) || existsSync(join(dir, ".git"))) {
			return undefined;
		}
	}
}

function print({ content, nav, outline }: ResolvedConfig, added: Added[]): void {
	for (const { name, files, address, changelog } of added) {
		success(`Added ${color.bold(name)} at ${color.accent(address)}\n`);
		for (const file of files) {
			console.log(`    ${fileLink(pathText(displayPath(join(content, file))), join(content, file))}`);
		}
		console.log("");
		if (changelog) {
			info(`The page shows ${displayPath(changelog)}, so you write a change only once\n`);
		}
	}
	if (outline && !nav) {
		info(`${displayPath(join(content, outline))} has the order of your pages. Add ${added.length === 1 ? "the new one" : "the new ones"} there to show ${added.length === 1 ? "it" : "them"} in the sidebar\n`);
	}
	const own = added.filter(({ changelog }) => !changelog).flatMap(({ files }) => files);
	if (own.length > 0) {
		info(`Open ${own.length === 1 ? "the file" : "the files"} and put your own text in\n`);
	}
}
