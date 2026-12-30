export const ASSET_PREFIX = "_pancakemd";

/** Folder for files with a hash of their content in the name, which never change. */
export const HASHED = `${ASSET_PREFIX}/assets`;

/** Stylesheets of dev: what comes with the theme, and what the user and packages add. */
export const DEV_STYLES = { theme: `${ASSET_PREFIX}/style.css`, own: `${ASSET_PREFIX}/own.css` };

/** Folder for smaller versions of images, which have a hash in their name too. */
export const IMAGES = `${ASSET_PREFIX}/img`;

/** Folder in the content folder whose files are published at the root of the site, as they are. */
export const PUBLIC = "public/";

function hash(content: string | Uint8Array): string {
	return Bun.hash(content).toString(36).slice(0, 8);
}

/** A name that changes with the content, so that browsers may keep the file forever. */
export function hashedName(name: string, extension: string, content: string | Uint8Array): string {
	return `${HASHED}/${name}.${hash(content)}${extension}`;
}

/** For the scripts and the styles of single components. Scripts import each other by name, so the hash is in the name of the folder. */
export function pageFileFolder(files: { name: string; code: string }[]): string {
	return `${HASHED}/parts-${hash(files.map(({ name, code }) => `${name}\n${code}`).join("\n"))}`;
}
