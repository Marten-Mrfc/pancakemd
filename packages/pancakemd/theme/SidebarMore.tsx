import type { RenderContext } from "pancakemd";
import { component } from "pancakemd/components";

const Icon = component("Icon");

/** In a section with a long list of pages, the link above or below the ones around the page. It loads more of them where it can. */
export default function SidebarMore({ direction, href }: { direction: "before" | "after"; href: string }, { t }: RenderContext) {
	return (
		<li class="pc-nav-more">
			<a href={href} data-pc-more={direction}>
				<Icon name={direction === "before" ? "chevron-up" : "chevron-down"} />
				{t(`sidebar.${direction}`)}
			</a>
		</li>
	);
}
