import type { ResolvedConfig } from "../config";

/** At the root of the site, because a site in a folder has no `/.well-known/` of its own. Pages link to it. */
export const CATALOG = "ard.json";
/** Where agents look at the root of a domain: the name in the draft, and the one before it, which Lighthouse reads too. */
const WELL_KNOWN = [".well-known/ard.json", ".well-known/ai-catalog.json"];

export function hasCatalog({ agentCatalog, site, llms }: Pick<ResolvedConfig, "agentCatalog" | "site" | "llms">): boolean {
	return agentCatalog && site !== undefined && llms;
}

/** Tells AI agents and their registries what is here, by the draft of Agentic Resource Discovery: a skill that says how to use these docs. */
export function catalogFiles(config: ResolvedConfig): [string, string][] {
	const { site, base, title, description } = config;
	if (!site || !hasCatalog(config)) {
		return [];
	}
	const { hostname } = new URL(site);
	const name = `${slug(title) || slug(hostname)}-docs`.replace(/(?:-docs)+$/, "-docs");
	const path = `agent-skills/${name}/SKILL.md`;
	const about = `Look things up in the documentation of ${title}${description ? `: ${oneLine(description)}` : ""}`;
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
			],
		},
		null,
		"\t",
	);
	const places = base === "/" ? [CATALOG, ...WELL_KNOWN] : [CATALOG];
	return [...places.map((place): [string, string] => [place, `${catalog}\n`]), [path, skill(config, name, about)]];
}

function skill({ site, base, title, search }: ResolvedConfig, name: string, about: string): string {
	const home = `${site}${base}`;
	const tools = `
## With tools

\`npx -y pancakemd mcp ${home}\` is an MCP server that searches these docs and reads single sections.
`;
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

function slug(text: string): string {
	return text
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^a-z\d]+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 50);
}

function oneLine(text: string): string {
	return text.replace(/\s+/g, " ").trim().replace(/\.$/, "");
}
