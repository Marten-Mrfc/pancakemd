import type { LayoutProps, Neighbour, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";

const Icon = component("Icon");

export default function Pager({ page, prev, next }: LayoutProps, { t }: RenderContext) {
	const { post, listing } = page;
	if (listing || (!prev && !next)) {
		return null;
	}
	const before = !post ? t("previous") : prev?.href === post.href ? post.title : t("posts.newer");
	return (
		<nav class="pc-pager" aria-label={t("pager")}>
			{prev && <Card page={post && prev.href === post.href ? { ...prev, title: t("posts.all") } : prev} other={post ? undefined : next} rel="prev" label={before} icon="arrow-left" />}
			{next && <Card page={next} other={post ? undefined : prev} rel="next" label={post ? t("posts.older") : t("next")} icon="arrow-right" />}
		</nav>
	);
}

/** The section is only worth a word when the reader would leave the one they are in. */
function Card(props: { page: Neighbour; other?: Neighbour; rel: string; label: string; icon: string }, { t }: RenderContext) {
	const { page, other, rel, label, icon } = props;
	const section = other && page.section !== other.section && page.section !== page.title ? page.section : undefined;
	return (
		<a class={`pc-pager-${rel}`} href={page.href} rel={rel}>
			<Icon name={icon} />
			<span>
				<small>{section ? t("pager.section", { label, section }) : label}</small>
				{page.title}
			</span>
		</a>
	);
}
