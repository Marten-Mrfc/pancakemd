import type { LayoutProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { inline } from "./inline";

const Icon = component("Icon");

export default function Announcement({ site }: LayoutProps, { t }: RenderContext) {
	const { announcement } = site;
	if (!announcement) {
		return null;
	}
	const { text, href } = announcement;
	return (
		<>
			<div class="pc-announcement" id="pc-announcement" role="region" aria-label={t("announcement")}>
				<p>{href ? <a href={href}>{text}</a> : text}</p>
				<button type="button" class="pc-announcement-close" aria-label={t("announcement.close")}>
					<Icon name="x" />
				</button>
			</div>
			{inline(hideClosed)}
		</>
	);
}

/** The text itself is the key, so a new announcement shows again. */
function hideClosed(): void {
	const bar = document.getElementById("pc-announcement");
	try {
		if (bar && localStorage.getItem("pc-announcement") === bar.querySelector("p")?.textContent) {
			bar.hidden = true;
		}
	} catch {}
}
