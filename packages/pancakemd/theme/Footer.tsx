import type { LayoutProps } from "pancakemd";

export default function Footer({ site }: LayoutProps) {
	const { text, columns = [] } = site.footer ?? {};
	if (!text && columns.length === 0) {
		return null;
	}
	return (
		<footer class="pc-footer">
			<div class="pc-footer-inner">
				{columns.length > 0 && (
					<div class="pc-footer-columns">
						{columns.map(({ title, links }, i) => (
							<div>
								<p class="pc-footer-title" id={`pc-footer-${i}`}>
									{title}
								</p>
								<ul aria-labelledby={`pc-footer-${i}`}>
									{links.map(({ label, href }) => (
										<li>
											<a href={href}>{label}</a>
										</li>
									))}
								</ul>
							</div>
						))}
					</div>
				)}
				{text && <p class="pc-footer-text">{text}</p>}
			</div>
		</footer>
	);
}
