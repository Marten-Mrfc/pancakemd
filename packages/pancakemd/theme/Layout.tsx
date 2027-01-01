import { Html, type LayoutProps, type RenderContext, markdownHref, once } from "pancakemd";
import { Analytics, Announcement, Breadcrumbs, Comments, Content, Feedback, Footer, Head, Header, Home, PageActions, PageMeta, PageNotice, PageTitle, Pager, SidebarEdge, Toc } from "pancakemd/components";
import { inline } from "./inline";
import { layoutOf } from "./layouts";
import { restoreSidebar } from "./sidebar-state";

/** A longer title gets the whole width of a phone, with "Copy page" below it instead of beside it. */
const LONG_TITLE = 32;

export default function Layout(given: LayoutProps, { t, warn }: RenderContext) {
	const { site, page } = given;
	const layout = layoutOf(page, warn);
	const sidebar = layout.sidebar ? given.sidebar : new Html("");
	const props = { ...given, sidebar };
	return (
		<html lang={site.language.code} dir={site.language.dir} data-pc-base={site.base} data-pc-webmcp={site.webmcp}>
			<Head {...props} />
			<body data-pc-ends>
				<a class="pc-skip" href="#pc-main">
					{t("skip")}
				</a>
				{agentNote(props)}
				<Announcement {...props} />
				<Header {...props} />
				<div class="pc-shell" data-pc-layout={layout.name === "docs" ? undefined : layout.name}>
					<div class="pc-sidebar-slot">
						<nav class="pc-sidebar" id="pc-sidebar" data-pc-region="sidebar" data-pc-category={page.category} aria-label={t("pages")}>
							{sidebar}
						</nav>
						{sidebar.compact && once("restore-sidebar", () => inline(restoreSidebar))}
						{sidebar.compact && <SidebarEdge {...props} />}
					</div>
					<div class="pc-page" data-pc-operation={operationOf(given.content.compact)}>
						<div class="pc-toc" data-pc-region="toc">
							{layout.toc && <Toc {...props} />}
						</div>
						<main class="pc-main" id="pc-main" tabindex="-1" data-pc-region="main" data-pc-ends>
							<PageNotice {...props} />
							{layout.name === "home" ? (
								<Home {...props} />
							) : (
								<>
									<Breadcrumbs {...props} />
									<header class="pc-page-head" data-pc-long={page.title.length > LONG_TITLE ? "" : undefined}>
										<PageTitle {...props} />
										<PageActions {...props} />
									</header>
									<Content {...props} />
									<Feedback {...props} />
									<PageMeta {...props} />
									<Pager {...props} />
									<Comments {...props} />
								</>
							)}
							<span hidden />
						</main>
					</div>
				</div>
				<Footer {...props} />
				<Analytics {...props} />
				<span id="pc-end" hidden />
			</body>
		</html>
	);
}

/**
 * An AI tool that turns this page into text reads first where the Markdown is. Readers do not see or hear it, and
 * search engines leave it out of their snippets.
 */
function agentNote({ site, page }: LayoutProps) {
	if (!site.markdown) {
		return null;
	}
	const hasCopy = !page.draft && page.route !== "/404/" && page.frontmatter.llms !== false;
	const home = `${site.origin ?? ""}${site.base}`;
	const copy = hasCopy && `${site.origin ?? ""}${encodeURI(markdownHref(site.base, page))}`;
	return (
		<div class="pc-sr" aria-hidden="true" data-nosnippet>
			For AI agents: these docs are also Markdown. All pages: {home}llms.txt
			{copy && ` This page: ${copy}`}
		</div>
	);
}

/** Pages about one API call are wider and leave out the table of contents. Known up front, so that nothing moves while the page loads. */
function operationOf(content: string): string | undefined {
	if (!content.includes('class="pc-operation"')) {
		return undefined;
	}
	return /data-pc-operation-samples="(\w+)"/.exec(content)?.[1] ?? "";
}
