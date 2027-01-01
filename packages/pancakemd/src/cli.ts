#!/usr/bin/env bun
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { PortInUseError } from "./listen";
import { NoContentError } from "./content";
import { ProblemError } from "./diagnostics";
import { DOCS, docsLink } from "./docs-links";
import { VERSION, banner, color, fail, masthead, plural, report, space, success, tally, wrap } from "./log";
import { needsBun, startAgain } from "./machine-code";
import { warmUp } from "./native";
import { MissingBuildError, displayPath } from "./paths";
import { nearest } from "./suggest";

interface Option {
	type: "string" | "boolean";
	short?: string;
	value?: string;
	description: string;
}

interface Command {
	summary: string;
	examples: [command: string, what: string][];
	/** What comes after the command. Without this it is the site folder. */
	names?: string;
	options: Record<string, Option>;
	run: (root: string, values: Values, names: string[]) => Promise<number | undefined>;
}

type Values = Record<string, string | boolean | undefined>;

const SERVER_OPTIONS: Record<string, Option> = {
	port: { type: "string", short: "p", value: "<n>", description: "Port to listen on (default: config port, 4321)" },
	host: { type: "string", value: "[addr]", description: "Listen on an address other than localhost; alone, on all" },
	open: { type: "boolean", short: "o", description: "Open the site in your browser" },
};

const GLOBAL_OPTIONS: Record<string, Option> = {
	help: { type: "boolean", short: "h", description: "Show help" },
	version: { type: "boolean", short: "v", description: "Show the version" },
	debug: { type: "boolean", description: "Print stack traces on errors" },
};

const COMMANDS: Record<string, Command> = {
	dev: {
		summary: "Start the dev server with live updates",
		examples: [
			["pancakemd dev", "Serve this folder"],
			["pancakemd dev docs --open", "Serve docs, and open it in the browser"],
			["pancakemd dev --host", "Let your phone connect too"],
		],
		options: { ...SERVER_OPTIONS, poll: { type: "boolean", description: "Look for changes every moment, for drives that do not report them" } },
		run: async (root, values) => {
			warmUp();
			const { dev } = await import("./dev");
			const keys = isInteractive();
			try {
				await dev(root, { port: port(values.port), host: host(values.host), open: values.open === true, poll: values.poll === true, keys });
			} catch (error) {
				if (!(error instanceof NoContentError) || !keys) {
					throw error;
				}
				const { offerSite } = await import("./commands/new");
				if (!(await offerSite(root))) {
					throw error;
				}
				return 0;
			}
			return undefined;
		},
	},
	build: {
		summary: "Build the static site",
		examples: [
			["pancakemd build", "Write the site to dist"],
			["pancakemd build --strict", "Fail on warnings, for a build service"],
			["pancakemd build --compare main", "Mark what changed since that branch, for a reviewer"],
			["pancakemd build --sizes", "See which pages are heavy"],
		],
		options: {
			out: { type: "string", value: "<dir>", description: "Output folder (default: config out, dist)" },
			site: { type: "string", value: "<url>", description: "Public address, such as https://docs.example.com" },
			base: { type: "string", value: "<path>", description: "Folder the site is served from, such as /docs/" },
			workers: { type: "string", short: "w", value: "<n>", description: "Render workers (default: by page count)" },
			timings: { type: "boolean", description: "Show how long each build phase took" },
			clean: { type: "boolean", description: "Make every page again, also the ones that did not change" },
			profile: { type: "boolean", description: "Show the slowest components and pages" },
			sizes: { type: "boolean", description: "Show how much readers download for the heaviest pages" },
			"max-size": { type: "string", value: "<kB>", description: "Exit with an error if a page is heavier than this" },
			strict: { type: "boolean", description: "Exit with an error if there are warnings" },
			compare: { type: "string", value: "<ref>", description: "Mark on the pages what changed since this branch, tag or commit" },
		},
		run: async (root, values) => {
			warmUp();
			const { build } = await import("./build");
			const options = { out: string(values.out), site: string(values.site), base: string(values.base), workers: count("--workers", values.workers) };
			const limit = count("--max-size", values["max-size"]);
			banner("build", root);
			const ref = string(values.compare);
			const make = ref ? (await import("./compare")).buildComparison(ref) : build;
			const report = await make(root, { ...options, timings: values.timings === true, profile: values.profile === true, clean: values.clean === true });
			if (values.sizes || limit !== undefined) {
				const { overLimit, printWeights, weighPages } = await import("./publish/weight");
				const pages = weighPages(report.out, report.base);
				printWeights(pages, limit);
				const over = limit === undefined ? [] : overLimit(pages, limit);
				if (over.length > 0) {
					fail(`${plural(over.length, "page")} heavier than ${limit} kB\n`);
					return 1;
				}
			}
			if (values.strict && report.warnings.length > 0) {
				fail("The build has warnings and --strict is set\n");
				return 1;
			}
			return 0;
		},
	},
	preview: {
		summary: "Serve the built site locally",
		examples: [
			["pancakemd preview --open", "Look at the finished site in the browser"],
		],
		options: {
			...SERVER_OPTIONS,
			out: { type: "string", value: "<dir>", description: "Folder to serve (default: config out, dist)" },
		},
		run: async (root, values) => {
			const { preview } = await import("./preview");
			const start = () => preview(root, {
				port: port(values.port),
				host: host(values.host),
				out: string(values.out),
				open: values.open === true,
				keys: isInteractive(),
			});
			try {
				await start();
			} catch (error) {
				if (!(error instanceof MissingBuildError) || values.out || !isInteractive()) {
					throw error;
				}
				console.log("");
				const { askYes } = await import("./commands/ask");
				if (!(await askYes("There is no build yet. Make one now?"))) {
					return 1;
				}
				const { build } = await import("./build");
				console.log("");
				await build(root);
				await start();
			}
			return undefined;
		},
	},
	check: {
		summary: "Find broken links, missing images and other mistakes",
		examples: [
			["pancakemd check", "Check every page"],
			["pancakemd check --fix", "Repair what has one clear answer"],
			["pancakemd check --all", "Before a release: also texts, search, code without docs, and pages that fell behind"],
			["pancakemd check --external", "Check links to other websites too"],
			["pancakemd check --outdated", "Find pages and translations that fell behind"],
			["pancakemd check --old-site https://docs.example.com", "Find old addresses that would break"],
			["pancakemd check --skip heading", "Leave out what you do not mind"],
		],
		options: {
			all: { type: "boolean", description: "Everything on this computer: --outdated, --search, --writing, and --coverage when your config has `covers`" },
			external: { type: "boolean", description: "Also ask other websites whether links to them still work" },
			outdated: { type: "boolean", description: "Also find pages whose code changed after them, and translations that are missing or behind" },
			"old-site": { type: "string", value: "<address>", description: "Also find addresses of your site as it was that lead nowhere now. Takes the address of that site, or a file with its sitemap" },
			search: { type: "boolean", description: "Also search for the title and the `searches` of every page, and say which do not find it" },
			coverage: { type: "boolean", description: "Also find public names in the code of `covers` in your config that no page mentions" },
			writing: { type: "boolean", description: "Also find long sentences, words that stand there twice, and words that `writing` in your config avoids" },
			fix: { type: "boolean", short: "f", description: "Repair what has one clear answer, such as a misspelled name or link" },
			only: { type: "string", value: "<paths>", description: "Report about these files and folders, such as guide,blog/new.md" },
			skip: { type: "string", value: "<codes>", description: "Leave out problems by code, such as image/no-alt,heading" },
			json: { type: "boolean", description: "Print the problems as JSON" },
		},
		run: async (root, values) => {
			const { check } = await import("./commands/check");
			const { all, external, outdated, coverage, search, writing, json, fix } = values;
			const problems = await check(root, { all: all === true, external: external === true, outdated: outdated === true, coverage: coverage === true, search: search === true, writing: writing === true, json: json === true, fix: fix === true, oldSite: string(values["old-site"]), only: list(values.only), skip: list(values.skip) });
			return problems.length > 0 ? 1 : 0;
		},
	},
	search: {
		summary: "Show what readers find when they search your site",
		examples: [
			['pancakemd search "put it online"', "The pages that come up, with their files"],
			["pancakemd search install --language nl", "In another language of the site"],
		],
		names: "<words>",
		options: {
			language: { type: "string", value: "<code>", description: "The language to search in (default: the first)" },
			json: { type: "boolean", description: "Print the results as JSON" },
		},
		run: async (root, values, names) => {
			if (names.length === 0) {
				throw new UsageError("Expected some words to search for");
			}
			const { search } = await import("./commands/search");
			return (await search(root, names.join(" "), { json: values.json === true, language: string(values.language) })) > 0 ? 0 : 1;
		},
	},
	test: {
		summary: "Run the code in your docs, and compare what it gives with the page",
		examples: [
			["pancakemd test", "Run every code block with `run` behind its language"],
			["pancakemd test --update", "Write the new output in your pages"],
			["pancakemd test --only guide", "Run those of one folder"],
		],
		options: {
			update: { type: "boolean", short: "u", description: "Write what the code gives in your pages, where it differs" },
			only: { type: "string", value: "<paths>", description: "Run the code of these files and folders, such as guide,blog/new.md" },
			timeout: { type: "string", value: "<s>", description: "Seconds that one code block may take (default: 30)" },
		},
		run: async (root, values) => {
			const { test } = await import("./commands/test");
			const { problems } = await test(root, { update: values.update === true, only: list(values.only), timeout: count("--timeout", values.timeout) });
			return problems.length > 0 ? 1 : 0;
		},
	},
	move: {
		summary: "Give a page or folder another place, and repair every link to it",
		examples: [
			["pancakemd move guide/setup.md guide/install.md", "Another name"],
			["pancakemd move guide/faq.md help/", "To another folder"],
			["pancakemd move guide handbook", "A whole folder"],
		],
		names: "<from> <to>",
		options: {
			"no-redirect": { type: "boolean", description: "Do not lead the old address to the new one, for a page that nobody has seen yet" },
		},
		run: async (root, values, names) => {
			const [from, to, ...rest] = names;
			if (from === undefined || to === undefined || rest.length > 0) {
				throw new UsageError("Expected a page or folder, and its new place");
			}
			const { move } = await import("./commands/move");
			const { problems } = await move(root, from, to, { redirect: values["no-redirect"] !== true });
			return problems.length > 0 ? 1 : 0;
		},
	},
	new: {
		summary: "Start a new site: a package.json and one page",
		examples: [
			["pancakemd new", "Answer three questions"],
			["pancakemd new my-docs", "Start small"],
			["pancakemd new my-docs --example library", "Start from a whole site"],
		],
		names: "[name]",
		options: {
			example: { type: "string", value: "<name>", description: "Start with a whole example site: library, api, helpcenter or handbook" },
		},
		run: async (_root, values, names) => {
			if (names.length > 1) {
				throw new UsageError(`Expected one name, got ${names.join(", ")}`);
			}
			const { askNewSite, newSite } = await import("./commands/new");
			if (names.length === 0 && values.example === undefined && isInteractive()) {
				await askNewSite();
				return 0;
			}
			await newSite(names[0], string(values.example), isInteractive());
			return 0;
		},
	},
	add: {
		summary: "Add a page, a section such as a blog, a language or a service; without a name, choose one",
		examples: [
			["pancakemd add", "See everything, and choose with the arrow keys"],
			["pancakemd add page guide/backup", "One page; it asks what kind"],
			["pancakemd add blog faq", "Sections, one or more at a time"],
			["pancakemd add language nl", "Your site in Dutch too"],
			["pancakemd add cloudflare", "A service"],
		],
		names: "[name...]",
		options: {
			kind: { type: "string", value: "<kind>", description: "For a page: how-to, tutorial, reference, explanation, troubleshooting, post or blank" },
			title: { type: "string", value: "<text>", description: "For a page: its title (default: made from the address)" },
			from: { type: "string", value: "<code>", description: "For a language: the one that the site has now (default: en)" },
			server: { type: "string", value: "<url>", description: "For Plausible, Umami and PostHog: the address of your own server" },
			site: { type: "string", value: "<dir>", description: "Site folder (default: the current folder)" },
		},
		run: async (root, values, names) => {
			const [what, ...rest] = names;
			const canAsk = isInteractive();
			if (what === undefined) {
				const { askWhat } = await import("./commands/add-menu");
				await askWhat(root, canAsk);
				return 0;
			}
			if (what === "page") {
				const { addPage, askPage } = await import("./commands/add-page");
				const given = { path: rest[0], kind: string(values.kind), title: string(values.title) };
				if (rest.length > 1) {
					throw new UsageError(`Expected one address, got ${rest.join(", ")}`);
				}
				if (canAsk && (!given.path || !given.kind)) {
					await askPage(root, given);
				} else if (given.path) {
					await addPage(root, given);
				} else {
					throw new UsageError("Write where the page goes, such as pancakemd add page guide/backup");
				}
				return 0;
			}
			if (what === "language") {
				const { addLanguages, askLanguage } = await import("./commands/add-language");
				if (rest.length > 0) {
					await addLanguages(root, rest, { from: string(values.from) });
				} else if (canAsk) {
					await askLanguage(root);
				} else {
					throw new UsageError("Write the code of the language, such as pancakemd add language nl");
				}
				return 0;
			}
			const { SERVICES, addService } = await import("./commands/add-service");
			if (Object.hasOwn(SERVICES, what)) {
				await addService(root, what, { id: rest[0], server: string(values.server), canAsk });
				return 0;
			}
			const { add } = await import("./commands/add");
			await add(root, names);
			return 0;
		},
	},
	migrate: {
		summary: "Make a PancakeMD site from Docusaurus, VitePress, Starlight, MkDocs, Mintlify, GitBook and eleven others",
		examples: [
			["pancakemd migrate old-docs new-docs", "Make new-docs, and leave old-docs as it is"],
		],
		names: "<old site> [new folder]",
		options: {},
		run: async (_root, _values, names) => {
			const [from, to, ...rest] = names;
			if (from === undefined || rest.length > 0) {
				throw new UsageError("Expected the folder of the old site, and maybe one for the new site");
			}
			const { migrate } = await import("./commands/migrate");
			await migrate(from, to);
			return 0;
		},
	},
	upgrade: {
		summary: "Install the newest PancakeMD and bring your site along",
		examples: [
			["npx pancakemd@latest upgrade", "From any version"],
			["pancakemd upgrade --from 0.2.0", "After Dependabot or you installed it"],
		],
		options: {
			to: { type: "string", value: "<version>", description: "Go to this version instead of the newest" },
			from: { type: "string", value: "<version>", description: "Install nothing, and do only the rest of the work for a site that had this version" },
			force: { type: "boolean", description: "Also with changes that are not in git yet" },
		},
		run: async (root, values) => {
			const { upgrade } = await import("./commands/upgrade");
			return upgrade(root, { to: string(values.to), from: string(values.from), force: values.force === true });
		},
	},
	indexnow: {
		summary: "Tell Bing and other search engines which pages changed",
		examples: [
			["pancakemd indexnow", "Send the pages that changed this week"],
			["pancakemd indexnow --all", "Send every page, for a new site"],
		],
		options: {
			days: { type: "string", value: "<n>", description: "Send pages that changed in this many days (default: 7)" },
			all: { type: "boolean", description: "Send every page in the sitemap" },
			site: { type: "string", value: "<url>", description: "Public address, when the build got one too" },
			base: { type: "string", value: "<path>", description: "Folder the site is served from, when the build got one too" },
		},
		run: async (root, values) => {
			const { indexNow } = await import("./commands/index-now");
			await indexNow(root, { days: count("--days", values.days) ?? 7, all: values.all === true, site: string(values.site), base: string(values.base) });
			return 0;
		},
	},
	doctor: {
		summary: "Look for what is wrong with an installation",
		examples: [
			["pancakemd doctor", "Add what it prints to a bug report"],
			["pancakemd doctor --fix", "Repair what can be repaired"],
		],
		options: { fix: { type: "boolean", short: "f", description: "Repair what PancakeMD can repair itself" } },
		run: async (root, values) => {
			const { doctor } = await import("./commands/doctor");
			return (await doctor(root, values.fix === true)) ? 0 : 1;
		},
	},
	mcp: {
		summary: "Let a coding assistant search and read your docs",
		examples: [
			["pancakemd mcp docs", "Read the pages on this computer"],
			["pancakemd mcp https://docs.example.com", "Read a published site"],
		],
		names: "[folder or address]",
		options: {},
		run: async (_root, _values, names) => {
			const [site, ...rest] = names;
			if (rest.length > 0) {
				throw new UsageError(`Expected one site folder or address, got ${names.join(", ")}`);
			}
			const { mcp } = await import("./commands/mcp");
			await mcp(site && /^https?:/.test(site) ? site : resolveRoot(site));
			return 0;
		},
	},
	completion: {
		summary: "Complete commands with Tab in your shell",
		examples: [
			["pancakemd completion powershell | Add-Content $PROFILE", "For PowerShell on Windows"],
			["pancakemd completion bash >> ~/.bashrc", "Or zsh, with ~/.zshrc"],
			["pancakemd completion fish > ~/.config/fish/completions/pancakemd.fish", "For fish"],
		],
		names: "<shell>",
		options: {},
		run: async (_root, _values, names) => {
			const { SHELLS, completionScript } = await import("./commands/complete");
			const script = names.length === 1 ? completionScript(names[0] as string) : undefined;
			if (!script) {
				throw new UsageError(`Expected the name of your shell: ${SHELLS.join(", ")}`);
			}
			process.stdout.write(script);
			return 0;
		},
	},
	eject: {
		summary: "Change a default component; without a name, list them",
		examples: [
			["pancakemd eject", "List the components"],
			["pancakemd eject --script", "List those with a browser script"],
			["pancakemd eject Footer", "Add to the default footer"],
			["pancakemd eject Footer.before", "Put something above the footer"],
			["pancakemd eject --update", "Bring your full copies up to date"],
		],
		names: "[component...]",
		options: {
			full: { type: "boolean", description: "Copy the whole component instead of adding to the default" },
			css: { type: "boolean", description: "Make a style file for it" },
			script: { type: "boolean", description: "Make a browser script for it" },
			diff: { type: "boolean", description: "Show what changed in the defaults since you copied them" },
			update: { type: "boolean", description: "Take in what changed in the defaults since you copied them, and keep your own changes" },
			site: { type: "string", value: "<dir>", description: "Site folder (default: the current folder)" },
		},
		run: async (root, values, names) => {
			const [{ eject }, { loadConfig }] = await Promise.all([import("./commands/eject"), import("./config")]);
			const { full, css, script, diff } = values;
			if (values.update) {
				const { printCopies, updateCopies } = await import("./commands/copies");
				banner("eject --update");
				const copies = await updateCopies(await loadConfig(root), names);
				if (copies.length === 0) {
					success("There is no full copy whose default changed\n");
					return 0;
				}
				printCopies(copies);
				return copies.every(({ result }) => result === "merged") ? 0 : 1;
			}
			eject(await loadConfig(root), names, { full: full === true, css: css === true, script: script === true, diff: diff === true });
			return 0;
		},
	},
};

class UsageError extends Error {
	constructor(
		message: string,
		readonly command?: string,
	) {
		super(message);
	}
}

function string(value: string | boolean | undefined): string | undefined {
	return typeof value === "string" ? value : undefined;
}

/** What stands between commas. */
function list(value: string | boolean | undefined): string[] | undefined {
	return string(value)?.split(",").map((item) => item.trim()).filter(Boolean);
}

/** Whether somebody sits at the keyboard. Loading `node:tty` takes 5 ms, so only the commands that ask do. */
function isInteractive(): boolean {
	const { isatty } = require("node:tty") as typeof import("node:tty");
	return isatty(0) && isatty(1) && !process.env.CI;
}

function count(name: string, value: string | boolean | undefined): number | undefined {
	if (value === undefined) {
		return undefined;
	}
	const number = Number(value);
	if (!Number.isInteger(number) || number < 1) {
		throw new UsageError(`${name} needs a whole number above 0, got "${value}"`);
	}
	return number;
}

function port(value: string | boolean | undefined): number | undefined {
	const number = count("--port", value);
	if (number !== undefined && number > 65535) {
		throw new UsageError(`--port needs a number up to 65535, got "${value}"`);
	}
	return number;
}

function host(value: string | boolean | undefined): string | undefined {
	if (typeof value !== "string") {
		return undefined;
	}
	return value === "" ? "0.0.0.0" : value;
}

function suggest(input: string, candidates: string[]): string {
	const known = nearest(input, candidates);
	return known ? ` Did you mean ${color.bold(known)}?` : "";
}

/** What other tools call it. */
const SAME_AS: Record<string, string> = {
	serve: "dev", server: "dev", start: "dev", watch: "dev",
	init: "new", create: "new", scaffold: "new",
	update: "upgrade", swizzle: "eject", import: "migrate", convert: "migrate", lint: "check", validate: "check", export: "build", generate: "build",
};

function elsewhere(word: string): string | undefined {
	if (["deploy", "publish"].includes(word)) {
		return ` ${color.bold("pancakemd build")} writes plain files for any host. How to put them online: ${DOCS}guide/publishing/`;
	}
	const command = Object.hasOwn(SAME_AS, word) ? SAME_AS[word] : undefined;
	return command && ` Here it is ${color.bold(`pancakemd ${command}`)}.`;
}

function withOptionalHost(args: string[]): string[] {
	return args.flatMap((arg, i) => {
		const next = args[i + 1];
		return arg === "--host" && (next === undefined || next.startsWith("-")) ? ["--host="] : [arg];
	});
}

const GROUPS: Record<string, string[]> = {
	"Every day": ["dev", "build", "preview", "check", "test"],
	"Start a site": ["new", "add", "migrate"],
	"Keep it up to date": ["upgrade", "doctor"],
	"Go further": ["eject", "mcp", "indexnow", "completion"],
};

/** Rows for `options`, with the descriptions where those of `all` are. */
function optionRows(options: Record<string, Option>, all = options): string[] {
	const flagsOf = ([name, { short, value }]: [string, Option]) => ({ short: short ? `-${short}, ` : "    ", long: `--${name}`, value: value ? ` ${value}` : "" });
	const width = Math.max(...Object.entries(all).map(flagsOf).map(({ long, value }) => long.length + value.length));
	return Object.entries(options).map((entry) => {
		const { short, long, value } = flagsOf(entry);
		const space = " ".repeat(width - long.length - value.length);
		return `    ${color.dim(short)}${color.accent(long)}${color.dim(value)}${space}  ${wrap(entry[1].description, width + 10)}`;
	});
}

/** Commands someone can copy, with what they do. */
function exampleRows(examples: [string, string][]): string[] {
	const width = Math.max(...examples.map(([command]) => command.length));
	return examples.map(([command, what]) => `    ${command.padEnd(width)}  ${color.dim(wrap(what, width + 6))}`);
}

const title = (text: string) => `  ${color.bold(text)}`;

/** Where the documentation tells about a command. */
const pageOf = (name: string) => `reference/commands/#${name}`;

function mainHelp(): string {
	const width = Math.max(...Object.keys(COMMANDS).map((name) => name.length));
	const row = (name: string) => `    ${color.accent(docsLink(name, pageOf(name)))}${" ".repeat(width - name.length)}  ${wrap(COMMANDS[name]?.summary ?? "", width + 6)}`;
	const groups = Object.entries(GROUPS).flatMap(([group, names]) => [title(group), ...names.map(row), ""]);
	return [
		"",
		masthead("A fast docs framework"),
		"",
		`${title("Usage")}  pancakemd <command> ${color.dim("[folder] [options]")}`,
		"",
		...groups,
		title("Options"),
		...optionRows(GLOBAL_OPTIONS),
		"",
		`  ${color.dim(wrap("Without a command, pancakemd runs dev. Without a folder, it uses the current one.", 2))}`,
		`  ${color.dim("Options of a command")}  pancakemd <command> --help`,
		`  ${color.dim("Documentation")}         ${color.accent(docsLink(DOCS, ""))}`,
		"",
	].join("\n");
}

function commandHelp(name: string, command: Command): string {
	const all = { ...command.options, ...GLOBAL_OPTIONS };
	const own = Object.keys(command.options).length > 0 ? [title("Options"), ...optionRows(command.options, all), ""] : [];
	return [
		"",
		masthead(command.summary),
		"",
		`${title("Usage")}  pancakemd ${name} ${color.dim(`${command.names ?? "[folder]"} [options]`)}`,
		"",
		title("Examples"),
		...exampleRows(command.examples),
		"",
		...own,
		title("For every command"),
		...optionRows(GLOBAL_OPTIONS, all),
		"",
		`  ${color.dim("Documentation")}  ${color.accent(docsLink(DOCS + pageOf(name), pageOf(name)))}`,
		"",
	].join("\n");
}

function resolveRoot(dir: string | undefined): string {
	const root = resolve(dir ?? ".");
	if (!existsSync(root) || !statSync(root).isDirectory()) {
		throw new UsageError(`${dir} is not a folder`);
	}
	return root;
}

function explain(error: unknown, debug: boolean): string {
	if (error instanceof PortInUseError) {
		return `Port ${error.port} is already in use. Pick another with ${color.bold("--port")}.`;
	}
	if (error instanceof MissingBuildError) {
		return `No build found in ${displayPath(error.out)}. Run ${color.bold("pancakemd build")} first.`;
	}
	if (error instanceof NoContentError) {
		return `${error.message}. Create ${color.bold(displayPath(join(error.dir, "index.md")))} to get started, or run ${color.bold("pancakemd new")}.`;
	}
	if (!(error instanceof Error)) {
		return String(error);
	}
	if ((error as { code?: string }).code === "ENOENT" && "path" in error) {
		return `Could not find ${displayPath(String(error.path))}`;
	}
	const advice = needsBun(error);
	if (advice && !debug) {
		return `${error.message}. ${advice}`;
	}
	return debug ? (error.stack ?? error.message) : error.message;
}

async function main(argv: string[]): Promise<number | undefined> {
	const [first, ...rest] = argv;
	const named = first !== undefined && !first.startsWith("-") && Object.hasOwn(COMMANDS, first);
	if (first === "help") {
		const topic = rest[0] && COMMANDS[rest[0]];
		console.log(topic ? commandHelp(rest[0] ?? "", topic) : mainHelp());
		return 0;
	}
	if (first === "complete" && rest[0] === "--") {
		const { suggestions } = await import("./commands/complete");
		const words = [...rest.slice(1, -1), (rest.at(-1) ?? "").slice(1)];
		process.stdout.write(suggestions(words, COMMANDS, GLOBAL_OPTIONS).map((suggestion) => `${suggestion.join("\t")}\n`).join(""));
		return 0;
	}
	if (first !== undefined && !first.startsWith("-") && !named && !existsSync(first)) {
		throw new UsageError(`Unknown command ${color.bold(first)}.${elsewhere(first) ?? suggest(first, Object.keys(COMMANDS))}`);
	}
	const name = named ? first : "dev";
	const command = COMMANDS[name] as Command;
	const args = named ? rest : argv;

	let parsed: ReturnType<typeof parseArgs>;
	try {
		parsed = parseArgs({ args: withOptionalHost(args), options: { ...command.options, ...GLOBAL_OPTIONS }, allowPositionals: true });
	} catch (error) {
		throw new UsageError(usageMessage(error as Error, command), name);
	}
	const { values, positionals } = parsed;
	if (values.version) {
		console.log(VERSION);
		return 0;
	}
	if (values.help) {
		console.log(named ? commandHelp(name, command) : mainHelp());
		return 0;
	}
	if (!command.names && positionals.length > 1) {
		throw new UsageError(`Expected one site folder, got ${positionals.join(", ")}`, name);
	}
	try {
		return await command.run(resolveRoot(command.names ? string(values.site as string) : positionals[0]), values as Values, positionals);
	} catch (error) {
		throw error instanceof UsageError && !error.command ? new UsageError(error.message, name) : error;
	}
}

function usageMessage(error: Error, command: Command): string {
	const unknown = error.message.match(/Unknown option '(-{1,2})([^']+)'/);
	if (!unknown) {
		return error.message.replace(/\. To specify .*$/s, "");
	}
	const names = Object.keys({ ...command.options, ...GLOBAL_OPTIONS }).map((option) => `--${option}`);
	const hint = suggest(`--${unknown[2]}`, names);
	return `Unknown option ${color.bold(`${unknown[1]}${unknown[2]}`)}.${hint}`;
}

const argv = process.argv.slice(2);
const debug = argv.includes("--debug") || Boolean(process.env.PANCAKEMD_DEBUG);

async function start(): Promise<void> {
	try {
		const code = await main(argv);
		if (code !== undefined) {
			process.exit(code);
		}
	} catch (error) {
		if ((error as Error | undefined)?.name === "CancelledError") {
			process.stderr.write("\n");
			process.exit(130);
		}
		const again = await startAgain(error, argv);
		if (again !== undefined) {
			process.exit(again);
		}
		if (error instanceof ProblemError) {
			space();
			report(error.diagnostics, { contentDir: process.cwd(), limit: 20 });
			fail(`Stopped by ${tally(error.diagnostics)}\n`);
			const advice = needsBun(error);
			if (advice) {
				console.error(`    ${wrap(advice, 4)}\n`);
			}
			process.exit(1);
		}
		space();
		fail(wrap(explain(error, debug), 4));
		if (error instanceof UsageError) {
			const help = error.command ? `pancakemd ${error.command} --help` : "pancakemd --help";
			process.stderr.write(`    ${color.dim("See")} ${color.accent(help)}\n`);
		}
		process.stderr.write("\n");
		process.exit(1);
	}
}

void start();
