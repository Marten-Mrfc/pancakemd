import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PORT = 4610;
export const BASE_URL = `http://localhost:${PORT}/`;
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const KITCHEN_SINK = join(ROOT, "examples/kitchen-sink");
export const WIDTHS = [320, 768, 1280];
export const SCHEMES = ["light", "dark"] as const;

export const DOCS = join(ROOT, "docs");
export const DOCS_PORT = 4611;
export const DOCS_URL = `http://localhost:${DOCS_PORT}/`;

/** Pages made from content/lamp-api/openapi.yaml. */
const API_PAGES = ["", "objects/", "lamps/", "lamps/list-lamps/", "lamps/create-lamp/", "lamps/delete-lamp/", "lamps/upload-photo/", "webhooks/a-lamp-failed/"];

export function kitchenSinkRoutes(): string[] {
	return [...routes(KITCHEN_SINK), ...API_PAGES.map((page) => `/lamp-api/${page}`)];
}

export function docsRoutes(): string[] {
	return routes(DOCS);
}

function routes(site: string): string[] {
	const files = readdirSync(join(site, "content"), { recursive: true, encoding: "utf8" });
	return files
		.map((file) => file.replaceAll("\\", "/"))
		.filter((file) => /\.(mdx?|ipynb)$/.test(file) && !/(^|\/)_/.test(file))
		.map((file) => `/${file.replace(/\.(mdx?|ipynb)$/, "").replace(/(^|\/)index$/, "").replace(/(^|\/)\d{1,3}[-_]/g, "$1")}/`.replace("//", "/"))
		.sort();
}
