import type { ComponentProps, RenderContext } from "pancakemd";

interface Section {
	title: string;
	pages: { href: string; title: string; depth: number }[];
}

/** The start of the page with all pages: a button to print and a list of what is in it. The pages come after it. */
export default function PrintPage({ sections }: ComponentProps, { t }: RenderContext) {
	const list = (sections ?? []) as Section[];
	return (
		<div class="pc-print">
			<div class="pc-print-button">
				<button type="button" class="pc-button" onclick="print()">
					{t("print.button")}
				</button>
			</div>
			<nav aria-label={t("toc")}>
				{list.map(({ title, pages }) => (
					<>
						{list.length > 1 && <p class="pc-print-section">{title}</p>}
						<ul>
							{pages.map((page) => (
								<li style={`--pc-depth: ${page.depth}`}>
									<a href={page.href}>{page.title}</a>
								</li>
							))}
						</ul>
					</>
				))}
			</nav>
		</div>
	);
}
