import type { ComponentProps, Post, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { slugify } from "./html";
import { type Author, authorsOf, shortDate, socialsOf, tagLabel } from "./post-details";
import { firstOnPage } from "./uid";

const Badge = component("Badge");
const Byline = component("Byline");
const Icon = component("Icon");

/** Posts on one page of a blog, unless its index page says `postsPerPage`. */
const PER_PAGE = 10;

/** The pages that a blog has without a file, besides its index. */
const VIEWS = ["archive", "tags", "authors"] as const;

interface Terms {
	/** The most used first. */
	tags: string[];
	/** Addresses of the pages about tags and authors. */
	links: Record<string, string>;
	has: Record<(typeof VIEWS)[number], boolean>;
}

/** By the address of the blog. All pages of a large blog show the same tags, and counting them takes a while. */
const known = new WeakMap<RenderContext["site"], Map<string, Terms>>();

/** Pages with a `date`, the newest first: `::posts` for the folder of the page, or `::posts{from="/blog" limit=3}`. */
export default function Posts({ from = "/", limit, tag, author, view, page: number, per: size }: ComponentProps, context: RenderContext) {
	const { t, page, site } = context;
	const all = page.posts ?? [];
	const inside = all.filter(({ route }) => route !== from && route !== page.route && route.startsWith(String(from)));
	const withTag = inside.filter(({ tags = [] }) => !tag || tags.some((own) => slugify(own) === slugify(String(tag))));
	const byAuthor = withTag.filter(({ authors }) => !author || authorsOf(authors, context).some(({ key = "" }) => slugify(key) === slugify(String(author))));
	const posts = byAuthor.slice(0, limit ? Number(limit) : undefined);
	if (posts.length === 0) {
		context.warn(`::posts found no page with a date in ${String(from)}${tag ? ` with the tag ${String(tag)}` : ""}${author ? ` by ${String(author)}` : ""}`, 'Add "date: 2026-12-21" at the top of a page');
		return null;
	}
	const { listing } = page;
	const isWhole = !limit && !tag && !author;
	const isMain = Boolean(listing) && isWhole && listing?.href === `${site.base}${String(from).slice(1)}` && firstOnPage(context, "blog");
	const per = isMain && !view ? perPage(size ?? page.frontmatter.postsPerPage) : 0;
	const total = per ? Math.ceil(posts.length / per) : 1;
	const current = Number(number ?? 1);
	const shown = per ? posts.slice((current - 1) * per, current * per) : posts;
	const terms = isMain && !view ? blogTerms(String(from), posts, context) : undefined;
	const tags = !isWhole || view || !firstOnPage(context, "posts") ? [] : (terms?.tags ?? allTags(posts));
	const isAbout = page.blog && (tag || author || view);
	return (
		<div class="pc-posts" data-zoom="false">
			{isAbout && page.blog && <About blog={page.blog} author={author ? authorsOf([author], context)[0] : undefined} />}
			{(tags.length > 1 || (isMain && !view)) && (
				<div class="pc-posts-bar">
					{tags.length > 1 && (total > 1 && terms ? <TagLinks tags={tags} links={terms.links} blog={listing?.href ?? ""} current={current} /> : <Filter tags={tags} />)}
					{terms && listing && <Views blog={listing.href} has={terms.has} />}
				</div>
			)}
			{view === "archive" ? (
				<Years posts={posts} />
			) : view === "tags" ? (
				<Tags posts={posts} />
			) : view === "authors" ? (
				<Authors posts={posts} />
			) : (
				<ul class="pc-posts-list">
					{shown.map((post, i) => (
						<Entry {...post} isHeading={Boolean(listing)} isLead={isMain && current === 1 && i === 0 && total + shown.length > 2} />
					))}
				</ul>
			)}
			{total > 1 && listing && <Paging blog={listing.href} current={current} total={total} />}
		</div>
	);
}

/** `false` or 0 puts every post on one page. */
function perPage(value: unknown): number {
	if (value === false) {
		return 0;
	}
	return typeof value === "number" && value >= 0 ? value : PER_PAGE;
}

/** Shows the posts with one tag, on a page that has all of them. */
function Filter({ tags }: { tags: string[] }, context: RenderContext) {
	const { t } = context;
	return (
		<div class="pc-posts-filter" role="group" aria-label={t("search.filter")}>
			<button type="button" aria-pressed="true" data-tag="">
				{t("update.all")}
			</button>
			{tags.map((name) => (
				<button type="button" aria-pressed="false" data-tag={slugify(name)}>
					{tagLabel(name, context)}
				</button>
			))}
		</div>
	);
}

/** With more than one page, a tag leads to its own page, which has all its posts. */
function TagLinks({ tags, links, blog, current }: { tags: string[]; links: Record<string, string>; blog: string; current: number }, context: RenderContext) {
	const { t } = context;
	return (
		<nav class="pc-posts-filter" aria-label={t("search.filter")}>
			<a href={blog} aria-current={current === 1 ? "page" : undefined}>
				{t("update.all")}
			</a>
			{tags.map((name) => links[`tag:${name}`] && <a href={links[`tag:${name}`]}>{tagLabel(name, context)}</a>)}
		</nav>
	);
}

function Views({ blog, has }: { blog: string; has: Terms["has"] }, { t, page, site }: RenderContext) {
	return (
		<nav class="pc-posts-views" aria-label={t("posts.views")}>
			{VIEWS.filter((view) => has[view]).map((view) => (
				<a href={`${blog}${view}/`}>{t(`posts.${view}`)}</a>
			))}
			{site.origin && page.feed && (
				<a href={`${site.base}${page.feed.slice(1)}`}>
					<Icon name="rss" />
					RSS
				</a>
			)}
		</nav>
	);
}

/** The top of a page about one tag or author, or of an overview. */
function About({ blog, author }: { blog: { href: string }; author?: Author }, { t }: RenderContext) {
	const links = author ? [...(author.url ? [{ label: author.url.replace(/^(https?:\/\/(www\.)?|mailto:)|\/$/g, ""), href: author.url }] : []), ...socialsOf(author)] : [];
	return (
		<div class="pc-posts-about">
			{author?.image && <img src={author.image} alt="" width="64" height="64" />}
			{(author?.title || links.length > 0) && (
				<div>
					{author?.title && <p>{author.title}</p>}
					{links.length > 0 && (
						<p class="pc-posts-socials">
							{links.map(({ label, href }) => (
								<a href={href}>{label}</a>
							))}
						</p>
					)}
				</div>
			)}
			<a class="pc-posts-all" href={blog.href}>
				<Icon name="arrow-left" />
				{t("posts.all")}
			</a>
		</div>
	);
}

function Entry(post: Post & { isHeading: boolean; isLead: boolean }, { t }: RenderContext) {
	const Title = post.isHeading ? "h2" : "p";
	return (
		<li class={post.isLead ? "pc-post pc-post-lead" : "pc-post"} data-tags={post.tags?.map(slugify).join(" ")}>
			<div class="pc-post-text">
				<Title class="pc-post-title">
					<a href={post.href}>{post.title}</a>
					{post.draft && <Badge label={t("draft")} tone="warning" />}
				</Title>
				{post.description && <p class="pc-post-summary">{post.description}</p>}
				<Byline date={post.date} minutes={post.minutes} authors={post.authors} tags={post.tags} links={post.links} />
			</div>
			{post.image && (
				<img
					class="pc-post-image"
					src={post.image}
					alt=""
					{...post.picture}
					sizes={post.picture && (post.isLead ? "(min-width: 46rem) 43rem, 100vw" : "auto, 11rem")}
					loading={post.isLead ? undefined : "lazy"}
					fetchpriority={post.isLead ? "high" : undefined}
				/>
			)}
		</li>
	);
}

/** Every post by year, with just its day and title. */
function Years({ posts }: { posts: Post[] }, { site }: RenderContext) {
	const years = [...Map.groupBy(posts, ({ date }) => date.slice(0, 4))];
	return (
		<>
			{years.map(([year, list]) => (
				<section class="pc-posts-year">
					<h2 id={year}>{year}</h2>
					<ul>
						{list.map(({ date, href, title }) => (
							<li>
								<time datetime={date}>{shortDate(date, site.language.code)}</time>
								<a href={href}>{title}</a>
							</li>
						))}
					</ul>
				</section>
			))}
		</>
	);
}

function Tags({ posts }: { posts: Post[] }, context: RenderContext) {
	const { t, data } = context;
	const about = Object.entries((data.tags ?? {}) as Record<string, { description?: string } | undefined>);
	const links = linksOf(posts);
	const count = (name: string) => posts.filter(({ tags = [] }) => tags.some((own) => slugify(own) === slugify(name))).length;
	return (
		<ul class="pc-posts-terms">
			{allTags(posts).map((name) => {
				const description = about.find(([key]) => slugify(key) === slugify(name))?.[1]?.description;
				return (
					<li>
						<a href={links[`tag:${name}`]}>{tagLabel(name, context)}</a>
						<span>{t("posts.count", { count: count(name) })}</span>
						{description && <p>{description}</p>}
					</li>
				);
			})}
		</ul>
	);
}

/** Those who wrote the most first. */
function Authors({ posts }: { posts: Post[] }, context: RenderContext) {
	const { t } = context;
	const written = posts.flatMap((post) => authorsOf(post.authors, context).map((person) => ({ ...person, href: post.links?.[`author:${person.key}`] })));
	const people = [...Map.groupBy(written, ({ key = "" }) => slugify(key)).values()].sort((a, b) => b.length - a.length);
	return (
		<ul class="pc-posts-terms">
			{people.map((own) => {
				const { name, title, image, href } = own[0] as Author & { href?: string };
				return (
					<li>
						{image && <img src={image} alt="" width="48" height="48" loading="lazy" />}
						<a href={href}>{name}</a>
						<span>{t("posts.count", { count: own.length })}</span>
						{title && <p>{title}</p>}
					</li>
				);
			})}
		</ul>
	);
}

function Paging({ blog, current, total }: { blog: string; current: number; total: number }, { t }: RenderContext) {
	const address = (number: number) => (number === 1 ? blog : `${blog}page/${number}/`);
	return (
		<nav class="pc-posts-pages" aria-label={t("posts.pages")}>
			{current > 1 && (
				<a href={address(current - 1)} rel="prev">
					<Icon name="arrow-left" />
					{t("posts.newer.page")}
				</a>
			)}
			<span>{t("posts.page", { page: current, total })}</span>
			{current < total && (
				<a href={address(current + 1)} rel="next">
					{t("posts.older.page")}
					<Icon name="arrow-right" />
				</a>
			)}
		</nav>
	);
}

function blogTerms(blog: string, posts: Post[], { site }: RenderContext): Terms {
	const terms = known.get(site) ?? new Map<string, Terms>();
	known.set(site, terms);
	const found = terms.get(blog) ?? {
		tags: allTags(posts),
		links: linksOf(posts),
		has: { archive: true, tags: posts.some(({ tags }) => tags), authors: posts.some(({ authors }) => authors) },
	};
	terms.set(blog, found);
	return found;
}

function linksOf(posts: Post[]): Record<string, string> {
	const links: Record<string, string> = {};
	for (const post of posts) {
		Object.assign(links, post.links);
	}
	return links;
}

/** The most used tags first. */
function allTags(posts: Post[]): string[] {
	const groups = Map.groupBy(posts.flatMap(({ tags = [] }) => tags), slugify);
	return [...groups.values()].sort((a, b) => b.length - a.length).flatMap(([name]) => name ?? []);
}
