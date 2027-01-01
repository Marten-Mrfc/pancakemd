import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { type ResolvedConfig, loadConfig } from "../config";
import { type ConfigChange, code, ownConfig, setOptions } from "../config-edit";
import { fileLink } from "../file-link";
import { banner, color, info, nextSteps, pathText, success } from "../log";
import { displayPath, slashes } from "../paths";
import { slug } from "../publish/slug";
import { type GithubRepository, githubRepository } from "../repository";
import type { AnalyticsConfig, CloudflareConfig, UserConfig } from "../types";
import { BACK, askText, askYes, erase } from "./ask";
import { choose } from "./choose";
import { SERVICES_ABOUT } from "./sections";
import { lines, tree } from "./sketch";

interface Ready {
	options: Partial<UserConfig>;
	/** Files to write, as full paths. */
	files?: Record<string, string>;
	/** What the writer does after this. */
	next: () => void;
}

interface Context {
	config: ResolvedConfig;
	own: UserConfig;
	canAsk: boolean;
	/** The key, address or repository that was given with the command. */
	id?: string;
	server?: string;
}

interface Service {
	/** What the site gets, for the preview. */
	gives: string[];
	files?: string[];
	/** Why a site cannot have it again. */
	taken: (config: ResolvedConfig, own: UserConfig) => boolean;
	ask: (context: Context) => Promise<Ready | typeof BACK>;
}

const HOST = /^(?:https?:\/\/)?((?:[a-z\d-]+\.)+[a-z]{2,})\/?$/i;

export const SERVICES: Record<string, Service> = {
	cloudflare: {
		gives: ["A program in front of your site, on the free plan of Cloudflare.", "• AI agents can search your pages", "• Assistants connect through MCP", "• Answers to “Was this page helpful?” are kept, if you want that"],
		taken: (_config, own) => Boolean(own.cloudflare),
		ask: askCloudflare,
	},
	"github-pages": {
		gives: ["A workflow that publishes the site when you push.", "It also builds each pull request, and stops it on a broken link."],
		files: [".github/workflows/docs.yml"],
		taken: (config) => existsSync(workflowFile(githubRepository(config.root)?.root ?? config.root)),
		ask: askGithubPages,
	},
	plausible: {
		gives: ["Visits, searches without a result and pages that are not there, in Plausible.", "PancakeMD sends them itself. No script of Plausible is loaded."],
		taken: (_config, own) => Boolean(own.analytics),
		ask: (context) => askAnalytics(context, "plausible"),
	},
	umami: {
		gives: ["Visits, searches without a result and pages that are not there, in Umami.", "PancakeMD sends them itself. No script of Umami is loaded."],
		taken: (_config, own) => Boolean(own.analytics),
		ask: (context) => askAnalytics(context, "umami"),
	},
	posthog: {
		gives: ["Visits, searches without a result and pages that are not there, in PostHog.", "PancakeMD sends them itself, without cookies. The script of PostHog is 120 kB, and is not loaded."],
		taken: (_config, own) => Boolean(own.analytics),
		ask: (context) => askAnalytics(context, "posthog"),
	},
	comments: {
		gives: ["Readers answer with their GitHub account, through giscus.", "It loads when a reader gets to the end of a post, so the page itself stays as fast as it was."],
		taken: (_config, own) => Boolean(own.comments),
		ask: askComments,
	},
};

/** The services that a site does not use yet. */
export function freeServices(config: ResolvedConfig, own: UserConfig): string[] {
	return Object.keys(SERVICES).filter((name) => !SERVICES[name]?.taken(config, own));
}

export function servicePreview(name: string, width: number): string[] {
	const { gives, files } = SERVICES[name] as Service;
	return [color.bold(name), ...lines(SERVICES_ABOUT[name] ?? "", width).map(color.dim), "", ...gives.flatMap((line) => lines(line, width)), "", ...(files ? tree(files) : [color.dim("Changes pancakemd.config.ts")])];
}

/** Connects a service. Without an answer that it needs, it asks in a terminal and stops elsewhere. */
export async function addService(root: string, name: string, { canAsk = false, back = false, quiet = false, ...given }: { id?: string; server?: string; canAsk?: boolean; back?: boolean; quiet?: boolean } = {}): Promise<typeof BACK | undefined> {
	const config = await loadConfig(root);
	const own = await ownConfig(root);
	const service = SERVICES[name] as Service;
	if (service.taken(config, own)) {
		const other = own.analytics && ["plausible", "umami", "posthog"].includes(name) ? own.analytics.service : name;
		throw new Error(`This site has ${other} already${config.file ? `. Its settings are in ${displayPath(name === "github-pages" ? workflowFile(githubRepository(root)?.root ?? root) : config.file)}` : ""}`);
	}
	if (!back && !quiet) {
		banner(`add ${name}`, root);
	}
	const ready = await service.ask({ config, own, canAsk, ...given });
	if (ready === BACK) {
		return BACK;
	}
	const change = Object.keys(ready.options).length > 0 ? await setOptions(root, ready.options) : undefined;
	for (const [file, text] of Object.entries(ready.files ?? {})) {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, text, { flag: "wx" });
	}
	if (!quiet) {
		canAsk && console.log("");
		print(name, config, ready, change);
	}
	return undefined;
}

function print(name: string, config: ResolvedConfig, { options, files = {}, next }: Ready, change: ConfigChange | undefined): void {
	success(`Added ${color.bold(name)}\n`);
	for (const file of [...Object.keys(files), ...(change ? [change.file] : [])]) {
		console.log(`    ${fileLink(pathText(displayPath(file)), file)}`);
	}
	console.log("");
	const written = Object.entries(options).map(([option, value]) => `    ${color.accent(`${option}: ${code(value)},`)}\n`);
	if (written.length > 0 && !change) {
		info(`Put this in ${basename(config.file ?? "pancakemd.config.ts")} yourself, because it is not clear where it goes:\n\n${written.join("")}`);
	}
	next();
}

async function askCloudflare({ config, own, canAsk }: Context): Promise<Ready | typeof BACK> {
	const options: Partial<UserConfig> = {};
	const settings: CloudflareConfig = { name: slug(config.title).slice(0, 54).replace(/-$/, "") || "docs" };
	if (canAsk) {
		let site = own.site;
		if (!site) {
			const answer = await askText("What address does the site get?", "one of workers.dev", (text) => (text === "one of workers.dev" || HOST.test(text) ? undefined : "Write a name such as docs.example.com, or press Enter for a free one"), { back: true });
			if (answer === BACK) {
				return BACK;
			}
			const host = HOST.exec(answer)?.[1];
			site = host && `https://${host.toLowerCase()}`;
			Object.assign(options, site && { site });
		}
		if (site && (await askYes(`Is ${new URL(site).hostname.split(".").slice(-2).join(".")} a domain at Cloudflare?`))) {
			settings.domain = true;
		}
		if (!own.feedback && (await askYes("Ask below each page if it helped, and keep the answers?"))) {
			settings.feedback = true;
		}
	}
	return { options: { ...options, cloudflare: settings }, next: () => nextSteps(["npx pancakemd build", "npx wrangler deploy"], "Publish. The first time, Wrangler asks you to sign in") };
}

const workflowFile = (root: string) => join(root, ".github/workflows/docs.yml");

/** How each package manager installs on a machine of GitHub, by the file that it leaves. */
const INSTALLS: [lock: string, steps: string[]][] = [
	["bun.lock", ["- uses: oven-sh/setup-bun@v2", "- run: bun install"]],
	["pnpm-lock.yaml", ["- run: npm install --global pnpm", "- run: pnpm install"]],
	["yarn.lock", ["- run: npm install --global corepack && corepack enable", "- run: yarn install"]],
];

/** The workflow for GitHub Actions. A pull request is built too, and not published. */
export function workflow({ root, branch }: GithubRepository, site: string): string {
	const folder = slashes(relative(root, site));
	const places = [site, root];
	const steps = INSTALLS.find(([lock]) => places.some((place) => existsSync(join(place, lock))))?.[1] ?? ["- run: npm install"];
	const inFolder = folder ? `    defaults:\n      run:\n        working-directory: ${folder}\n` : "";
	return `name: Docs

on:
  push:
    branches: [${branch}]
  pull_request:

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
${inFolder}    steps:
      - uses: actions/checkout@v6
        with:
          # The whole history, for the dates of the pages.
          fetch-depth: 0
${steps.map((step) => `      ${step}\n`).join("")}      # Stops on a warning, such as a broken link.
      - run: npx pancakemd build --strict
      - if: github.event_name == 'push'
        uses: actions/upload-pages-artifact@v5
        with:
          path: ${[folder, "dist"].filter(Boolean).join("/")}

  publish:
    if: github.event_name == 'push'
    needs: build
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    environment: github-pages
    steps:
      - uses: actions/deploy-pages@v5
`;
}

async function askGithubPages({ config, own }: Context): Promise<Ready> {
	const repository = githubRepository(config.root);
	if (!repository) {
		throw new Error("This site is not in a repository at GitHub yet. Push it there first, and then run this again");
	}
	const { owner, name, root } = repository;
	const isWhole = name.toLowerCase() === `${owner}.github.io`.toLowerCase();
	const site = `https://${owner.toLowerCase()}.github.io`;
	const options: Partial<UserConfig> = own.site ? {} : { site, ...(isWhole ? {} : { base: `/${name}/` }) };
	const address = own.site ? `${own.site}${own.base ?? "/"}` : `${site}${isWhole ? "/" : `/${name}/`}`;
	return {
		options,
		files: { [workflowFile(root)]: workflow(repository, config.root) },
		next: () => {
			info(`Open ${color.accent(`https://github.com/${owner}/${name}/settings/pages`)} and set ${color.bold("Source")} to ${color.bold("GitHub Actions")}\n`);
			info(`Push to ${repository.branch}. About a minute later the site is at ${color.accent(address)}\n`);
		},
	};
}

const ANALYTICS: Record<AnalyticsConfig["service"], { question: string; usual?: (config: ResolvedConfig) => string; check: RegExp; wrong: string; next: string[] }> = {
	plausible: {
		question: "What is the site called in Plausible?",
		usual: ({ site }) => (site ? new URL(site).hostname : ""),
		check: /^[\w.-]+\.[a-z]{2,}(?:\/[\w./-]*)?$/i,
		wrong: "Write the domain as Plausible has it, such as docs.example.com",
		next: ["For searches, feedback and missing pages, add the goals “Search without result”, “Feedback” and “Page not found” in Plausible"],
	},
	umami: {
		question: "What is the website ID in Umami?",
		check: /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i,
		wrong: "It looks like 4b1c6b2e-0000-4000-8000-5f2d8c1a9e00. Find it in Umami under Settings, Websites",
		next: [],
	},
	posthog: {
		question: "What is the project token in PostHog?",
		check: /^phc_\w+$/,
		wrong: "It starts with phc_. Find it in PostHog under Settings, Project",
		next: [`Turn on ${color.bold("Cookieless tracking")} in PostHog, under Settings, Project, Web analytics. Without it, PostHog drops what we send`],
	},
};

const POSTHOG = { eu: "https://eu.i.posthog.com", us: "https://us.i.posthog.com" };

async function askAnalytics({ config, canAsk, id, server }: Context, service: AnalyticsConfig["service"]): Promise<Ready | typeof BACK> {
	const { question, usual, check, wrong, next } = ANALYTICS[service];
	const proposed = usual?.(config) ?? "";
	const given = id ?? (canAsk ? await askText(question, proposed, (text) => (check.test(text) ? undefined : wrong), { back: true }) : proposed);
	if (given === BACK) {
		return BACK;
	}
	if (!check.test(given)) {
		throw new Error(given ? `${given} does not fit ${service}. ${wrong}` : `Write it behind the command: ${color.bold(`pancakemd add ${service} <id>`)}. ${wrong}`);
	}
	let address = server && addressOf(server);
	if (!address && service === "posthog" && canAsk) {
		const region = (name: string, value: string, about: string) => ({ name, value, preview: (width: number) => lines(about, width) });
		const chosen = await choose("Where is your project?", [{ items: [region("Europe", POSTHOG.eu, "The address of PostHog starts with eu.posthog.com."), region("United States", POSTHOG.us, "The address of PostHog starts with us.posthog.com.")] }], { back: true });
		if (chosen === BACK) {
			erase(1);
			return askAnalytics({ config, own: {}, canAsk, server }, service);
		}
		address = chosen;
	}
	const analytics: AnalyticsConfig = { service, id: given, ...(address ? { server: address } : {}) };
	return {
		options: { analytics },
		next: () => {
			for (const step of next) {
				info(`${step}\n`);
			}
			info(`${color.bold("pancakemd dev")} sends nothing, so your own visits are not counted there\n`);
		},
	};
}

function addressOf(server: string): string {
	const address = /^https?:\/\//.test(server) ? server : `https://${server}`;
	if (!URL.canParse(address)) {
		throw new Error(`${server} is not an address. Write one such as https://stats.example.com`);
	}
	return new URL(address).origin;
}

interface Categories {
	repositoryId?: string;
	categories?: { id: string; name: string }[];
}

const REPOSITORY = /^(?:https:\/\/github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git|\/)?$/;

async function askComments({ config, canAsk, id }: Context): Promise<Ready | typeof BACK> {
	const around = githubRepository(config.root);
	const proposed = around ? `${around.owner}/${around.name}` : "";
	const wrong = "Write the owner and the name, such as acme/lantern";
	const given = id ?? (canAsk ? await askText("Which repository at GitHub has the discussions?", proposed, (text) => (REPOSITORY.test(text) ? undefined : wrong), { back: true }) : proposed);
	if (given === BACK) {
		return BACK;
	}
	const repo = REPOSITORY.exec(given)?.[1];
	if (!repo) {
		throw new Error(given ? `${given} is not a repository. ${wrong}` : `Write the repository behind the command: ${color.bold("pancakemd add comments acme/lantern")}`);
	}
	const { repositoryId, categories = [] } = await discussionsOf(repo);
	const [first] = categories;
	if (!repositoryId || !first) {
		throw new Error(`giscus cannot read the discussions of ${repo}. The repository has to be public, with Discussions turned on at https://github.com/${repo}/settings, and the app installed from https://github.com/apps/giscus. Then run this again`);
	}
	const usual = categories.find(({ name }) => name === "Announcements") ?? first;
	const sorted = [usual, ...categories.filter((category) => category !== usual)];
	const about = (name: string) => (name === "Announcements" ? "Only you and giscus can start a discussion here, so each page has one. This is what giscus advises." : "Anyone can start a discussion here, next to those of your pages.");
	const category = canAsk ? await choose("In which category?", [{ items: sorted.map((item) => ({ name: item.name, value: item, preview: (width) => lines(about(item.name), width) })) }], { back: true }) : usual;
	if (category === BACK) {
		erase(1);
		return askComments({ config, own: {}, canAsk });
	}
	return {
		options: { comments: { repo, repoId: repositoryId, category: category.name, categoryId: category.id } },
		next: () => info(`Posts with a date have comments now. Write ${color.bold("comments: true")} in the frontmatter of another page to have them there too\n`),
	};
}

async function discussionsOf(repo: string): Promise<Categories> {
	const address = `https://giscus.app/api/discussions/categories?repo=${encodeURIComponent(repo)}`;
	try {
		const response = await fetch(address, { signal: AbortSignal.timeout(15_000) });
		return response.ok ? ((await response.json()) as Categories) : {};
	} catch {
		throw new Error("giscus.app does not answer. Is there a connection to the internet?");
	}
}
