import type { LayoutProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { originalLanguage } from "./original";

const Badge = component("Badge");
const AiDisclosure = component("AiDisclosure");
const Byline = component("Byline");

export default function PageTitle(props: LayoutProps, { t }: RenderContext) {
	const { page } = props;
	const language = originalLanguage(props);
	const { badge } = page.frontmatter;
	const badges = [page.draft && { label: t("draft"), tone: "warning" }, typeof badge === "object" ? badge : badge && { label: badge }];
	const shown = badges.filter((props): props is object => Boolean(props));
	return (
		<>
			{shown.length > 0 && (
				<p class="pc-title-badges">
					{shown.map((props) => (
						<Badge {...props} />
					))}
				</p>
			)}
			<h1 {...language}>{page.title}</h1>
			{page.description && <p class="pc-lead" {...language}>{page.description}</p>}
			<Byline
				date={page.frontmatter.date}
				minutes={page.post ? page.reading.minutes : undefined}
				stacked={Boolean(page.post)}
				authors={page.frontmatter.authors ?? page.frontmatter.author}
				tags={Object.keys(page.postLinks ?? {}).flatMap((key) => (key.startsWith("tag:") ? key.slice(4) : []))}
				links={page.postLinks}
			/>
			{page.frontmatter.aiDisclosure && <AiDisclosure level={page.frontmatter.aiDisclosure} />}
		</>
	);
}
