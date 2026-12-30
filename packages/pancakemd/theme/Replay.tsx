import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml, labelText } from "./label";
import { uid } from "./uid";

const Icon = component("Icon");

/** Plays a terminal block back. The text is in the page from the start, so it can be read, selected and copied at any time. */
export default function Replay(props: ComponentProps, context: RenderContext) {
	const { t } = context;
	const html = props.children?.value ?? "";
	if (!/class="pc-line"[^>]* data-prompt=/.test(html)) {
		context.warn(":::replay needs a terminal block with commands", 'Use a ```console block and start each command with "$ "');
		return <div>{props.children}</div>;
	}
	const title = labelHtml(props).value;
	const id = props.id === undefined ? uid(context, "replay") : String(props.id);
	const speed = Number(props.speed ?? 1);
	return (
		<section class="pc-tool pc-replay" id={id} aria-label={labelText(props, t("replay"))} data-speed={speed > 0 ? speed : 1} data-waits={props.autoplay === false}>
			{title && <p class="pc-tool-title">{raw(title)}</p>}
			{raw(html)}
			<div class="pc-replay-bar">
				<button type="button" class="pc-replay-play" aria-label={t("video.play")}>
					<Icon name="play" class="pc-replay-start" />
					<Icon name="pause" class="pc-replay-pause" />
				</button>
				<input class="pc-replay-seek" type="range" min="0" max="1" step="any" value="1" aria-label={t("video.position")} />
			</div>
		</section>
	);
}
