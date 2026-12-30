import type { LayoutProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { originalLanguage } from "./original";

const Icon = component("Icon");

export default function Toc(props: LayoutProps, { t }: RenderContext) {
	const { page } = props;
	const headings = page.headings.filter((h) => h.depth >= 2 && h.depth <= 4);
	if (headings.length < 2) {
		return null;
	}
	return (
		<nav class="pc-toc-nav" aria-label={t("toc")}>
			<p class="pc-toc-title" aria-hidden="true">
				{t("toc")}
			</p>
			<button type="button" class="pc-toc-toggle" aria-expanded="false" aria-controls="pc-toc-list">
				<span class="pc-sr">
					{t("toc")}:{" "}
				</span>
				<span class="pc-toc-now">{t("toc")}</span>
				<Icon name="chevron-down" />
			</button>
			<div class="pc-toc-list" id="pc-toc-list">
				<ul lang={originalLanguage(props).lang}>
					{headings.map((h) => (
						<li class={`pc-toc-d${h.depth}`}>
							<a href={`#${h.slug}`}>{h.labelHtml ?? h.text}</a>
						</li>
					))}
				</ul>
				<span class="pc-toc-mark" />
				<a class="pc-toc-top" href="#">
					{t("toc.top")}
				</a>
			</div>
		</nav>
	);
}
