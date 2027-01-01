import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelText } from "./label";

const CodeGroup = component("CodeGroup");
const Icon = component("Icon");

const LANGUAGES = /^(?:html|css|js|javascript)$/;
const EXAMPLE = "Put code blocks in html, css and js between :::playground and :::";
/** In pixels: enough for a few controls, or for some lines of output. */
const [TALL, LOW] = [200, 104];

/** Code that the reader changes, with what it does below it. Without scripts it is a group of code blocks. */
export default function Playground(props: ComponentProps, context: RenderContext) {
	const { t } = context;
	const blocks = (context.slot?.children?.slots ?? []).filter((slot) => slot.kind === "code");
	const languages = blocks.map(({ props: block }) => String(block.lang ?? "").toLowerCase());
	const unknown = languages.find((language) => !LANGUAGES.test(language));
	if (blocks.length === 0 || unknown !== undefined) {
		context.warn(unknown === undefined ? "a playground needs code to run" : `a playground cannot run ${unknown || "code without a language"}`, EXAMPLE);
		return <div>{props.children}</div>;
	}
	const name = labelText(props, t("playground"));
	const isScript = languages.every((language) => language.startsWith("j"));
	return (
		<div class="pc-playground" role="group" aria-label={name} id={props.id as string | undefined} data-script={isScript ? "" : undefined}>
			<div class="pc-playground-code">{blocks.length > 1 ? <CodeGroup {...props} picker={undefined} label={name} /> : props.children}</div>
			<div class="pc-playground-bar">
				<button type="button" class="pc-playground-reset" hidden>
					<Icon name="rotate-ccw" />
					{t("playground.reset")}
				</button>
			</div>
			<div class="pc-playground-result" style={`height:${heightOf(props.height, isScript ? LOW : TALL, context)}px`} />
		</div>
	);
}

function heightOf(value: unknown, normal: number, context: RenderContext): number {
	if (value === undefined) {
		return normal;
	}
	const height = Number.parseInt(String(value), 10);
	if (height >= 40 && height <= 2000) {
		return height;
	}
	context.warn(`a playground cannot be "${String(value)}" high`, "Use a number of pixels from 40 to 2000, such as height=300");
	return normal;
}
