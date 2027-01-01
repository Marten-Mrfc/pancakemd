// Plain JavaScript without dependencies, because the create-pancakemd package is made from this file and runs in Node too.
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const HOME = (title) => `# ${title}

This page is \`content/index.md\`. Save a change to it, and the browser shows it.

Every other Markdown file in \`content\` becomes a page too. Make \`content/guide/install.md\` to get a sidebar.
`;

/** What install and build make does not belong in git. */
export const IGNORED = "node_modules\ndist\n";

/**
 * Makes a new site: a package.json, one page and a .gitignore. Never changes a file that is already there.
 * @param {string} dir
 * @param {string} requirement the version of pancakemd, or the address of its package
 * @returns {{ dir: string, created: string[], hadPackage: boolean }}
 */
export function createSite(dir, requirement) {
	const root = resolve(dir);
	if (existsSync(root) && !statSync(root).isDirectory()) {
		throw new Error(`${dir} is a file. Choose another name.`);
	}
	if (hasPages(root)) {
		throw new Error(`${dir} already has a content folder. Run pancakemd dev there.`);
	}
	const name = packageName(basename(root));
	const words = name.replace(/[-_.]+/g, " ");
	const files = {
		"package.json": projectFile(name, requirement),
		"content/index.md": HOME(words.charAt(0).toUpperCase() + words.slice(1)),
		".gitignore": IGNORED,
	};
	const hadPackage = existsSync(join(root, "package.json"));
	mkdirSync(join(root, "content"), { recursive: true });
	const created = Object.keys(files).filter((file) => !existsSync(join(root, file)));
	for (const file of created) {
		writeFileSync(join(root, file), files[file]);
	}
	return { dir: root, created, hadPackage };
}

/**
 * The package.json of a new site.
 * @param {string} name
 * @param {string} requirement the version of pancakemd, or the address of its package
 */
export function projectFile(name, requirement) {
	const manifest = {
		name: packageName(name),
		private: true,
		scripts: { dev: "pancakemd dev", build: "pancakemd build", preview: "pancakemd preview" },
		dependencies: { pancakemd: requirement },
	};
	return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** @param {string} text */
function packageName(text) {
	return text.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[._-]+|-+$/g, "") || "docs";
}

/** Whether there is something in the content folder already. @param {string} dir */
export function hasPages(dir) {
	const content = join(dir, "content");
	return existsSync(content) && (!statSync(content).isDirectory() || !isEmptyFolder(content));
}

/** Whether a folder has nothing in it that a new site could get mixed up with. @param {string} dir */
export function isEmptyFolder(dir) {
	return readdirSync(dir).every((file) => file.startsWith("."));
}

/**
 * The commands to type next, for the package manager that was used to start this one.
 * @param {string} [agent]
 * @returns {{ add: string, install: string, dev: string }}
 */
export function packageCommands(agent = process.env.npm_config_user_agent ?? "") {
	const manager = /^(npm|pnpm|yarn|bun)\b/.exec(agent)?.[1] ?? (process.versions.bun && process.env.PANCAKEMD_STARTED_BY !== "node" ? "bun" : "npm");
	const add = manager === "npm" ? "npm install" : `${manager} add`;
	return { add, install: `${manager} install`, dev: `${manager} run dev` };
}
