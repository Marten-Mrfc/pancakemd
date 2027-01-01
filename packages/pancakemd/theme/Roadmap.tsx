import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { parseHtml, plainText, slugify } from "./html";
import { labelText } from "./label";
import { type ListItem, parseList } from "./list";
import { uid } from "./uid";

const Icon = component("Icon");

type State = "planned" | "progress" | "done";

const ICONS: Record<State, string> = { planned: "circle-dashed", progress: "circle-dot", done: "circle-check" };
/** Other words for the columns. Those of the language of the site come from its texts. */
const WORDS: Record<State, string[]> = {
	planned: ["planned", "next", "later", "soon", "todo", "to do", "ideas", "considering"],
	progress: ["in progress", "now", "doing", "working on", "started"],
	done: ["done", "shipped", "released", "finished", "ready"],
};
/** Finished work can go on for years. What is older than these waits behind a button. */
const SHOWN = 5;

/** What is planned, in progress and done: a list with a list below each of its items. */
export default function Roadmap(props: ComponentProps, context: RenderContext) {
	const { t, warn } = context;
	const list = parseList(props.children?.value ?? "");
	if (!list?.items.some(({ items }) => items.length > 0)) {
		warn(":::roadmap has no plans in it", "Write a list with a list below each item:\n- Planned\n  - **Groups** Switch a whole room at once");
		return props.children ?? null;
	}
	const label = labelText(props) || t("roadmap");
	return (
		<section class="pc-roadmap" aria-label={label}>
			{list.before && raw(list.before)}
			<div class="pc-roadmap-columns">
				{list.items.map((column) => (
					<Column column={column} context={context} />
				))}
			</div>
			{list.after && raw(list.after)}
		</section>
	);
}

function Column({ column, context }: { column: ListItem; context: RenderContext }) {
	const { t } = context;
	const name = plainText(column.html);
	const state = stateOf(name, t);
	const id = uid(context, "roadmap");
	const shown = state === "done" && column.items.length > SHOWN + 1 ? column.items.slice(0, SHOWN) : column.items;
	const older = column.items.slice(shown.length);
	return (
		<div class="pc-roadmap-column" data-state={state}>
			<p class="pc-roadmap-head" id={id}>
				<Icon name={state ? ICONS[state] : "circle"} />
				<span>{raw(column.html)}</span>
				<span class="pc-roadmap-count">{column.items.length}</span>
			</p>
			{/* Safari takes the list away from a screen reader when it has no marks. */}
			<ul role="list" aria-labelledby={id}>
				{shown.map((item) => (
					<Plan item={item} t={t} />
				))}
			</ul>
			{older.length > 0 && (
				<details class="pc-more pc-roadmap-older">
					<summary>
						<Icon name="chevron-right" class="pc-chevron" />
						{t("roadmap.older", { count: older.length })}
					</summary>
					<ul role="list">
						{older.map((item) => (
							<Plan item={item} t={t} />
						))}
					</ul>
				</details>
			)}
		</div>
	);
}

function Plan({ item, t }: { item: ListItem; t: RenderContext["t"] }) {
	const { title, rest } = parts(item.html);
	const steps = item.items.filter(({ checked }) => checked !== undefined);
	const notes = item.items.filter(({ checked }) => checked === undefined);
	const done = steps.filter(({ checked }) => checked).length;
	return (
		<li class="pc-roadmap-plan" id={`plan-${slugify(plainText(title))}`}>
			<p class="pc-roadmap-title">{raw(title)}</p>
			{rest && <div class="pc-roadmap-about pc-box">{raw(rest)}</div>}
			{notes.length > 0 && (
				<ul class="pc-roadmap-notes">
					{notes.map(({ html }) => (
						<li>{raw(html)}</li>
					))}
				</ul>
			)}
			{steps.length > 0 && (
				<details class="pc-more pc-roadmap-steps">
					<summary>
						<Icon name="chevron-right" class="pc-chevron" />
						{t("roadmap.steps", { number: done, total: steps.length })}
						<progress value={done} max={steps.length} aria-hidden="true" />
					</summary>
					<ul role="list">
						{steps.map(({ html, checked }) => (
							<li data-done={checked}>
								<Icon name={checked ? "check" : "minus"} label={checked ? t("roadmap.done") : t("roadmap.planned")} />
								<span>{raw(html)}</span>
							</li>
						))}
					</ul>
				</details>
			)}
		</li>
	);
}

/** The bold text or the link at the start is the title. Without one, it is the first paragraph. */
function parts(html: string): { title: string; rest: string } {
	const nodes = parseHtml(html);
	const [first] = nodes;
	if (first?.tag === "p") {
		const inside = parts(first.inner);
		const more = html.slice(first.start + first.outer.length);
		return { title: inside.title, rest: (inside.rest ? `<p>${inside.rest}</p>` : "") + more };
	}
	if (nodes.length > 1 && (first?.tag === "strong" || first?.tag === "a")) {
		return { title: first.tag === "strong" ? first.inner : first.outer, rest: html.slice(first.start + first.outer.length).replace(/^[\s:.–—-]+/, "").trim() };
	}
	return { title: first?.tag === "strong" ? first.inner : html, rest: "" };
}

function stateOf(name: string, t: RenderContext["t"]): State | undefined {
	const word = name.toLowerCase();
	return (Object.keys(ICONS) as State[]).find((state) => WORDS[state].includes(word) || t(`roadmap.${state}`).toLowerCase() === word);
}
