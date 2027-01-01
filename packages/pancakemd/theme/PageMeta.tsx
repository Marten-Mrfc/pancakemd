import { editHref, type LayoutProps, type RenderContext } from "pancakemd";
import { component } from "pancakemd/components";

const Icon = component("Icon");

/** More names than this become a number. */
const NAMES = 4;

const formats = new Map<string, Intl.DateTimeFormat>();

export default function PageMeta({ site, page }: LayoutProps, { t }: RenderContext) {
	if (page.listing) {
		return null;
	}
	const file = page.origin ?? page.file ?? page.source;
	const editable = site.editLink && /\.(mdx?|ya?ml|json)$/.test(file);
	const updated = site.lastUpdated && page.lastUpdated;
	const people = site.contributors ? (page.contributors ?? []) : [];
	if (!editable && !updated && people.length === 0) {
		return null;
	}
	const [before, after] = t("updated").split("{date}");
	return (
		<div class="pc-meta">
			{editable && site.editLink && (
				<a href={editHref(site.editLink, file)}>
					<Icon name="pencil" />
					{t("edit")}
				</a>
			)}
			{updated && page.lastUpdated && (
				<p class="pc-updated">
					{before}
					<time datetime={new Date(page.lastUpdated).toISOString()} data-pc-seen={!site.dev}>{formatDate(page.lastUpdated, site.language.code)}</time>
					{after}
				</p>
			)}
			{people.length > 0 && <p class="pc-contributors">{t("contributors", { names: listNames(people, t, site.language.code) })}</p>}
		</div>
	);
}

function listNames(people: string[], t: RenderContext["t"], language: string): string {
	const shown = people.length > NAMES + 1 ? people.slice(0, NAMES) : people;
	const others = people.length - shown.length;
	const names = others > 0 ? [...shown, t("contributors.more", { count: others })] : shown;
	return new Intl.ListFormat(language).format(names);
}

function formatDate(date: number, language: string): string {
	const format = formats.get(language) ?? new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" });
	formats.set(language, format);
	return format.format(date);
}
