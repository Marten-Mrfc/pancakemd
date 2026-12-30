import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { hasPlatformKey, type Key, parseKeys, resolveKeys } from "./keys";
import { labelText } from "./label";
import { PLATFORM_SCRIPT } from "./platform";
import { firstOnPage } from "./uid";

function Cap({ text, symbol, spoken }: Key) {
	return (
		<kbd class="pc-key">
			{symbol && <span aria-hidden="true">{symbol}</span>}
			{spoken ? <span class="pc-sr">{spoken}</span> : text}
		</kbd>
	);
}

function Sequence(props: { combinations: string[][]; platform?: "mac" | "other" }, { t }: RenderContext) {
	return (
		<span class={props.platform ? `pc-keys pc-keys-${props.platform}` : "pc-keys"}>
			{props.combinations.map((names, i) => {
				const { keys, id } = resolveKeys(names, props.platform);
				return (
					<>
						{i > 0 && <span class="pc-keys-then"> {t("kbd.then")} </span>}
						<kbd class="pc-combo" data-pc-keys={id}>
							{keys.map((key, k) => (
								<>
									{k > 0 && <span class="pc-keys-plus">+</span>}
									<Cap {...key} />
								</>
							))}
						</kbd>
					</>
				);
			})}
		</span>
	);
}

export default function Kbd(props: ComponentProps, context: RenderContext) {
	const combinations = parseKeys(labelText(props));
	if (combinations.length === 0) {
		context.warn("a :kbd has no keys", "Write :kbd[Ctrl+K]");
		return null;
	}
	if (!props.os && !hasPlatformKey(combinations)) {
		return <span class="pc-kbd"><Sequence combinations={combinations} /></span>;
	}
	return (
		<span class="pc-kbd">
			{firstOnPage(context, "platform") && <script>{raw(PLATFORM_SCRIPT)}</script>}
			<Sequence combinations={combinations} platform="other" />
			<Sequence combinations={combinations} platform="mac" />
		</span>
	);
}
