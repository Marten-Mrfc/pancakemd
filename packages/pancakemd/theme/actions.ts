import { type HtmlNode, attribute, parseHtml } from "./html";

export interface Lead {
	/** The links of a paragraph that has nothing but links, as buttons: the first one filled, the others quiet. */
	actions?: string;
	/** A picture, video, code block or a component that shows one. */
	visual?: string;
	/** A terminal block with one command. */
	command?: string;
	/** The field of `::search-field`. */
	search?: string;
	rest: string;
}

const LEAD_NODES = 4;

const VISUAL = new Set(["figure", "picture", "img", "video", "svg", "pre"]);
const VISUAL_COMPONENT = /(?:^| )pc-(?:replay|code-group|compare|hotspots)(?: |$)/;

/** Takes a row of links, one command, a search field and a visual from the start of the content, in any order. */
export function splitLead(html: string): Lead {
	const lead: Lead = { rest: html };
	const nodes = parseHtml(html).slice(0, LEAD_NODES);
	for (const node of nodes) {
		const buttons = lead.actions ? undefined : asButtons(node.tag, node.inner);
		if (buttons) {
			lead.actions = buttons;
		} else if (!lead.command && isCommand(node)) {
			lead.command = node.outer;
		} else if (!lead.search && attribute(node.attributes, "class") === "pc-search-field") {
			lead.search = node.outer;
		} else if (!lead.visual && isVisual(node)) {
			lead.visual = node.tag === "p" ? node.inner : node.outer;
		} else {
			return lead;
		}
		lead.rest = html.slice(node.start + node.outer.length);
	}
	return lead;
}

/** A paragraph with only links becomes a row of buttons, wherever it is among the top-level nodes. */
export function withButtons(html: string): string {
	return parseHtml(html)
		.map((node) => {
			const buttons = asButtons(node.tag, node.inner);
			return buttons ? `<p class="pc-buttons">${buttons}</p>` : node.outer;
		})
		.join("");
}

export function isVisual({ tag, attributes, inner }: HtmlNode): boolean {
	if (tag !== "p") {
		return VISUAL.has(tag) || VISUAL_COMPONENT.test(attribute(attributes, "class") ?? "");
	}
	const nodes = parseHtml(inner);
	const isPair = nodes.length === 2 && inner.includes("pc-only-light") && inner.includes("pc-only-dark");
	return (nodes.length === 1 || isPair) && nodes.every((node) => VISUAL.has(node.tag));
}

function isCommand({ attributes, outer }: HtmlNode): boolean {
	return attribute(attributes, "data-terminal") !== undefined && outer.split('class="pc-line"').length === 2;
}

function asButtons(tag: string, inner: string): string | undefined {
	const links = tag === "p" ? parseHtml(inner) : [];
	if (links.length === 0 || links.some((link) => link.tag !== "a" || /^<img\b/.test(link.inner))) {
		return undefined;
	}
	return links
		.map((link, i) => link.outer.replace("<a", `<a class="pc-button${i > 0 ? " pc-button-quiet" : ""}"`))
		.join(" ");
}
