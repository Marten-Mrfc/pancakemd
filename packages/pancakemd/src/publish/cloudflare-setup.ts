import type { ResolvedConfig } from "../config";
import type { CloudflareConfig } from "../types";
import { slug } from "./slug";

/** With `-feedback` behind it, it still fits in a name at Cloudflare. */
const LONGEST_NAME = 54;

/** What `cloudflare` in the config comes down to. */
export interface CloudflareSetup {
	name: string;
	/** Host that the site is put on, such as "docs.example.com". */
	domain?: string;
	/** Paths of what the Worker answers. */
	mcp?: string;
	search?: string;
	feedback?: string;
}

type Reads = Pick<ResolvedConfig, "title" | "site" | "base" | "llms" | "search" | "feedback" | "aiCrawlers">;

export function cloudflareSetup(option: boolean | CloudflareConfig | undefined, { title, site, base, llms, search, feedback, aiCrawlers }: Reads): CloudflareSetup | undefined {
	if (!option) {
		return undefined;
	}
	const given = option === true ? {} : option;
	const isOpen = llms && search !== undefined && aiCrawlers.assistants;
	return {
		name: given.name ?? (slug(title).slice(0, LONGEST_NAME).replace(/-$/, "") || "docs"),
		domain: given.domain && site ? new URL(site).host : undefined,
		mcp: isOpen && given.mcp !== false ? `${base}mcp` : undefined,
		search: isOpen && given.search !== false ? `${base}.well-known/search` : undefined,
		feedback: given.feedback && !feedback ? `${base}_feedback` : undefined,
	};
}
