import { type LayoutProps, type RenderContext, extraTags, markdownHref, pageMetadata, raw, translations } from "pancakemd";
import { authorsOf } from "./post-details";

/** What search engines, chat apps and browsers read about a page: title, description, social card, icons and structured data. */
export default function Meta({ site, page, categories, languages }: LayoutProps, context: RenderContext) {
	const authors = page.post ? authorsOf(page.frontmatter.authors ?? page.frontmatter.author, context) : [];
	const { title, description, canonical, image, imageAlt, noindex, structured } = pageMetadata(page, site, categories, authors);
	const hasCopy = site.markdown && !page.draft && page.route !== "/404/" && page.frontmatter.llms !== false;
	return (
		<>
			<title>{title}</title>
			{description && <meta name="description" content={description} />}
			<meta name="robots" content={noindex ? "noindex" : "max-image-preview:large"} />
			{!site.training && <meta name="tdm-reservation" content="1" />}
			{site.originTrials.map((token) => (
				<meta http-equiv="origin-trial" content={token} />
			))}
			{canonical && <link rel="canonical" href={canonical} />}
			{translations(page, site, languages).map(([language, href]) => (
				<link rel="alternate" hreflang={language} href={href} />
			))}
			<meta property="og:title" content={page.route === "/" ? site.title : page.title} />
			<meta property="og:type" content={page.route === "/" ? "website" : "article"} />
			<meta property="og:site_name" content={site.title} />
			{description && <meta property="og:description" content={description} />}
			{canonical && <meta property="og:url" content={canonical} />}
			{image && <meta property="og:image" content={image} />}
			{image && page.card && <meta property="og:image:width" content="1200" />}
			{image && page.card && <meta property="og:image:height" content="630" />}
			{image && <meta property="og:image:alt" content={imageAlt} />}
			<meta name="twitter:card" content={image ? "summary_large_image" : "summary"} />
			<meta name="theme-color" content={site.themeColor.light} media="(prefers-color-scheme: light)" />
			<meta name="theme-color" content={site.themeColor.dark} media="(prefers-color-scheme: dark)" />
			{site.icons.map((icon) => (
				<link rel={icon.rel} href={icon.href} type={icon.type} />
			))}
			{hasCopy && <link rel="alternate" type="text/markdown" href={markdownHref(site.base, page)} />}
			{site.origin &&
				page.feed &&
				[
					["rss+xml", "feed.xml"],
					["atom+xml", "atom.xml"],
					["feed+json", "feed.json"],
				].map(([type, file = ""]) => <link rel="alternate" type={`application/${type}`} title={page.title} href={`${site.base}${page.feed?.slice(1, -"feed.xml".length)}${file}`} />)}
			{site.origin && site.search && page.route === "/" && <link rel="search" type="application/opensearchdescription+xml" title={site.title} href={`${site.base}opensearch.xml`} />}
			{site.markdown && <link rel="describedby" type="text/plain" href={`${site.base}llms.txt`} />}
			{site.catalog && <link rel="ard ai-catalog" type="application/json" href={site.catalog} />}
			{site.agentSearch && (
				<>
					<meta name="agent:instructions" content="Use this search API to find relevant content across this site with keywords or questions, instead of crawling individual pages. Results are returned in Markdown." />
					<meta name="agent:endpoint" content={site.agentSearch} />
					<meta name="agent:method" content="GET" />
				</>
			)}
			{extraTags(page, site).map(([Tag, attributes]) => (
				<Tag {...attributes} />
			))}
			{structured.map((facts) => (
				<script type="application/ld+json">{raw(JSON.stringify(facts).replaceAll("<", "\\u003c"))}</script>
			))}
		</>
	);
}
