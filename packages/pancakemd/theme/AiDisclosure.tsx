import type { ComponentProps, RenderContext } from "pancakemd";
import { labelText } from "./label";
import { uid } from "./uid";

const LEVELS = ["human", "human-checked", "human-assisted", "ai-drafted-rewritten", "ai-drafted-reviewed", "ai-generated"] as const;

/** Says how much AI was involved in a page, with a small meter and an explanation. Set by `aiDisclosure` in the frontmatter. */
export default function AiDisclosure(props: ComponentProps, context: RenderContext) {
	const { t, warn } = context;
	const given = String(props.level ?? labelText(props));
	const level = LEVELS.find((known) => known === given);
	if (!level) {
		warn(`unknown AI disclosure "${given}"`, `Use ${LEVELS.join(", ")}`);
		return null;
	}
	const id = uid(context, "pc-ai");
	const amount = LEVELS.indexOf(level);
	return (
		<div class="pc-ai">
			<button type="button" class="pc-ai-label" popovertarget={id}>
				<span class="pc-ai-meter" aria-hidden="true">
					{LEVELS.slice(1).map((_, i) => (
						<span class={i < amount ? "pc-ai-on" : undefined} />
					))}
				</span>
				{t(`ai.${level}`)}
			</button>
			<div class="pc-ai-text" id={id} popover="auto" role="note" aria-label={t("ai")}>
				{t(`ai.${level}.text`)}
			</div>
		</div>
	);
}
