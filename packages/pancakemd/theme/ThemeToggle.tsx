import { type LayoutProps, once, type RenderContext } from "pancakemd";

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/** The sun becomes the moon: a circle in the mask slides over it while the rays fold away. */
export default function ThemeToggle(_props: LayoutProps, { t }: RenderContext) {
	return once("theme-toggle", () => (
		<button type="button" class="pc-theme pc-icon-button" aria-label={t("theme.dark")} aria-pressed="false">
			<svg class="pc-theme-icon" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
				<mask id="pc-theme-shade">
					<rect width="24" height="24" fill="#fff" />
					<circle class="pc-theme-shade" cx="24" cy="8.5" r="6" fill="#000" />
				</mask>
				<circle class="pc-theme-disc" cx="12" cy="12" r="5" fill="currentColor" mask="url(#pc-theme-shade)" />
				<g class="pc-theme-rays" stroke="currentColor" stroke-width="2" stroke-linecap="round">
					{RAYS.map((angle) => (
						<path d="M12 2.2v1.6" transform={`rotate(${angle} 12 12)`} />
					))}
				</g>
			</svg>
		</button>
	));
}
