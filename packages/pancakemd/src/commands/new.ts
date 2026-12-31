import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileLink } from "../file-link";
import { INSTALL_FROM, REQUIREMENT, banner, color, nextSteps, pathText, plural, success } from "../log";
import { PACKAGE } from "../package-dir";
import { displayPath, slashes } from "../paths";
import { askChoice, askText, askYes } from "./ask";
import { IGNORED, createSite, isEmptyFolder, packageCommands, projectFile } from "./starter.js";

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
		return existsSync(join(dir, "content")) ? "That folder already has a content folder" : undefined;
	});
	const example = await askChoice<string | undefined>("What do you start with?", [
		{ name: "one page", note: "Empty, to fill yourself", value: undefined },
		...Object.keys(ABOUT).map((name) => ({ name, note: ABOUT[name] ?? "", value: name })),
	]);
	console.log("");
	const { dir, steps } = make(where, example);
	const [first] = steps.filter((step) => !step.startsWith("cd "));
	if (first?.includes(" install") || first?.includes(" add ")) {
		if (await askYes("Install PancakeMD and start the site now?")) {
			console.log("");
			start(dir, steps.filter((step) => !step.startsWith("cd ")));
			return;
		}
		console.log("");
	}
	nextSteps(steps);
}

/** Runs the steps in the terminal of the user, one after the other. */
function start(dir: string, steps: string[]): void {
	for (const step of steps) {
		console.log(`  ${color.dim("›")} ${color.accent(step)}\n`);
		const { exitCode } = Bun.spawnSync(step.split(" "), { cwd: dir, stdio: ["inherit", "inherit", "inherit"] });
		if (exitCode !== 0) {
			throw new Error(`${step} did not work. Try it again in ${displayPath(dir)}`);
		}
	}
}

export function newSite(name: string | undefined, example?: string): void {
	if (name === undefined && !isEmptyFolder(".")) {
		throw new Error(`This folder is not empty. Give the new site a name: ${color.bold("pancakemd new docs")}`);
	}
	banner("new");
	const { steps } = make(name ?? ".", example);
	nextSteps(steps);
}

function make(name: string, example?: string): { dir: string; steps: string[] } {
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
	const taken = existsSync(join(dir, "content")) ? "content" : files.find((file) => existsSync(join(dir, file)));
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
