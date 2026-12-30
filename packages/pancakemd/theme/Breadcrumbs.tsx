import type { LayoutProps, RenderContext } from "pancakemd";

/** From three levels deep the path helps on every screen. With two it only shows on narrow ones, where the sidebar is out of sight. */
export default function Breadcrumbs({ trail }: LayoutProps, { t }: RenderContext) {
	if (trail.length < 2) {
		return null;
	}
	return (
		<nav class={trail.length > 2 ? "pc-breadcrumbs" : "pc-breadcrumbs pc-breadcrumbs-short"} aria-label={t("breadcrumbs")}>
			<ol>
				{trail.map(({ title, href }) => (
					<li>{href ? <a href={href}>{title}</a> : title}</li>
				))}
			</ol>
		</nav>
	);
}
