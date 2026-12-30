import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { attribute, parseHtml } from "./html";
import { type ListItem, parseList } from "./list";

const Card = component("Card");

const SEPARATOR = /^\s*(?:—|–|-|:)?\s*/;

/** Cards, written as <Card> tags or as a Markdown list of links: "- [Title](./page.md) — text", with a picture or icon before the link if you like. Below each other, unless they have pictures or "cols". */
export default function Cards(props: ComponentProps, context: RenderContext) {
	const html = props.children?.value ?? "";
	const list = html.includes("pc-card") ? undefined : parseList(html);
	const count = list?.items.length ?? context.slot?.children?.slots?.length ?? 0;
	const hasPictures = html.includes("pc-card-image") || list?.items.some(({ html }) => /^<(?:img|picture)\b/.test(html));
	const fitting = hasPictures ? (count === 4 ? 2 : Math.min(count, 3)) : 1;
	const columns = Number(props.cols ?? props.columns) || fitting;
	return (
		<div class={columns > 1 ? "pc-cards" : "pc-cards pc-cards-list"} style={`--pc-cards: ${columns > 1 ? columns : onWidePage(count)}`}>
			{list ? list.items.map(fromItem) : props.children}
		</div>
	);
}

/** Columns for cards that are a list everywhere else, without one left alone in the last row. */
function onWidePage(count: number): number {
	return count === 5 || count % 3 === 0 ? 3 : Math.min(count, 4);
}

/** Reads an optional picture (two with a dark version), an optional icon, the link or bold title, and what is left as the text. */
function fromItem(item: ListItem) {
	const nodes = parseHtml(item.html);
	const pictures: string[] = [];
	while (nodes[0]?.tag === "img" || nodes[0]?.tag === "picture") {
		pictures.push(nodes.shift()?.outer ?? "");
	}
	const icon = nodes[0]?.tag === "svg" ? nodes.shift() : undefined;
	const head = nodes[0];
	const named = head?.tag === "a" || head?.tag === "strong";
	const title = named ? head.inner : item.html;
	const text = named ? item.html.slice(head.start + head.outer.length).replace(SEPARATOR, "") : "";
	return (
		<Card
			labelHtml={named ? title : undefined}
			href={head?.tag === "a" ? attribute(head.attributes, "href") : undefined}
			imageHtml={pictures.length > 0 ? raw(fitted(pictures.join(""))) : undefined}
			iconHtml={icon ? raw(icon.outer) : undefined}
			children={raw(named ? (text && `<p>${text}</p>`) : title)}
		/>
	);
}

/** Lets the browser take the size that the card gives the picture, instead of the width of the text. */
function fitted(pictures: string): string {
	return pictures.replace(/ sizes="[^"]*"/g, ' sizes="auto, (min-width: 46rem) 22rem, 100vw"').replaceAll("<img ", '<img data-zoom="false" sizes="auto" ');
}
