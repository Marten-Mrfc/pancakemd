import { escape } from "../jsx-runtime";
import type { NativeEngine } from "../native";
import { en } from "../i18n/en";
import type { ResolvedLanguage } from "../i18n/languages";
import { translator } from "../i18n/text";
import type { Diagnostic } from "../types";

export interface Redirect {
	/** Old address without the base path, such as "/old/". */
	from: string;
	/** New address, with the base path, or on another site. */
	to: string;
	/** Language of the page, for hosts that show a page before they redirect. */
	language?: ResolvedLanguage;
}

const ABSOLUTE = /^https?:\/\//;

/** Old addresses from `redirectFrom` in pages and `redirects` in the config. */
export function readRedirects(
	engine: NativeEngine,
	base: string,
	configured: Record<string, string>,
	configFile?: string,
): { redirects: Redirect[]; problems: Diagnostic[] } {
	const routes = new Set(engine.routes());
	const found = new Map<string, Redirect>();
	const problems: Diagnostic[] = [];
	const warn = (file: string | undefined, near: string, message: string, hint?: string) => {
		problems.push({ level: "warning", code: "redirect/ignored", file, near, message, hint });
	};
	const add = (from: string, to: string, file?: string) => {
		const route = routeOf(from);
		if (!route) {
			warn(file, from, `cannot redirect from "${from}"`, "Write the old address as a path, such as /old-name/");
			return;
		}
		if (routes.has(route)) {
			warn(file, from, `does not redirect ${route}, because there is a page with that address`);
			return;
		}
		const other = found.get(route);
		if (other && other.to !== to) {
			warn(file, from, `${route} already redirects to ${other.to}`);
			return;
		}
		found.set(route, { from: route, to });
	};
	for (const { from, to, source } of JSON.parse(engine.redirects()) as { from: string; to: string; source: string }[]) {
		add(from, `${base}${to.slice(1)}`, source);
	}
	for (const [from, target] of Object.entries(configured)) {
		if (ABSOLUTE.test(target)) {
			add(from, target, configFile);
			continue;
		}
		const [path = "", hash] = target.split("#");
		const route = routeOf(path);
		if (!route || !routes.has(route)) {
			warn(configFile, from, `redirects ${from} to ${target}, but there is no such page`);
			continue;
		}
		add(from, `${base}${route.slice(1)}${hash ? `#${hash}` : ""}`, configFile);
	}
	return { redirects: [...found.values()], problems };
}

/** A page for hosts that cannot redirect by themselves. It keeps the heading that the link pointed at. */
export function redirectPage({ to, language }: Pick<Redirect, "to" | "language">, origin?: string): string {
	const t = translator(language?.text ?? en, language?.code ?? "en");
	const target = escape(to);
	const canonical = ABSOLUTE.test(to) ? to : origin && `${origin}${to}`;
	return [
		"<!doctype html>",
		`<html lang="${escape(language?.code ?? "en")}" dir="${language?.dir ?? "ltr"}"><head><meta charset="utf-8"><title>${escape(t("moved"))}</title>`,
		'<meta name="robots" content="noindex">',
		canonical ? `<link rel="canonical" href="${escape(canonical)}">` : "",
		`<script>location.replace(${JSON.stringify(to).replaceAll("<", "\\u003c")}+${to.includes("#") ? '""' : "location.hash"})</script>`,
		`<meta http-equiv="refresh" content="0;url=${target}"></head>`,
		`<body><p>${escape(t("moved.text")).replace("{page}", () => `<a href="${target}">${target}</a>`)}</p></body></html>\n`,
	].join("");
}

function routeOf(path: string): string | undefined {
	const clean = path.trim().replace(/\/index\.html?$|\.html?$|\.mdx?$/, "");
	if (!clean || /[\s?#:]|\.\./.test(clean)) {
		return undefined;
	}
	return `/${clean.replace(/^\/+|\/+$/g, "")}/`.replace("//", "/");
}
