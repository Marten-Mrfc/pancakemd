import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../config";
import { banner, color, plural, success } from "../log";
import { MissingBuildError } from "../paths";
import { indexNowKey } from "../publish/index-now";

/** Passes what it gets on to all search engines that take part, such as Bing, Yandex, Naver and Seznam. */
const SERVICE = "https://api.indexnow.org/indexnow";
/** The most addresses in one request. */
const MOST = 10_000;
const DAY = 86_400_000;
const TIMEOUT = 20_000;
const ENTRY = /<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g;

export interface IndexNowOptions {
	/** Pages that changed in this many days. */
	days: number;
	all: boolean;
	site?: string;
	base?: string;
	/** Only for tests. */
	service?: string;
}

/** Tells search engines which pages of the published site changed. */
export async function indexNow(root: string, { days, all, site, base, service = SERVICE }: IndexNowOptions): Promise<number> {
	const config = await loadConfig(root, { site, base });
	if (!config.indexNow || !config.site || !config.searchEngines) {
		throw new Error('This needs indexNow: true and "site" in the config, and searchEngines that is not false. Then build and publish the site once');
	}
	const map = join(config.out, "sitemap.xml");
	if (!existsSync(map)) {
		throw new MissingBuildError(config.out);
	}
	const home = `${config.site}${config.base}`;
	const urlList = changedPages(readFileSync(map, "utf8"), all ? undefined : Date.now() - days * DAY);
	banner("indexnow");
	if (urlList.length === 0) {
		success(`No page changed in the last ${plural(days, "day")}, so there is nothing to send\n`);
		return 0;
	}
	const key = indexNowKey(config);
	const keyLocation = `${home}${key}.txt`;
	const published = await fetch(keyLocation, { signal: AbortSignal.timeout(TIMEOUT) });
	if (!published.ok || (await published.text()).trim() !== key) {
		throw new Error(`${keyLocation} is not published yet. Publish the site first, then run this again`);
	}
	for (let i = 0; i < urlList.length; i += MOST) {
		const body = JSON.stringify({ host: new URL(home).host, key, keyLocation, urlList: urlList.slice(i, i + MOST) });
		const answer = await fetch(service, { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body, signal: AbortSignal.timeout(TIMEOUT) });
		if (!answer.ok) {
			throw new Error(`The search engines did not take the list: ${answer.status} ${(await answer.text()).slice(0, 200)}`.trim());
		}
	}
	success(`Told search engines about ${color.bold(plural(urlList.length, "page"))}\n`);
	return urlList.length;
}

/** A page without a date can have changed, so it counts. */
export function changedPages(sitemap: string, since?: number): string[] {
	return Array.from(sitemap.matchAll(ENTRY), ([, address = "", date]) => ({ address: unescape(address), date }))
		.filter(({ date }) => since === undefined || !date || Date.parse(date) >= since)
		.map(({ address }) => address);
}

function unescape(text: string): string {
	return text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&");
}
