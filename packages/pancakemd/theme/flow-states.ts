import { findArrow } from "./arrow";
import { parseHtml, plainText, slugify } from "./html";
import { parseList } from "./list";

export interface FlowMove {
	/** Empty when the list only gives the state. */
	html: string;
	/** Id of the state it leads to. */
	to: string;
	target: string;
}

export interface FlowState {
	id: string;
	name: string;
	/** What stands behind the name. */
	text: string;
	facts: { name: string; value: string }[];
	notes: string[];
	moves: FlowMove[];
}

export interface Flow {
	before: string;
	after: string;
	states: FlowState[];
}

type Warn = (message: string, hint?: string) => void;

/** Reads a nested list as states. Below a state, "Label → State" is a move, "Name: value" a fact and anything else a note. */
export function flowStates(html: string, warn: Warn): Flow | undefined {
	const list = parseList(html);
	if (!list) {
		return undefined;
	}
	const states: FlowState[] = [];
	const wanted: { from: FlowState; label: string; target: string }[] = [];
	for (const item of list.items) {
		const { name, rest } = splitName(item.html) ?? { name: item.html, rest: "" };
		const state: FlowState = { id: slugify(plainText(name)) || String(states.length + 1), name, text: rest, facts: [], notes: [], moves: [] };
		if (states.some((other) => other.id === state.id)) {
			warn(`the flow has two states called "${plainText(name)}"`, "Only the first one can be reached. Give the other one its own name");
			continue;
		}
		states.push(state);
		for (const { html: detail } of item.items) {
			const arrow = findArrow(detail);
			if (arrow) {
				wanted.push({ from: state, label: detail.slice(0, arrow.from).trim(), target: detail.slice(arrow.to).trim() });
				continue;
			}
			const fact = splitName(detail);
			if (fact) {
				state.facts.push({ name: fact.name, value: fact.rest });
				continue;
			}
			state.notes.push(detail);
		}
	}
	for (const { from, label, target } of wanted) {
		const goal = states.find((state) => state.id === slugify(plainText(target)));
		if (!goal) {
			const names = states.map((state) => plainText(state.name)).join(", ");
			warn(`"${plainText(from.name)}" goes to "${plainText(target)}", which is not a state of this flow`, `Use one of ${names}`);
			continue;
		}
		from.moves.push({ html: withoutLinks(label), to: goal.id, target: withoutLinks(goal.name) });
	}
	return { before: list.before, after: list.after, states };
}

/** Splits "**Name** text", "**Name**: text" and "Name: text". */
function splitName(html: string): { name: string; rest: string } | undefined {
	const [first] = parseHtml(html);
	if (first?.tag === "strong") {
		return { name: first.inner, rest: html.slice(first.outer.length).replace(/^\s*[:.]?\s*/, "") };
	}
	for (const node of parseHtml(html)) {
		const at = node.tag ? -1 : node.outer.search(/:\s/);
		if (at >= 0) {
			return { name: html.slice(0, node.start + at).trim(), rest: html.slice(node.start + at + 1).trim() };
		}
	}
	return undefined;
}

function withoutLinks(html: string): string {
	return html.replace(/<\/?a\b[^>]*>/g, "");
}
