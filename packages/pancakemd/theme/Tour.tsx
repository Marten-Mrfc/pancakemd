import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { parseHtml, plainText } from "./html";
import { labelHtml, labelText } from "./label";
import { uid } from "./uid";

const Icon = component("Icon");
const LINES = /^(\s*(?:<p>)?\s*)\[\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?\]\s*/;
const EXAMPLE = 'Write "1. [3-5] **Name**: what these lines do"';

interface Stop {
	html: string;
	from: number;
	to: number;
}

/** Walks through one code block, a few lines at a time. Without JavaScript the steps are a list below the code. */
export default function Tour(props: ComponentProps, context: RenderContext) {
	const { t } = context;
	const html = props.children?.value ?? "";
	const nodes = parseHtml(html);
	const list = nodes.findLast((node) => node.tag === "ol");
	const code = list && html.slice(0, list.start);
	const count = code?.match(/class="pc-line[ "]/g)?.length ?? 0;
	if (!list || !code || count === 0) {
		context.warn(`:::tour needs ${list ? "a code block above the list" : "a numbered list below the code"}`, EXAMPLE);
		return <div>{props.children}</div>;
	}
	const stops = parseHtml(list.inner)
		.filter((node) => node.tag === "li")
		.map((node, i) => readStop(node.inner, i + 1, count, context));
	const title = labelHtml(props).value;
	const id = props.id === undefined ? uid(context, "tour") : String(props.id);
	return (
		<section class="pc-tool pc-tour" id={id} aria-label={labelText(props, t("tour"))}>
			{title && <p class="pc-tool-title">{raw(title)}</p>}
			<div class="pc-tour-code">{raw(code)}</div>
			<div class="pc-tour-bar">
				<button type="button" class="pc-tour-back" aria-label={t("previous")} disabled>
					<Icon name="arrow-left" />
				</button>
				<ol class="pc-tour-stops">
					{stops.map((stop, i) => (
						<li class="pc-tour-stop" data-from={stop.from} data-to={stop.to} data-current={i === 0} data-step={t("tour.step", { number: i + 1, total: stops.length })}>
							{stop.from > 0 && <span class="pc-tour-lines">{t("tour.lines", { count: stop.to - stop.from + 1, from: stop.from, to: stop.to })}</span>}
							<div class="pc-box">{raw(stop.html)}</div>
						</li>
					))}
				</ol>
				<button type="button" class="pc-tour-next" aria-label={t("next")} disabled={stops.length < 2}>
					<Icon name="arrow-right" />
				</button>
			</div>
			{raw(html.slice(list.start + list.outer.length))}
		</section>
	);
}

function readStop(html: string, number: number, count: number, context: RenderContext): Stop {
	const match = LINES.exec(html);
	if (!match) {
		if (plainText(html).startsWith("[")) {
			context.warn(`cannot read the lines of step ${number} of the tour`, EXAMPLE);
		}
		return { html, from: 0, to: 0 };
	}
	const [whole, lead = "", first, last] = match;
	const from = Number(first);
	const to = Number(last ?? first);
	const text = lead + html.slice(whole.length);
	if (from < 1 || to < from || to > count) {
		context.warn(`step ${number} "${plainText(text).slice(0, 40)}" points at lines ${from} to ${to}`, `The code has ${count} lines`);
	}
	return { html: text, from, to };
}
