import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { attribute, parseHtml } from "pancakemd/theme/lib/html";
import { parseList } from "pancakemd/theme/lib/list";
import css from "./gallery/gallery.css" with { type: "text" };
import { SKETCHES } from "./gallery/sketches";

const Card = component("Card");

/** The same list as in :::cards, with a drawing of the component above each link. */
export default function Gallery({ children }: ComponentProps, context: RenderContext) {
	const items = parseList(children?.value ?? "")?.items ?? [];
	return (
		<div class="pc-cards gallery" style="--pc-cards: 3">
			<style>{raw(css)}</style>
			{items.map(({ html }) => {
				const [link] = parseHtml(html);
				const href = attribute(link?.attributes ?? "", "href") ?? "";
				const name = href.split("/").findLast(Boolean) ?? "";
				const sketch = SKETCHES[name];
				if (!link || !sketch) {
					context.warn(`the gallery has no drawing for "${name}"`, "Add one in docs/components/gallery/sketches.tsx");
				}
				return (
					<Card
						href={href}
						labelHtml={raw(link?.inner ?? "")}
						imageHtml={sketch && <svg viewBox="0 0 160 90" aria-hidden="true">{sketch()}</svg>}
						children={raw(`<p>${html.slice(link?.outer.length ?? 0).replace(/^\s*—\s*/, "")}</p>`)}
					/>
				);
			})}
		</div>
	);
}
