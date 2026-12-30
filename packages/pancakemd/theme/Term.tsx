import type { ComponentProps, GlossaryTerm, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml } from "./label";
import { firstOnPage } from "./uid";

const Icon = component("Icon");
let isInCard = false;

/** The first use of a term on a page also carries its card. Later uses share it. */
export default function Term(props: ComponentProps, context: RenderContext) {
	const term = context.page.terms?.find((entry) => entry.id === props.term);
	const text = labelHtml(props, term?.title);
	const listed = term ? undefined : context.page.glossary?.find((entry) => entry.id === props.term);
	if (listed) {
		return <a href={`#term-${listed.id}`}>{text}</a>;
	}
	if (!term) {
		return text;
	}
	if (isInCard) {
		return <a href={term.href}>{text}</a>;
	}
	return (
		<>
			<a class="pc-term" href={term.href} data-term={term.id} aria-describedby={`tip-${term.id}`}>
				{text}
			</a>
			{firstOnPage(context, `term:${term.id}`) && <Card {...term} summary={summaryOf(term, context)} t={context.t} />}
		</>
	);
}

type CardProps = GlossaryTerm & { summary: ReturnType<RenderContext["render"]>; t: RenderContext["t"] };

function Card({ id, title, href, link, summary, t }: CardProps) {
	const isListed = !link && href.includes("#term-");
	return (
		<span class="pc-hover-card pc-term-card" id={`tip-${id}`} popover="manual">
			<span class="pc-term-title">{title}</span>
			<span class="pc-term-text">{summary}</span>
			<a class="pc-term-more" href={link ?? href}>
				{isListed ? t("term.glossary") : t("term.more", { term: title })} <Icon name="arrow-right" />
			</a>
		</span>
	);
}

function summaryOf(term: GlossaryTerm, context: RenderContext) {
	isInCard = true;
	try {
		return context.render(term);
	} finally {
		isInCard = false;
	}
}
