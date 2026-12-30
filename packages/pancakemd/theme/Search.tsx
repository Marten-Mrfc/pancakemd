import { type LayoutProps, once, raw, type RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { PLATFORM_SCRIPT } from "./platform";

const Icon = component("Icon");

export default function Search({ site }: LayoutProps, { t }: RenderContext) {
	if (!site.search) {
		return null;
	}
	return once("search", () => <Box t={t} />);
}

function Box({ t }: Pick<RenderContext, "t">) {
	return (
		<>
			<script>{raw(PLATFORM_SCRIPT)}</script>
			<button type="button" class="pc-search-open" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K /">
				<Icon name="search" />
				<span class="pc-search-open-label">{t("search")}</span>
				<kbd class="pc-search-shortcut" aria-hidden="true">
					<span class="pc-keys-other">Ctrl K</span>
					<span class="pc-keys-mac">⌘ K</span>
				</kbd>
			</button>
			<dialog class="pc-search" aria-label={t("search")} data-pc-preview>
				<div class="pc-search-box">
					<form method="dialog" class="pc-search-form" role="search">
						<Icon name="search" />
						<input
							type="text"
							role="combobox"
							aria-label={t("search")}
							aria-autocomplete="list"
							aria-expanded="false"
							aria-controls="pc-search-list"
							placeholder={t("search.hint")}
							inputmode="search"
							enterkeyhint="go"
							autocomplete="off"
							autocapitalize="off"
							autocorrect="off"
							spellcheck="false"
							maxlength="200"
						/>
						<button type="submit" class="pc-search-close">
							<span class="pc-sr">{t("search.close")}</span>
							<kbd aria-hidden="true">Esc</kbd>
							<Icon name="x" />
						</button>
					</form>
					<div class="pc-search-areas" role="group" aria-label={t("search.filter")} hidden />
					<p class="pc-search-status" role="status" />
					<div class="pc-search-body">
						<div class="pc-search-list" id="pc-search-list" role="listbox" tabindex="-1" aria-label={t("search.results")} hidden />
						<div class="pc-search-preview" tabindex="-1" aria-hidden="true" />
					</div>
					<p class="pc-search-help" aria-hidden="true">
						<span>
							<kbd>↑</kbd> <kbd>↓</kbd> {t("search.help.move")}
						</span>
						<span>
							<kbd>↵</kbd> {t("search.help.open")}
						</span>
						<span>
							<kbd>
								<span class="pc-keys-other">Ctrl</span>
								<span class="pc-keys-mac">⌘</span> ↵
							</kbd>{" "}
							{t("search.help.tab")}
						</span>
						<span>
							<kbd>&gt;</kbd> {t("search.help.actions")}
						</span>
						<span>
							<kbd>#</kbd> {t("search.help.page")}
						</span>
					</p>
				</div>
			</dialog>
		</>
	);
}
