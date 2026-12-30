import type { LayoutProps } from "pancakemd";

/** A name with more letters than this is set smaller on a phone. */
const LONG = 24;

export default function Brand({ site }: LayoutProps) {
	const { logo, title, base } = site;
	return (
		<a class="pc-brand" href={base} data-long={title.length > LONG ? "" : undefined} aria-label={logo?.replacesTitle ? title : undefined}>
			{logo && logo.light === logo.dark && <img src={logo.light} alt="" {...logo.sizes?.light} />}
			{logo && logo.light !== logo.dark && (
				<>
					<img class="pc-only-light" loading="lazy" src={logo.light} alt="" {...logo.sizes?.light} />
					<img class="pc-only-dark" loading="lazy" src={logo.dark} alt="" {...logo.sizes?.dark} />
				</>
			)}
			{!logo?.replacesTitle && <span>{title}</span>}
		</a>
	);
}
