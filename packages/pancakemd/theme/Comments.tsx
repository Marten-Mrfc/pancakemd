import type { LayoutProps, RenderContext } from "pancakemd";

/** A discussion on GitHub, through giscus. Nothing is loaded before the reader gets near it. */
export default function Comments({ site, page }: LayoutProps, { t }: RenderContext) {
	const { comments } = site;
	const { comments: wanted = comments?.everywhere || Boolean(page.frontmatter.date) } = page.frontmatter;
	if (!comments || !wanted || page.listing || page.route === "/404/") {
		return null;
	}
	return (
		<section class="pc-comments" aria-label={t("comments")} data-repo={comments.repo} data-repo-id={comments.repoId} data-category={comments.category} data-category-id={comments.categoryId} data-lang={site.language.code}>
			<noscript>
				<a href={`https://github.com/${comments.repo}/discussions`}>{t("comments.github")}</a>
			</noscript>
		</section>
	);
}
