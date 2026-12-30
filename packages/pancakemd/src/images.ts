import { existsSync, mkdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { cacheFolder } from "./cache-folder";
import type { ResolvedConfig } from "./config";
import { assetFile } from "./content";
import { type ImageInfo, convertPictures } from "./native";
import type { OutFolder } from "./out-folder";
import { CODE } from "./package-dir";
import { PUBLIC } from "./publish/names";

type Sharp = typeof import("sharp").default;

export interface ImageReport {
	images: number;
	variants: number;
	encoded: number;
	warnings: string[];
}

const QUALITY = 80;
/** As in `crates/core/src/convert.rs`. */
const EFFORT = 2;

/** Pictures that a warning names. */
const NAMED = 3;

/** Cameras write down how to turn the picture. The size of a photo in the page is the one after that. */
const PHOTO = /\.jpe?g$/i;

/** Only sites with rare pictures need it, so they install it themselves. */
export async function loadSharp(root: string): Promise<Sharp | undefined> {
	for (const folder of [join(root, "/"), CODE]) {
		try {
			return (await import(Bun.resolveSync("sharp", folder))).default;
		} catch {
			// Not there, or not for this system.
		}
	}
	return undefined;
}

export function variantPath({ source, hash }: ImageInfo, width: number): string {
	return `_pancakemd/img/${source.replaceAll(".", "-")}-${width}.${hash}.webp`;
}

export async function buildImages(config: ResolvedConfig, images: ImageInfo[], out: OutFolder): Promise<ImageReport> {
	const cache = join(cacheFolder(config.root), "img");
	mkdirSync(cache, { recursive: true });
	const report: ImageReport = { images: images.length, variants: 0, encoded: 0, warnings: [] };
	const cachedFile = ({ hash }: ImageInfo, width: number) => join(cache, `${hash}-${width}-q${QUALITY}-${EFFORT}.webp`);
	const jobs = images.flatMap((image) => image.widths.map((width) => ({ image, width, cached: cachedFile(image, width) })));
	report.variants = jobs.length;
	const fileOf = (source: string) => {
		const file = assetFile(config, source);
		return existsSync(file) ? file : join(config.content, PUBLIC, source);
	};
	const missing = Map.groupBy(jobs.filter(({ cached }) => !existsSync(cached)), ({ image }) => image);
	const isMade = await convertPictures([...missing].map(([{ source }, versions]) => ({
		file: fileOf(source),
		quality: QUALITY,
		versions: versions.map(({ width, cached }) => [width, cached]),
	})));
	report.encoded = [...missing.values()].reduce((sum, versions, i) => sum + (isMade[i] ? versions.length : 0), 0);
	// The engine leaves rare kinds, such as photos in the colours of print. Loading sharp takes longer than building a small site.
	const isDone = isMade.every(Boolean);
	const sharp = isDone ? undefined : await loadSharp(config.root);
	if (!isDone && !sharp) {
		const left = [...missing.keys()].filter((_, i) => !isMade[i]).map(({ source }) => source);
		const names = `${left.slice(0, NAMED).join(", ")}${left.length > NAMED ? ` and ${left.length - NAMED} more` : ""}`;
		report.warnings.push(`${names}: PancakeMD cannot make smaller versions of ${left.length === 1 ? "this picture" : "these pictures"}, so readers get the original. Save as PNG, JPEG in RGB or WebP, or add sharp to the site: npm install sharp`);
	}
	await parallel(jobs, availableParallelism(), async ({ image, width, cached }) => {
		const input = fileOf(image.source);
		const target = join(config.out, variantPath(image, width));
		try {
			if (!existsSync(cached)) {
				if (!sharp) {
					throw new Error("sharp is not installed");
				}
				const picture = PHOTO.test(input) ? sharp(input).autoOrient() : sharp(input);
				await picture.resize({ width, withoutEnlargement: true }).webp({ quality: QUALITY, effort: EFFORT }).toFile(cached);
				report.encoded++;
			}
			await out.copy(target, cached);
		} catch (error) {
			if (sharp) {
				report.warnings.push(`${image.source}: cannot create ${width}w WebP, using the original (${(error as Error).message})`);
			}
			await out.copy(target, input);
		}
	});
	return report;
}

async function parallel<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
	let next = 0;
	const run = async () => {
		while (next < items.length) {
			const item = items[next++] as T;
			await work(item);
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}
