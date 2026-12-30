import { expect, test } from "bun:test";
import { wizardTree } from "../../packages/pancakemd/theme/wizard-tree";

const li = (text: string, ...items: string[]) => `<li>${text}${items.length ? `\n<ul>\n${items.join("\n")}\n</ul>\n` : ""}</li>`;
const ul = (...items: string[]) => `<ul>\n${items.join("\n")}\n</ul>\n`;

function read(html: string, title = "") {
	const warnings: string[] = [];
	const tree = wizardTree(html, title, (message) => void warnings.push(message));
	return { warnings, tree, steps: Object.fromEntries((tree?.steps ?? []).map((step) => [step.path, step])) };
}

test("a single top item is the first question", () => {
	const { steps, warnings } = read(ul(li("Text?", li("Yes → Options?", li("Yes → <b>A</b>"), li("No → B")), li("No → C"))), "Title");
	expect(Object.keys(steps)).toEqual(["", "yes", "yes.yes", "yes.no", "no"]);
	expect(steps[""]?.question).toBe("Text?");
	expect(steps[""]?.total).toEqual([1, 2]);
	expect(steps.yes?.question).toBe("Options?");
	expect(steps.yes?.trail).toEqual(["Yes"]);
	expect(steps["yes.yes"]?.result).toBe("<p><b>A</b></p>");
	expect(warnings).toEqual([]);
});

test("the title is the question when there are several top items, and -> is an arrow", () => {
	const { steps } = read(ul(li("Yes -&gt; A"), li("No -&gt; B")), "Works?");
	expect(steps[""]?.question).toBe("Works?");
	expect(steps.no?.result).toBe("<p>B</p>");
});

test("a plain list and blocks under an answer belong to the advice", () => {
	const { steps, warnings } = read(ul(li("Yes → Do this:", li("one"), li("two")), "<li>\n<p>No → B</p>\n<pre>x</pre>\n</li>"), "Q?");
	expect(steps.yes?.answers).toEqual([]);
	expect(steps.yes?.result).toContain("<li>two</li>");
	expect(steps.no?.result).toBe("<p>B</p>\n<pre>x</pre>");
	expect(warnings).toEqual([]);
});

test("arrows in code do not count, equal answers get their own path, links in answers are dropped", () => {
	const { steps } = read(ul(li('<code>a → b</code> or <a href="/x">c</a> → A'), li("Yes → 1"), li("Yes → 2"), li("? → 3")), "Q?");
	expect(steps[""]?.answers.map((answer) => answer.path)).toEqual(["a-b-or-c", "yes", "yes-2", "4"]);
	expect(steps[""]?.answers[0]?.html).toBe("<code>a → b</code> or c");
});

test("reports dead ends, empty answers and a missing question", () => {
	expect(read(ul(li("Yes"), li("No → B")), "Q?").warnings).toEqual(['the wizard answer "Yes" leads nowhere']);
	expect(read(ul(li("Yes → Really?"), li("No → B")), "Q?").warnings).toEqual(['the wizard question "Really?" has no answers']);
	expect(read(ul(li("Yes", li("A → B")), li("No → B")), "Q?").warnings).toEqual([
		'the wizard answer "Yes" has answers below it but no question',
	]);
	expect(read(ul(li("Yes → A"), li("No → B"))).warnings).toEqual(["a wizard has no first question"]);
	expect(read("<p>text</p>").tree).toBeUndefined();
});
