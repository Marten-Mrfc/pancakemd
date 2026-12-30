import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import type { ResolvedConfig } from "../config";
import { CONFIG_FILES, isSiteFile } from "../content";
import { isDataFile } from "../data";
import { ChangedFiles } from "./changed-files";
import type { Changed, Follow } from "./follow";

export interface WatchHandlers {
	/** Pages, images and other files, and folders that came or went. */
	content(paths: string[]): void;
	variables(): void;
	/** The files are paths from the root of the project. */
	code(files: string[]): void;
	client(files: string[]): void;
	styles(): void;
}

const CLIENT = /\.client\.(ts|js)$/;
const CODE = /\.(tsx|ts|jsx|js|svg)$/;
export function watchSite(config: ResolvedConfig, handlers: WatchHandlers, follow: Follow): () => void {
	const stops: (() => void)[] = [];
	const content = new ChangedFiles(config.content, handlers.content);
	const code = new ChangedFiles(config.root, handlers.code);
	const client = new ChangedFiles(config.root, handlers.client);
	const styles = new ChangedFiles(config.root, handlers.styles);
	const variables = new ChangedFiles(config.root, handlers.variables);
	const on = (dir: string, recursive: boolean, changed: Changed) => {
		stops.push(follow(dir, recursive, changed));
	};

	const rules = { isProject: config.contentIsProject, ignore: config.contentIgnore };
	const contentChanged: Changed = (path, event) => {
		const full = join(config.content, path);
		if (isDataFile(path)) {
			code.add(relative(config.root, full));
		}
		const found = statSync(full, { throwIfNoEntry: false });
		const isFolder = found ? found.isDirectory() : !/\.\w+$/.test(path);
		// Windows says that a folder changed when a file in it comes or goes, which it also says about the file.
		const isRepeated = found && isFolder && event === "change";
		if (!isRepeated && isSiteFile(isFolder ? `${path}/index.md` : path, rules)) {
			content.add(path);
		}
	};
	if (config.contentIsProject) {
		watchProject(config.content, rules, on, contentChanged);
	} else {
		on(config.content, true, contentChanged);
	}

	const sourcesChanged = (dir: string) => (path: string) => {
		const shown = relative(config.root, join(dir, path));
		if (path.endsWith(".css")) {
			styles.add(shown);
		} else if (CLIENT.test(path)) {
			client.add(shown);
		} else if (CODE.test(path)) {
			code.add(shown);
		}
	};
	for (const dir of [config.theme, ...config.packages.filter(({ isLocal, components }) => isLocal && existsSync(components)).map(({ components }) => components)]) {
		on(dir, true, sourcesChanged(dir));
	}

	const single = new Map<string, () => void>([
		...config.styles.map((style): [string, () => void] => [style, () => styles.add(style)]),
		[config.variables, () => variables.add(config.variables)],
	]);
	if (config.outline?.startsWith("../")) {
		const outline = config.outline;
		single.set(join(config.content, outline), () => content.add(outline));
	}
	let watchesComponents = existsSync(config.components);
	if (watchesComponents) {
		on(config.components, true, sourcesChanged(config.components));
	} else {
		single.set(config.components, () => {
			if (watchesComponents || !existsSync(config.components)) {
				return;
			}
			watchesComponents = true;
			on(config.components, true, sourcesChanged(config.components));
			styles.add(config.components);
			code.add(relative(config.root, config.components));
		});
	}
	const folders = new Set([...single.keys()].map((file) => dirname(file)).filter(existsSync));
	for (const folder of folders) {
		on(folder, false, (name) => single.get(join(folder, basename(name)))?.());
	}

	return () => {
		stops.forEach((stop) => stop());
		for (const changes of [content, code, client, styles, variables]) {
			changes.stop();
		}
	};
}

/** Apart from the rest, because a changed config replaces the site with its followed. */
export function watchConfig(root: string, changed: () => void, follow: Follow, names = CONFIG_FILES): () => void {
	const changes = new ChangedFiles(root, changed);
	const stop = follow(root, false, (name) => names.includes(name) && changes.add(name));
	return () => {
		stop();
		changes.stop();
	};
}

/** Watches the folders of a project one by one, so node_modules and the output are left alone. */
function watchProject(
	root: string,
	rules: { isProject: boolean; ignore: string[] },
	on: (dir: string, recursive: boolean, changed: Changed) => void,
	changed: Changed,
): void {
	const watched = new Set<string>();
	const add = (name: string) => {
		const dir = join(root, name);
		if (watched.has(name) || !isSiteFile(`${name}/index.md`, rules) || !existsSync(dir) || !statSync(dir).isDirectory()) {
			return;
		}
		watched.add(name);
		on(dir, true, (path, event) => changed(`${name}/${path}`, event));
	};
	for (const name of readdirSync(root)) {
		add(name);
	}
	on(root, false, (name, event) => {
		if (!existsSync(join(root, name))) {
			watched.delete(name);
		}
		add(name);
		changed(name, event);
	});
}

/** Watches files that pages take code from. It watches their folders, because many editors replace a file when they save. */
export function watchOutside(content: string, changed: (files: string[]) => void, follow: Follow) {
	const followed = new Map<string, () => void>();
	const pending = new ChangedFiles(content, changed);
	let files = new Set<string>();
	const close = (folder: string) => {
		followed.get(folder)?.();
		followed.delete(folder);
	};
	return {
		follow(paths: string[]) {
			files = new Set(paths);
			const folders = new Set(paths.map((path) => dirname(path)));
			for (const folder of [...followed.keys()].filter((known) => !folders.has(known))) {
				close(folder);
			}
			for (const folder of folders) {
				if (!followed.has(folder) && existsSync(join(content, folder))) {
					const changed = (name: string) => files.has(`${folder}/${name}`) && pending.add(`${folder}/${name}`);
					followed.set(folder, follow(join(content, folder), false, changed, () => close(folder)));
				}
			}
		},
		close() {
			[...followed.keys()].forEach(close);
			pending.stop();
		},
	};
}
