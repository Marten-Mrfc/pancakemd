import { type ComponentProps, raw } from "pancakemd";
import { parseHtml } from "./html";

/** What stands beside the text of an API page: code, or facts that each have a heading. */
export default function Samples(props: ComponentProps) {
	const facts = factsIn(props.children?.compact ?? "");
	return (
		<div class="pc-operation-samples">
			<div class="pc-operation-samples-inner">{facts ? facts.map((fact) => <section class="pc-operation-facts">{raw(fact.join(""))}</section>) : props.children}</div>
		</div>
	);
}

/** The parts of each fact, or undefined when there is only code. */
function factsIn(html: string): string[][] | undefined {
	if (!html.includes("<h2")) {
		return undefined;
	}
	const cards: string[][] = [];
	for (const { tag, outer } of parseHtml(html)) {
		if (tag === "h2" || cards.length === 0) {
			cards.push([]);
		}
		cards.at(-1)?.push(outer);
	}
	return cards.some(([first]) => first?.startsWith("<h2")) ? cards : undefined;
}
