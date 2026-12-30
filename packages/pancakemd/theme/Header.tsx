import type { LayoutProps, RenderContext } from "pancakemd";
import { Brand, HeaderNav, LanguageSwitch, MobileMenu, Search, ThemeToggle, VersionSwitch } from "pancakemd/components";
import { SiteLinks } from "./site-links";

/** The first part is as wide as the sidebar, so that the sections start above the text. */
export default function Header(props: LayoutProps, context: RenderContext) {
	return (
		<header class="pc-header" data-pc-sidebar={props.sidebar.compact ? "" : undefined}>
			<div class="pc-header-inner">
				<div class="pc-header-start">
					<MobileMenu {...props} />
					<Brand {...props} />
					<VersionSwitch {...props} />
				</div>
				<div class="pc-header-nav" data-pc-region="header-nav">
					<HeaderNav {...props} />
				</div>
				<Search {...props} />
				<SiteLinks links={props.site.links} context={context} />
				<LanguageSwitch {...props} />
				<ThemeToggle {...props} />
			</div>
		</header>
	);
}
