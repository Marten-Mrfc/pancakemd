import type { LayoutProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";

const Icon = component("Icon");

/** Links to the top-level folders. With a single folder there is nothing to choose, so nothing is shown. */
export default function HeaderNav({ categories, page }: LayoutProps, { t }: RenderContext) {
	if (categories.length < 2) {
		return null;
	}
	return (
		<nav class="pc-categories" aria-label={t("sections")}>
			<ul>
				{categories.map(({ id, title, href, icon }) => (
					<li>
						<a href={href} aria-current={id === page.category ? "true" : undefined}>
							{icon && <Icon name={icon} />}
							{title}
						</a>
					</li>
				))}
			</ul>
		</nav>
	);
}
