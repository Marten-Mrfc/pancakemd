import type { LayoutProps, RenderContext } from "pancakemd";
import { Brand, component, HeaderNav, LanguageSwitch, VersionSwitch } from "pancakemd/components";
import { SiteLinks } from "./site-links";

const Icon = component("Icon");

/**
 * On narrow screens the script moves the sidebar into this dialog. Without JavaScript the sidebar follows the page.
 * The dialog fills the screen and scrolls sideways, so a finger can push the panel away.
 */
export default function MobileMenu(props: LayoutProps, context: RenderContext) {
	const { t } = context;
	const { categories, languages, sidebar, site, versions } = props;
	if (!sidebar.compact && categories.length < 2 && site.links.length + versions.length + languages.length === 0) {
		return null;
	}
	return (
		<>
			<button type="button" class="pc-menu-open pc-icon-button" aria-label={t("menu")} aria-haspopup="dialog">
				<Icon name="menu" />
			</button>
			{sidebar.compact && (
				<noscript>
					<a class="pc-menu-jump" href="#pc-sidebar">
						{t("pages")}
					</a>
				</noscript>
			)}
			<dialog class="pc-menu" aria-label={t("menu")}>
				<div class="pc-menu-panel">
					<div class="pc-menu-bar">
						<Brand {...props} />
						<button type="button" class="pc-menu-close pc-icon-button" aria-label={t("menu.close")} autofocus>
							<Icon name="x" />
						</button>
					</div>
					<div class="pc-menu-body">
						<div data-pc-region="menu-nav">
							<HeaderNav {...props} />
						</div>
						<div class="pc-menu-sidebar" />
						<SiteLinks links={site.links} flat context={context} />
					</div>
					{versions.length + languages.length > 0 && (
						<div class="pc-switches">
							<VersionSwitch {...props} />
							<LanguageSwitch {...props} />
						</div>
					)}
				</div>
			</dialog>
		</>
	);
}
