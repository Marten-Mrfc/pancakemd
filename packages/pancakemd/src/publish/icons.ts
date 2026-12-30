import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { cacheFolder } from "../cache-folder";
import type { ResolvedConfig } from "../config";
import { loadSharp } from "../images";
import { escape } from "../jsx-runtime";
import { VERSION } from "../log";
import { logoFile, sizeOf } from "../logo";
import { drawIcon, iconFromPicture } from "../native";
import type { SiteIcon } from "../types";
import { accentOf, isLight } from "./theme-color";
import { hashedName } from "./names";
import { FONTS } from "./social";

export interface IconSet {
	links: SiteIcon[];
	/** Path in the published folder, and what goes in it. */
	files: Map<string, string | Uint8Array<ArrayBuffer>>;
}

const NAMES = ["public/favicon.svg", "public/icon.svg", "icon.svg", "public/favicon.png", "public/icon.png", "icon.png"];
const TYPES: Record<string, string> = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
/** A wide logo is unreadable at 16 pixels. */
const WIDEST = 1.5;
const TOUCH_SIZE = 180;
const ICO_SIZE = 32;

/** Icons from `icon.svg` or `icon.png` in the content folder, else the logo, else the first letter of the site name. */
export async function siteIcons(config: ResolvedConfig, styles: string, dev: boolean): Promise<IconSet> {
	const at = (path: string) => `${config.base}${path}`;
	const own = NAMES.map((name) => join(config.content, name)).find(existsSync);
	const hasOwnIco = existsSync(join(config.content, "public/favicon.ico"));
	if (!own && hasOwnIco) {
		return { links: [{ rel: "icon", href: at("favicon.ico") }], files: new Map() };
	}
	const file = own ?? iconFromLogo(config);
	const source = file && new Uint8Array(await Bun.file(file).arrayBuffer());
	if (!file || !source || (!own && (await isWide(config.root, file, source, dev)))) {
		return letterIcon(config, styles);
	}
	const extension = extname(file).toLowerCase();
	const path = hashedName("icon", extension, source);
	const set: IconSet = { links: [{ rel: "icon", href: at(path), type: TYPES[extension] }], files: new Map([[path, source]]) };
	if (dev) {
		return set;
	}
	const cache = join(cacheFolder(config.root), "icons");
	const png = async (size: number, padding: number, isWhite: boolean) => {
		const cached = join(cache, `${Bun.hash(source).toString(36)}-${size}-${padding}-${VERSION}.png`);
		if (existsSync(cached)) {
			return new Uint8Array(await Bun.file(cached).arrayBuffer());
		}
		const svg = extension === ".svg" ? new TextDecoder().decode(source) : undefined;
		const own = svg === undefined ? iconFromPicture(file, size, padding, isWhite) : drawIcon(svg, size, padding, isWhite);
		const drawn = own ?? (await sharpPng(config.root, source, size, padding, isWhite)) ?? (svg && drawIcon(svg, size, padding, isWhite, FONTS));
		if (drawn) {
			await Bun.write(cached, drawn);
		}
		return drawn;
	};
	const touch = await png(TOUCH_SIZE, 20, true);
	const small = hasOwnIco ? undefined : await png(ICO_SIZE, 0, false);
	if (touch) {
		const touchPath = hashedName("touch-icon", ".png", touch);
		set.files.set(touchPath, touch);
		set.links.push({ rel: "apple-touch-icon", href: at(touchPath) });
	}
	if (small) {
		set.files.set("favicon.ico", ico(small));
	}
	return set;
}

/** For drawings with styles, and rare pictures. Loading sharp takes longer than building a small site. */
async function sharpPng(root: string, source: Uint8Array, size: number, padding: number, isWhite: boolean): Promise<Uint8Array<ArrayBuffer> | undefined> {
	const sharp = await loadSharp(root);
	if (!sharp) {
		return undefined;
	}
	const inner = size - padding * 2;
	const nothing = { r: 0, g: 0, b: 0, alpha: 0 };
	const image = await sharp(source, { density: 300 }).resize(inner, inner, { fit: "contain", background: nothing }).png().toBuffer();
	const canvas = { width: size, height: size, channels: 4, background: isWhite ? "#ffffff" : nothing } as const;
	return new Uint8Array(await sharp({ create: canvas }).composite([{ input: image }]).png().toBuffer());
}

function iconFromLogo(config: ResolvedConfig): string | undefined {
	const file = logoFile(config, config.logo?.light);
	return file && TYPES[extname(file).toLowerCase()] ? file : undefined;
}

async function isWide(root: string, file: string, source: Uint8Array, dev: boolean): Promise<boolean> {
	const { width = 1, height = 1 } = sizeOf(file) ?? (await (dev ? undefined : await loadSharp(root))?.(source).metadata()) ?? {};
	return width / height > WIDEST;
}

function letterIcon(config: ResolvedConfig, styles: string): IconSet {
	const letter = [...config.title.trim()][0]?.toUpperCase() ?? "D";
	const accent = accentOf(styles).light;
	const svg = [
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">',
		`<rect width="32" height="32" rx="3" fill="${escape(accent)}"/>`,
		`<text x="16" y="16.5" fill="${isLight(accent) ? "#000" : "#fff"}" font-family="system-ui,sans-serif" font-size="20" font-weight="700" text-anchor="middle" dominant-baseline="central">${escape(letter)}</text>`,
		"</svg>",
	].join("");
	const path = hashedName("icon", ".svg", svg);
	return { links: [{ rel: "icon", href: `${config.base}${path}`, type: TYPES[".svg"] }], files: new Map([[path, svg]]) };
}

/** An .ico file with one PNG in it, for programs that only ask for /favicon.ico. */
function ico(png: Uint8Array): Uint8Array<ArrayBuffer> {
	const header = 22;
	const out = new Uint8Array(header + png.length);
	const view = new DataView(out.buffer);
	view.setUint16(2, 1, true);
	view.setUint16(4, 1, true);
	out[6] = ICO_SIZE;
	out[7] = ICO_SIZE;
	view.setUint16(10, 1, true);
	view.setUint16(12, 32, true);
	view.setUint32(14, png.length, true);
	view.setUint32(18, header, true);
	out.set(png, header);
	return out;
}
