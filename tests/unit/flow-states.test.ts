import { expect, test } from "bun:test";
import { flowStates } from "../../packages/pancakemd/theme/flow-states";

const li = (text: string, ...items: string[]) => `<li>${text}${items.length ? `\n<ul>\n${items.join("\n")}\n</ul>\n` : ""}</li>`;
const ul = (...items: string[]) => `<ul>\n${items.join("\n")}\n</ul>\n`;

function read(html: string) {
	const warnings: string[] = [];
	return { flow: flowStates(html, (message) => void warnings.push(message)), warnings };
}

test("reads names, facts, notes and moves", () => {
	const { flow, warnings } = read(
		ul(
			li("<strong>Off</strong>: Dark", li("Power: <code>0 W</code>"), li("A note"), li("Press → <strong>On</strong>")),
			li("On: Bright", li("-&gt; Off")),
			li("Done"),
		),
	);
	expect(warnings).toEqual([]);
	expect(flow?.states).toEqual([
		{
			id: "off",
			name: "Off",
			text: "Dark",
			facts: [{ name: "Power", value: "<code>0 W</code>" }],
			notes: ["A note"],
			moves: [{ html: "Press", to: "on", target: "On" }],
		},
		{ id: "on", name: "On", text: "Bright", facts: [], notes: [], moves: [{ html: "", to: "off", target: "Off" }] },
		{ id: "done", name: "Done", text: "", facts: [], notes: [], moves: [] },
	]);
});

test("reports moves to unknown states and double names", () => {
	const { flow, warnings } = read(ul(li("A", li("Go → C")), li("A")));
	expect(warnings).toEqual(['the flow has two states called "A"', '"A" goes to "C", which is not a state of this flow']);
	expect(flow?.states).toHaveLength(1);
	expect(read("<p>x</p>").flow).toBeUndefined();
});

test("a colon in a link or a time is not a fact", () => {
	expect(read(ul(li("A", li("at 10:30"), li('<a href="https://x.example">x</a>')))).flow?.states[0]?.notes).toHaveLength(2);
});
