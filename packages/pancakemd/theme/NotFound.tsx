import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";

const SearchField = component("SearchField");

/** The page for an unknown address. The script compares the address with all pages; without it the way home remains. */
export default function NotFound({ base, pages }: ComponentProps, { site, t }: RenderContext) {
	return (
		<div class="pc-not-found">
			<p class="pc-not-found-text">{t("notfound.text")}</p>
			{site.search && <SearchField />}
			<p class="pc-not-found-home">
				<a class={site.search ? "pc-button pc-button-quiet" : "pc-button"} href={String(base ?? "/")}>
					{t("notfound.home")}
				</a>
			</p>
			<div class="pc-not-found-close" hidden>
				<h2>{t("notfound.close")}</h2>
				<ul />
			</div>
			<script type="application/json">{raw(JSON.stringify(pages ?? []).replaceAll("<", "\\u003c"))}</script>
		</div>
	);
}
