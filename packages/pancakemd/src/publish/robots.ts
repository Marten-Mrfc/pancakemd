import type { AiCrawlerRules, AiCrawlers } from "../types";

export type CrawlerRules = Required<AiCrawlerRules>;

type Purpose = "training" | "search" | "assistants";

/**
 * Names for `robots.txt`, from the documentation of each company. `__usage_ai-training` stands for all of them: an
 * IETF draft of October 2026 that Anthropic follows, and that Google plans to follow in 2027.
 */
const CRAWLERS: Record<Purpose, string[]> = {
	training: [
		"__usage_ai-training",
		"Amazonbot",
		"anthropic-ai",
		"Applebot-Extended",
		"Bytespider",
		"CCBot",
		"ClaudeBot",
		"Google-Extended",
		"GPTBot",
		"meta-externalagent",
		"MistralAI-Training",
	],
	search: ["Amzn-SearchBot", "Claude-SearchBot", "DuckAssistBot", "meta-webindexer", "MistralAI-Index", "OAI-SearchBot", "PerplexityBot"],
	assistants: ["Amzn-User", "ChatGPT-User", "Claude-User", "Google-Agent", "Google-GeminiNotebook", "meta-externalfetcher", "MistralAI-User", "Perplexity-User"],
};

const SHORT: Record<Extract<AiCrawlers, string>, boolean[]> = { allow: [true, true, true], "no-training": [false, true, true], refuse: [false, false, false] };

export function crawlerRules(given: AiCrawlers = "allow"): CrawlerRules {
	if (typeof given === "object") {
		return { training: true, search: true, assistants: true, bots: {}, ...given };
	}
	const [training = true, search = true, assistants = true] = SHORT[given];
	return { training, search, assistants, bots: {} };
}

/** Names that may not read the site, and those that may although their purpose is refused. */
function sorted({ bots, ...purposes }: CrawlerRules): { refused: string[]; allowed: string[] } {
	const own = new Map(Object.entries(bots).map(([name, isAllowed]) => [name.toLowerCase(), isAllowed]));
	const known = Object.entries(CRAWLERS).flatMap(([purpose, names]) => (purposes[purpose as Purpose] ? [] : names));
	const named = (isAllowed: boolean) => Object.keys(bots).filter((name) => bots[name] === isAllowed);
	return { refused: [...known.filter((name) => !own.has(name.toLowerCase())), ...named(false)], allowed: named(true) };
}

export function refusesCrawlers(rules: CrawlerRules): boolean {
	return sorted(rules).refused.length > 0;
}

const NOTES: Record<Purpose, string> = {
	training: "train models with this site",
	search: "build an index of it to answer from",
	assistants: "read it when someone asks",
};

function note({ bots, ...purposes }: CrawlerRules): string {
	const refused = Object.entries(NOTES).filter(([purpose]) => !purposes[purpose as Purpose]);
	return refused.length === 0 ? "AI crawlers are welcome." : `AI crawlers may not ${refused.map(([, text]) => text).join(", or ")}.`;
}

export function robotsTxt(rules: CrawlerRules, searchEngines: boolean, base: string, site?: string): string {
	const { refused, allowed } = sorted(rules);
	const yes = (value: boolean) => (value ? "yes" : "no");
	const hasSignal = !searchEngines || !rules.training || !rules.search || !rules.assistants;
	const signal = `Content-Signal: search=${yes(searchEngines)}, ai-input=${yes(rules.search || rules.assistants)}, ai-train=${yes(rules.training)}\n`;
	const engines = searchEngines ? "Search engines are welcome." : "Search engines may not list this site. Each page tells them so, which they can only read when they may get it.";
	const group = (names: string[], rule: string) => (names.length > 0 ? [`${names.map((name) => `User-agent: ${name}\n`).join("")}${rule}: /\n`] : []);
	return [
		`# ${engines} ${note(rules)}\n# To change this, set "searchEngines" and "aiCrawlers" in pancakemd.config.ts.\nUser-agent: *\n${hasSignal ? signal : ""}Allow: /\n`,
		...group(refused, "Disallow"),
		...group(allowed, "Allow"),
		...(site && searchEngines ? [`Sitemap: ${site}${base}sitemap.xml\n`] : []),
	].join("\n");
}
