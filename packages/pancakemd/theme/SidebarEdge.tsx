import { type LayoutProps, once, type RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { SIDEBAR_WIDTHS } from "./sidebar-edge-state";

const Icon = component("Icon");

/** On the edge of the sidebar: a handle that makes it wider, and a button that hides it together with the table of contents. */
export default function SidebarEdge(_props: LayoutProps, { t }: RenderContext) {
	return once("sidebar-edge", () => (
		<div class="pc-edge" role="region" aria-label={t("edge")}>
			<button type="button" class="pc-edge-toggle" aria-pressed="false" aria-keyshortcuts="Control+\ Meta+\" data-pc-action={t("edge.hide")} aria-label={t("edge.hide")}>
				<Icon name="panel-left" />
			</button>
			<div
				class="pc-edge-handle"
				role="separator"
				tabindex="0"
				aria-orientation="vertical"
				aria-controls="pc-sidebar"
				aria-label={t("edge.width")}
				aria-valuemin={SIDEBAR_WIDTHS.min}
				aria-valuemax={SIDEBAR_WIDTHS.max}
				aria-valuenow="272"
			/>
		</div>
	));
}
