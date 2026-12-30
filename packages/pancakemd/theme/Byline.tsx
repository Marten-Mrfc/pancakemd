import type { ComponentProps, RenderContext } from "pancakemd";
import { type Author, authorsOf, longDate, tagLabel } from "./post-details";

/**
 * Who wrote a post and when: `<Byline date="2026-12-21" authors="ada" />`. Pages with a `date` or `authors` have it
 * under their title. With `stacked`, every author has a line of their own, with their picture and title.
 */
export default function Byline({ date, minutes, authors, tags, links = {}, stacked }: ComponentProps, context: RenderContext) {
	const { t, site } = context;
	const day = longDate(date, site.language.code);
	const pages = links as Record<string, string>;
	const people = authorsOf(authors, context).map((person) => ({ ...person, url: pages[`author:${person.key}`] ?? person.url }));
	const names = Array.isArray(tags) ? tags : [];
	if (!day && people.length === 0) {
		return null;
	}
	return (
		<div class={stacked ? "pc-byline pc-byline-stacked" : "pc-byline"} data-zoom="false">
			{people.length > 0 && (stacked ? <Cards people={people} /> : <Names people={people} />)}
			{day && <time datetime={String(date).slice(0, 10)}>{day}</time>}
			{Boolean(minutes) && <span class="pc-byline-read">{t("posts.read", { minutes: Number(minutes) })}</span>}
			{names.length > 0 && (
				<span class="pc-byline-tags">
					{names.map((tag) => {
						const href = pages[`tag:${tag}`];
						const label = tagLabel(tag, context);
						return href ? (
							<a class="pc-byline-tag" href={href}>
								{label}
							</a>
						) : (
							<span class="pc-byline-tag">{label}</span>
						);
					})}
				</span>
			)}
		</div>
	);
}

function Names({ people }: { people: Author[] }, { t, site }: RenderContext) {
	const list = new Intl.ListFormat(site.language.code);
	const [before, after] = t("contributors").split("{names}");
	return (
		<span class="pc-byline-people">
			<span class="pc-byline-faces">
				{people.map((person) => (
					<Face {...person} />
				))}
			</span>
			<span>
				<span class="pc-sr">{before}</span>
				{list.formatToParts(people.map((_, i) => String(i))).map(({ type, value }) => (type === "element" ? <Name {...(people[Number(value)] as Author)} /> : value))}
				<span class="pc-sr">{after}</span>
			</span>
		</span>
	);
}

function Cards({ people }: { people: Author[] }) {
	return (
		<ul class="pc-byline-cards">
			{people.map((person) => (
				<li>
					<Face {...person} />
					<span>
						<Name {...person} />
						{person.title && <span>{person.title}</span>}
					</span>
				</li>
			))}
		</ul>
	);
}

/** The picture of an author, or their initials. */
function Face({ name, image }: Author) {
	if (image) {
		return <img class="pc-face" src={image} alt="" width="40" height="40" loading="lazy" />;
	}
	const words = name.split(/\s+/).filter(Boolean);
	const initials = [words[0], words.length > 1 ? words.at(-1) : ""].map((word = "") => [...word][0] ?? "").join("");
	return (
		<span class="pc-face" aria-hidden="true">
			{initials.toLocaleUpperCase()}
		</span>
	);
}

function Name({ name, url }: Author) {
	return url ? <a href={url}>{name}</a> : <>{name}</>;
}
