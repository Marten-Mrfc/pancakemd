import type { ResolvedConfig } from "../config";
import { serverCard } from "./cloudflare";
import { slug } from "./slug";

/** At the root of the site, because a site in a folder has no `/.well-known/` of its own. Pages link to it. */
export const CATALOG = "ard.json";
/** Where agents look at the root of a domain: the name in the draft, and the one before it, which Lighthouse reads too. */
const WELL_KNOWN = [".well-known/ard.json", ".well-known/ai-catalog.json"];

/** The list of skills by the Agent Skills standard. */
const SKILLS = ".well-known/agent-skills/index.json";
/** Where some look for an MCP server without reading the catalog. */
const SERVER_CARD = ".well-known/mcp/server-card.json";

export function hasCatalog({ agentCatalog, site, llms }: Pick<ResolvedConfig, "agentCatalog" | "site" | "llms">): boolean {
	return agentCatalog && site !== undefined && llms;
}

/** Tells AI agents and their registries what is here, by the draft of Agentic Resource Discovery: a skill that says how to use these docs. */
export function catalogFiles(config: ResolvedConfig): [string, string][] {
	const { site, base, title, description, cloudflare } = config;
	if (!site || !hasCatalog(config)) {
		return [];
	}
	const { hostname } = new URL(site);
	const name = `${slug(title) || slug(hostname)}-docs`.replace(/(?:-docs)+$/, "-docs");
	const path = `agent-skills/${name}/SKILL.md`;
	const about = `Look things up in the documentation of ${title}${description ? `: ${oneLine(description)}` : ""}`;
	const card = serverCard(config);
	const catalog = JSON.stringify(
		{
			specVersion: "1.0",
			host: { displayName: title },
			entries: [
				{
					identifier: `urn:air:${hostname}:${name}:skill`,
					displayName: `${title} documentation`,
					type: "application/agent-skills+md",
					url: `${site}${base}${path}`,
					description: about,
					representativeQueries: [`How do I use ${title}?`, `What does the documentation of ${title} say about this?`, `Which options does ${title} have?`],
				},
				...(card
					? [
							{
								identifier: `urn:air:${hostname}:mcp:docs`,
								displayName: `Search and read the documentation of ${title}`,
								type: "application/mcp-server-card+json",
								url: `${site}${cloudflare?.mcp}/server-card`,
							},
						]
					: []),
			],
		},
		null,
		"\t",
	);
	const text = skill(config, name, about);
	const files: [string, string][] = [[CATALOG, `${catalog}\n`], [path, text]];
	if (base !== "/") {
		return files;
	}
	return [
		...files,
		...WELL_KNOWN.map((place): [string, string] => [place, `${catalog}\n`]),
		[SKILLS, skillIndex(name, about, `/${path}`, text)],
		...(card ? [[SERVER_CARD, `${JSON.stringify(card, null, "\t")}\n`] as [string, string]] : []),
	];
}

function skillIndex(name: string, description: string, url: string, text: string): string {
	const digest = `sha256:${new Bun.CryptoHasher("sha256").update(text).digest("hex")}`;
	const list = { $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json", skills: [{ name, type: "skill-md", description, url, digest }] };
	return `${JSON.stringify(list, null, "\t")}\n`;
}

function skill({ site, base, title, search, cloudflare }: ResolvedConfig, name: string, about: string): string {
	const home = `${site}${base}`;
	const online = [
		...(cloudflare?.search ? [`\`${site}${cloudflare.search}?q=your+question\` returns the sections that answer a question, as Markdown.\n`] : []),
		...(cloudflare?.mcp ? [`\`${site}${cloudflare.mcp}\` is an MCP server that searches these docs and reads single sections.\n`] : []),
	];
	const local = `\`npx -y pancakemd mcp ${home}\` is an MCP server that searches these docs and reads single sections.
`;
	const tools = `\n## With tools\n\n${cloudflare?.mcp ? online.join("\n") : [...online, local].join("\n")}`;
	return `---
name: ${name}
description: ${JSON.stringify(`${about}. Use it for questions about ${title}, and before writing code or settings for it.`)}
---

# ${title} documentation

1. Read ${home}llms.txt, which lists all pages with a line about each.
2. Read the pages you need. The links in that list lead to their Markdown.
3. Answer from what those pages say. In links for people, leave out \`.md\` and end with a slash.

${home}llms-full.txt has the text of the whole site. It can be large, so prefer single pages.
${search ? tools : ""}`;
}

function oneLine(text: string): string {
	return text.replace(/\s+/g, " ").trim().replace(/\.$/, "");
}
