import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";

const Card = component("Card");
const Cards = component("Cards");

/** A line for every page in a folder, in the order of the sidebar: `::pages` for the folder of the page, or `::pages{from="/guide"}`. With `cols` they stand next to each other. */
export default function Pages({ from = "/", cols }: ComponentProps, context: RenderContext) {
	const pages = context.page.lists?.[String(from)] ?? [];
	if (pages.length === 0) {
		context.warn(`::pages found no pages in ${String(from)}`, 'Add a page to that folder, or name another one: ::pages{from="/guide"}');
		return null;
	}
	return (
		<Cards cols={cols}>
			{pages.map(({ href, title, description, icon }) => (
				<Card label={title} href={href} icon={icon}>
					{description && <p>{description}</p>}
				</Card>
			))}
		</Cards>
	);
}
