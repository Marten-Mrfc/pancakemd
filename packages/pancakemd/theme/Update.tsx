import type { ComponentProps, RenderContext, Slot, Translate } from "pancakemd";
import { component } from "pancakemd/components";
import { slugify } from "./html";
import { labelHtml, labelText } from "./label";
import { firstOnPage } from "./uid";

const Badge = component("Badge");

export default function Update(props: ComponentProps, context: RenderContext) {
	const { t } = context;
	const label = labelText(props, t("update"));
	const id = String(props.id ?? slugify(label));
	const tags = tagsOf(props);
	const date = dateOf(props.date);
	if (props.date && !date) {
		context.warn(`"${String(props.date)}" is not a date`, "Write it as 2026-12-21");
	}
	return (
		<>
			{firstOnPage(context, "update") && <Filter tags={allTags(context)} t={t} />}
			<section class="pc-update" aria-labelledby={id} data-tags={tags.map(slugify).join(" ")}>
				<div class="pc-update-side">
					<h2 id={id}>
						<a href={`#${id}`}>{labelHtml(props, t("update"))}</a>
					</h2>
					{date && <time datetime={date.toISOString().slice(0, 10)}>{format(date, context.site.language.code)}</time>}
					{tags.length > 0 && (
						<p class="pc-update-tags">
							{tags.map((tag) => (
								<>
									<Badge label={tag} />{" "}
								</>
							))}
						</p>
					)}
					{typeof props.compare === "string" && (
						<a class="pc-update-compare" href={props.compare} aria-label={`${t("update.compare")}: ${label}`}>
							{t("update.compare")}
						</a>
					)}
				</div>
				<div class="pc-update-body pc-box">{props.children}</div>
			</section>
		</>
	);
}

/** Buttons that hide the entries without a tag. They need scripts, so they stay hidden without them. */
function Filter(props: { tags: string[]; t: Translate }) {
	if (props.tags.length < 2) {
		return null;
	}
	return (
		<div class="pc-update-filter" role="group" aria-label={props.t("update.filter")} data-pc-update-filter>
			<button type="button" aria-pressed="true" data-tag="">
				{props.t("update.all")}
			</button>
			{props.tags.map((tag) => (
				<button type="button" aria-pressed="false" data-tag={slugify(tag)}>
					{tag}
				</button>
			))}
		</div>
	);
}

function allTags(context: RenderContext): string[] {
	const updates = (context.page.body.slots ?? []).filter((slot: Slot) => /^update$/i.test(slot.name));
	return [...new Map(updates.flatMap((slot) => tagsOf(slot.props).map((tag) => [slugify(tag), tag]))).values()];
}

function tagsOf(props: Record<string, unknown>): string[] {
	return String(props.tags ?? "")
		.split(",")
		.flatMap((tag) => tag.trim() || []);
}

function dateOf(value: unknown): Date | undefined {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""))) {
		return undefined;
	}
	const date = new Date(`${String(value)}T00:00:00Z`);
	return Number.isNaN(date.getTime()) ? undefined : date;
}

const formats = new Map<string, Intl.DateTimeFormat>();

function format(date: Date, language: string): string {
	const known = formats.get(language) ?? new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" });
	formats.set(language, known);
	return known.format(date);
}
