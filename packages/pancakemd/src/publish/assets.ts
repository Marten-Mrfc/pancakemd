import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import type { ResolvedConfig } from "../config";
import { assetFile } from "../content";
import { isDataFile } from "../data";
import type { NativeEngine } from "../native";
import type { OutFolder } from "../out-folder";
import type { Diagnostic } from "../types";
import { PACKAGE_CONFIG } from "../package-config";
import { PUBLIC } from "./names";

/** Added to our own rules in root-files.ts. */
const MERGED = new Set(["_headers", "_redirects"]);
/** Published under other names by icons.ts. */
const ICONS = new Set(["icon.svg", "icon.png"]);
const LARGE = 5 * 1024 * 1024;
const CODE = /\.(?:tsx?|jsx?|css|json)$/;

export interface CopiedAssets {
	files: number;
	bytes: number;
	/** Files in the content folder that nothing mentions, so they were left out. */
	unused: string[];
	problems: Diagnostic[];
}

/** Copies the files that pages, components or translations (`alsoUsed`) mention, and everything in `public/`, which goes to the root of the site. */
export async function copyAssets(config: ResolvedConfig, engine: NativeEngine, out: OutFolder, alsoUsed: string[] = []): Promise<CopiedAssets> {
	const elsewhere = new Set(alsoUsed);
	const left = notInCode(config, engine.unusedAssets().filter((asset) => !elsewhere.has(asset)));
	const unused = left.filter((asset) => !ICONS.has(asset) && !isDataFile(asset));
	const skip = new Set(left);
	const assets = engine.assets().filter((asset) => !skip.has(asset));
	const names = new Set(assets);
	const report: CopiedAssets = { files: assets.length, bytes: 0, unused, problems: [] };
	const warn = (code: string, file: string, message: string) => report.problems.push({ level: "warning", code, file, message });
	await Promise.all(
		assets.map(async (asset) => {
			const isPublic = asset.startsWith(PUBLIC);
			const path = isPublic ? asset.slice(PUBLIC.length) : asset;
			const file = assetFile(config, asset);
			const { size } = statSync(file);
			report.bytes += size;
			if (size > LARGE) {
				warn("asset/large", asset, `is ${(size / 1024 / 1024).toFixed(1)} MB, which is slow for readers`);
			}
			if (isPublic && MERGED.has(path)) {
				return;
			}
			if (isPublic && names.has(path)) {
				warn("asset/same-address", asset, `is not published, because ${path} has the same address`);
				return;
			}
			await out.copy(join(config.out, path), file);
		}),
	);
	return report;
}

/** Components, styles and the config can use a file too. A file name in one of them is enough to publish it. */
function notInCode(config: ResolvedConfig, assets: string[]): string[] {
	if (assets.length === 0) {
		return assets;
	}
	const folders = [config.components, ...config.packages.map(({ components }) => components)].filter((dir) => existsSync(dir));
	const inComponents = folders.flatMap((dir) =>
		readdirSync(dir, { recursive: true, encoding: "utf8" })
			.filter((file) => CODE.test(file) && !file.includes("node_modules"))
			.map((file) => join(dir, file)),
	);
	const own = [...(config.file ? [config.file] : []), ...config.packages.map(({ folder }) => join(folder, PACKAGE_CONFIG))];
	const data = assets.filter(isDataFile).map((file) => join(config.content, file));
	const code = [...inComponents, ...config.styles, ...own, ...data]
		.filter((file) => existsSync(file) && statSync(file).isFile())
		.map((file) => readFileSync(file, "utf8"));
	return assets.filter((asset) => !code.some((text) => text.includes(basename(asset))));
}
