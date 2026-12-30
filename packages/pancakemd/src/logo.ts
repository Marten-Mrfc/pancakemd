import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import type { ResolvedConfig } from "./config";
import type { ImageSize, Logo } from "./types";

/** Up to this size a logo costs less inside the page than as a request of its own. */
const INSIDE_BYTES = 1500;
const PNG_WIDTH = 16;
const PNG_HEIGHT = 20;

/** The file of a logo with this address, when it is in the content folder or comes from a package. */
export function logoFile(config: ResolvedConfig, address: string | undefined): string | undefined {
	const path = address?.startsWith(config.base) ? address.slice(config.base.length) : undefined;
	const shared = path && config.packageFiles.get(path);
	if (shared) {
		return shared;
	}
	return path ? [join(config.content, path), join(config.content, "public", path)].find(existsSync) : undefined;
}

/** The logo with its measurements, so that the header does not move when it arrives. */
export function measuredLogo(config: ResolvedConfig, dev: boolean): Logo | undefined {
	const { logo } = config;
	if (!logo) {
		return undefined;
	}
	const files = { light: logoFile(config, logo.light), dark: logoFile(config, logo.dark) };
	const sizes = { light: sizeOf(files.light), dark: sizeOf(files.dark) };
	const inside = dev ? {} : { light: dataAddress(files.light) ?? logo.light, dark: dataAddress(files.dark) ?? logo.dark };
	return { ...logo, ...inside, sizes };
}

/** A small drawing as an address that needs no request. */
function dataAddress(file: string | undefined): string | undefined {
	if (!file || extname(file).toLowerCase() !== ".svg" || statSync(file).size > INSIDE_BYTES) {
		return undefined;
	}
	const text = readFileSync(file, "utf8").trim().replace(/\s*\n\s*/g, " ").replaceAll('"', "'");
	return `data:image/svg+xml,${text.replace(/[ %#<>&{}|\\^`]|[^\x20-\x7e]+/g, encodeURIComponent)}`;
}

export function sizeOf(file: string | undefined): ImageSize | undefined {
	const type = file && extname(file).toLowerCase();
	if (type === ".svg") {
		return svgSize(readFileSync(file as string, "utf8"));
	}
	if (type === ".png") {
		const bytes = readFileSync(file as string);
		return bytes.length > PNG_HEIGHT + 4 ? { width: bytes.readUInt32BE(PNG_WIDTH), height: bytes.readUInt32BE(PNG_HEIGHT) } : undefined;
	}
	return undefined;
}

export function svgSize(svg: string): ImageSize | undefined {
	const tag = /<svg\b[^>]*>/.exec(svg)?.[0] ?? "";
	const side = (name: string) => Number(new RegExp(`\\s${name}=["']([\\d.]+)(?:px)?["']`).exec(tag)?.[1]);
	const box = /\sviewBox=["']([^"']+)["']/.exec(tag)?.[1]?.trim().split(/[\s,]+/).map(Number) ?? [];
	const [width, height] = side("width") && side("height") ? [side("width"), side("height")] : [box[2], box[3]];
	return width && height ? { width, height } : undefined;
}
