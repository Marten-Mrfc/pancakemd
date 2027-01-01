import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileLink } from "../file-link";
import { INSTALL_FROM, REQUIREMENT, banner, color, nextSteps, pathText, plural, success } from "../log";
import { PACKAGE } from "../package-dir";
import { displayPath, slashes } from "../paths";
import { askChoice, askText, askYes } from "./ask";
import { IGNORED, createSite, hasPages, isEmptyFolder, packageCommands, projectFile } from "./starter.js";

export const EXAMPLES = join(PACKAGE, "examples");

/** An example has dozens of files. */
const SHOWN = 10;

export function exampleNames(): string[] {
	return readdirSync(EXAMPLES).filter((name) => statSync(join(EXAMPLES, name)).isDirectory()).sort();
}

/** What each example is about, for the list to choose from. */
const ABOUT: Record<string, string> = {
	library: "Documentation of a package, with a blog and a changelog",
	api: "A REST API, with pages made from an OpenAPI file",
	helpcenter: "Answers for customers, with a large search field",
	handbook: "How a team works, for the people in it",
};

/** Asks where and what, makes the site, and starts it when that is wanted. */
export async function askNewSite(): Promise<void> {
	banner("new");
	const where = await askText("Where should the site go?", isEmptyFolder(".") ? "." : "docs", (text) => {
		const dir = resolve(text);
		if (!existsSync(dir)) {
			return undefined;
		}
		if (!statSync(dir).isDirectory()) {
			return "That is a file";
		}
		return hasPages(dir) ? "That folder already has a content folder" : undefined;
	});
	const example = await askChoice<string | undefined>("What do you start with?", [
		{ name: "one page", note: "Empty, to fill yourself", value: undefined },
		...Object.keys(ABOUT).map((name) => ({ name, note: ABOUT[name] ?? "", value: name })),
	]);
	console.log("");
	await offerStart(make(where, example));
}

/** Somebody started PancakeMD in a folder without pages. Returns false when they do not want a site there. */
export async function offerSite(root: string): Promise<boolean> {
	if (hasPages(root)) {
		return false;
	}
	banner("new");
	console.log(`  There are no pages in ${root === process.cwd() ? "this folder" : displayPath(root)} yet.\n`);
	if (!(await askYes("Make a site here?"))) {
		return false;
	}
	console.log("");
	await offerStart(make(relative(process.cwd(), root) || "."));
	return true;
}

async function offerStart({ dir, steps }: Made): Promise<void> {
	const commands = steps.filter((step) => !step.startsWith("cd "));
	const isStarted = await askYes(commands.length > 1 ? "Install PancakeMD and start the site now?" : "Start the site now?");
	console.log("");
	if (isStarted) {
		start(dir, commands, steps.filter((step) => step.startsWith("cd ") || step === commands.at(-1)));
		return;
	}
	nextSteps(steps);
}

/** Runs the steps in the terminal of the user, one after the other. The last one keeps going, so `again` comes before it. */
function start(dir: string, steps: string[], again: string[]): void {
	for (const step of steps) {
		if (step === steps.at(-1)) {
			nextSteps(again, "Next time");
		}
		console.log(`  ${color.dim("›")} ${color.accent(step)}\n`);
		const [name = "", ...args] = step.split(" ");
		const { exitCode } = Bun.spawnSync([Bun.which(name) ?? name, ...args], { cwd: dir, stdio: ["inherit", "inherit", "inherit"] });
		const isStopped = step === steps.at(-1) && (exitCode === null || exitCode === 130);
		if (exitCode !== 0 && !isStopped) {
			throw new Error(`${step} did not work. Try it again in ${dir === process.cwd() ? "this folder" : displayPath(dir)}`);
		}
	}
}

/** With `ask` somebody sits at the terminal, who can have the site started at once. */
export async function newSite(name: string | undefined, example?: string, ask = false): Promise<void> {
	if (name === undefined && !isEmptyFolder(".")) {
		throw new Error(`This folder is not empty. Give the new site a name: ${color.bold("pancakemd new docs")}`);
	}
	banner("new");
	const made = make(name ?? ".", example);
	if (ask) {
		await offerStart(made);
		return;
	}
	nextSteps(made.steps);
}

interface Made {
	dir: string;
	/** What to type next. */
	steps: string[];
}

function make(name: string, example?: string): Made {
	const { dir, created, hadPackage } = example === undefined ? createSite(name, REQUIREMENT) : copyExample(name, example);
	const place = relative(process.cwd(), dir);
	success(`Made ${color.bold(place || "a site in this folder")}\n`);
	for (const file of created.slice(0, SHOWN)) {
		console.log(`    ${fileLink(pathText(slashes(file)), join(dir, file))}`);
	}
	if (created.length > SHOWN) {
		console.log(color.dim(`    and ${plural(created.length - SHOWN, "other file")}`));
	}
	console.log("");
	const { add, install, dev } = packageCommands();
	const firstStep = () => {
		if (!hadPackage) {
			return install;
		}
		return existsSync(join(dir, "node_modules/pancakemd")) ? undefined : `${add} ${INSTALL_FROM ?? "pancakemd"}`;
	};
	const steps = [
		resolve(".") === dir ? undefined : `cd ${quoted(relative(process.cwd(), dir))}`,
		firstStep(),
		hadPackage ? "npx pancakemd dev" : dev,
	];
	return { dir, steps: steps.filter((text) => text !== undefined) };
}

/** A whole example site. Stops before it writes anything when one of its files is already there. */
function copyExample(target: string, example: string): { dir: string; created: string[]; hadPackage: boolean } {
	const names = exampleNames();
	if (!names.includes(example)) {
		throw new Error(`There is no example ${example}. Choose ${names.join(", ")}.`);
	}
	const dir = resolve(target);
	if (existsSync(dir) && !statSync(dir).isDirectory()) {
		throw new Error(`${target} is a file. Choose another name.`);
	}
	const source = join(EXAMPLES, example);
	const files = readdirSync(source, { recursive: true, encoding: "utf8" }).filter((file) => statSync(join(source, file)).isFile());
	const taken = hasPages(dir) ? "content" : files.find((file) => existsSync(join(dir, file)));
	if (taken !== undefined) {
		throw new Error(`${join(target, taken)} is already there. Choose another folder.`);
	}
	for (const file of files) {
		mkdirSync(dirname(join(dir, file)), { recursive: true });
		copyFileSync(join(source, file), join(dir, file));
	}
	const hadPackage = existsSync(join(dir, "package.json"));
	if (!hadPackage) {
		writeFileSync(join(dir, "package.json"), projectFile(basename(dir), REQUIREMENT));
	}
	const hadIgnore = existsSync(join(dir, ".gitignore"));
	if (!hadIgnore) {
		writeFileSync(join(dir, ".gitignore"), IGNORED);
	}
	return { dir, created: [...(hadPackage ? [] : ["package.json"]), ...files.sort(), ...(hadIgnore ? [] : [".gitignore"])], hadPackage };
}

function quoted(path: string): string {
	return /[^\w./\\-]/.test(path) ? `"${path}"` : path;
}
