import { findArrow } from "./arrow";
import { type HtmlNode, parseHtml, plainText, slugify } from "./html";

export interface WizardAnswer {
	html: string;
	text: string;
	path: string;
}

export interface WizardStep {
	/** Slugs of the answers that lead here, joined with dots. Empty for the first question. */
	path: string;
	/** The answers that lead here, as text. */
	trail: string[];
	question: string;
	answers: WizardAnswer[];
	/** What the reader ends up with. Only when there are no answers. */
	result: string;
	/** Fewest and most questions up to a result through this step, with this one. */
	total: [min: number, max: number];
}

export interface WizardTree {
	before: string;
	after: string;
	steps: WizardStep[];
}

type Warn = (message: string, hint?: string) => void;

interface Item {
	label: string;
	hasArrow: boolean;
	follow: string;
	rest: string;
	nested: HtmlNode | undefined;
}

const INLINE = /^(?:|a|abbr|b|bdi|br|button|cite|code|del|em|i|img|ins|kbd|mark|picture|q|s|samp|small|span|strong|sub|sup|svg|time|u|var|wbr)$/;
const EXAMPLE = 'Write "Yes → the next question or the advice"';

/** Reads a nested list as questions and answers, first question first. Undefined when there is no list. */
export function wizardTree(html: string, title: string, warn: Warn): WizardTree | undefined {
	const nodes = parseHtml(html);
	const list = nodes.find((node) => node.tag === "ul" || node.tag === "ol");
	if (!list) {
		return undefined;
	}
	const items = parseItems(list);
	const [first] = items;
	const hasRoot = items.length === 1 && first !== undefined && !first.hasArrow && first.nested !== undefined;
	const answers = hasRoot && first?.nested ? parseItems(first.nested) : items;
	const steps: WizardStep[] = [];
	const question = hasRoot && first ? first.label + first.rest : title;
	if (!plainText(question)) {
		warn("a wizard has no first question", "Give it a title, or put all answers under one list item with the question");
	}
	addQuestion(steps, { path: "", trail: [], question, items: answers }, warn);
	return { before: html.slice(0, list.start), after: html.slice(list.start + list.outer.length), steps };
}

interface Question {
	path: string;
	trail: string[];
	question: string;
	items: Item[];
}

function addQuestion(steps: WizardStep[], { path, trail, question, items }: Question, warn: Warn): [number, number] {
	const step: WizardStep = { path, trail, question, answers: [], result: "", total: [0, 0] };
	steps.push(step);
	const used = new Set<string>();
	const totals = items.map((item, i): [number, number] => {
		const text = plainText(item.label);
		const slug = unique(slugify(text) || String(i + 1), used);
		const next = { path: path ? `${path}.${slug}` : slug, trail: [...trail, text] };
		step.answers.push({ html: item.label.replace(/<\/?a\b[^>]*>/g, ""), text, path: next.path });
		if (item.nested && (leadsOn(item.nested) || (item.hasArrow && isQuestion(item.follow)))) {
			if (!item.hasArrow) {
				warn(`the wizard answer "${text}" has answers below it but no question`, 'Write "Yes → the next question?"');
			}
			const asked = (item.hasArrow ? item.follow : item.label) + item.rest;
			return addQuestion(steps, { ...next, question: asked, items: parseItems(item.nested) }, warn);
		}
		const lead = item.follow ? `<p>${item.follow}</p>` : "";
		const result = lead + item.rest + (item.nested?.outer ?? "");
		if (!result.trim()) {
			warn(`the wizard answer "${text}" leads nowhere`, EXAMPLE);
		} else if (!item.nested && !item.rest.trim() && isQuestion(item.follow)) {
			warn(`the wizard question "${plainText(item.follow)}" has no answers`, "Add them as a nested list");
		}
		const depth = next.trail.length;
		steps.push({ ...next, question: "", answers: [], result: result.trim(), total: [depth, depth] });
		return [depth, depth];
	});
	step.total = [Math.min(...totals.map(([min]) => min)), Math.max(...totals.map(([, max]) => max))];
	return step.total;
}

/** "- Yes → Do this:" may be followed by a plain list, which is advice. A list with an arrow in it holds answers. */
function leadsOn(list: HtmlNode): boolean {
	return parseItems(list).some((item) => item.hasArrow || (item.nested && leadsOn(item.nested)));
}

function isQuestion(html: string): boolean {
	return plainText(html).endsWith("?");
}

function parseItems(list: HtmlNode): Item[] {
	return parseHtml(list.inner)
		.filter((node) => node.tag === "li")
		.map((node) => parseItem(node.inner));
}

function parseItem(html: string): Item {
	const nodes = parseHtml(html);
	const last = nodes.at(-1);
	const nested = last?.tag === "ul" ? last : undefined;
	const content = nested ? html.slice(0, nested.start) : html;
	const [first] = nodes;
	const block = nodes.find((node) => !INLINE.test(node.tag));
	const isLoose = first?.tag === "p";
	const lead = isLoose ? first.inner : content.slice(0, block?.start);
	const rest = isLoose ? content.slice(first.start + first.outer.length) : block && block !== nested ? content.slice(block.start) : "";
	const arrow = findArrow(lead);
	if (!arrow) {
		return { label: lead.trim(), hasArrow: false, follow: "", rest, nested };
	}
	return { label: lead.slice(0, arrow.from).trim(), hasArrow: true, follow: lead.slice(arrow.to).trim(), rest, nested };
}

function unique(slug: string, used: Set<string>): string {
	let name = slug;
	for (let i = 2; used.has(name); i++) {
		name = `${slug}-${i}`;
	}
	used.add(name);
	return name;
}
