import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelText } from "./label";

const Icon = component("Icon");

/** Search as a large field in the page: "::search-field[What do you want to know?]". It opens the box of the header. */
export default function SearchField(props: ComponentProps, { site, t, warn }: RenderContext) {
	if (!site.search) {
		warn("search is turned off, so there is no search field", "Remove `search: false` from the config, or this block");
		return null;
	}
	return (
		<button type="button" class="pc-search-field" aria-haspopup="dialog">
			<Icon name="search" />
			<span>{labelText(props, t("search.placeholder"))}</span>
			<kbd aria-hidden="true">
				<span class="pc-keys-other">Ctrl K</span>
				<span class="pc-keys-mac">⌘ K</span>
			</kbd>
		</button>
	);
}
