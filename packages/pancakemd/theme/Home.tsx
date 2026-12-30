import { type LayoutProps, raw } from "pancakemd";
import { splitLead } from "./actions";
import { attribute, parseHtml } from "./html";

/** These need the whole width. Everything else in a section stands beside its heading. A site gives its own component `pc-wide`. */
const WIDE = /(?:^| )pc-(?:wide|showcase|cards|columns|cta)(?: |$)/;

/**
 * The landing page: `layout: home` in the frontmatter.
 * The title and description open it. A first paragraph of only links becomes the buttons, a first command
 * or search field stands with them, and a first image or code block goes beside the title.
 */
export default function Home({ page, content }: LayoutProps) {
	const { actions, command, search, visual, rest } = splitLead(content.value);
	return (
		<>
			<div class={visual ? "pc-hero pc-hero-split" : "pc-hero"}>
				<div class="pc-hero-text">
					<h1>{page.title}</h1>
					{page.description && <p class="pc-hero-lead">{page.description}</p>}
					{(actions || command || search) && (
						<div class="pc-hero-start">
							{search && raw(search)}
							{actions && <p class="pc-buttons">{raw(actions)}</p>}
							{command && raw(command)}
						</div>
					)}
				</div>
				{visual && <div class="pc-hero-visual">{raw(visual)}</div>}
			</div>
			<div class="pc-content pc-home" data-pc-ends>
				{raw(inSections(rest))}
				<span hidden />
			</div>
		</>
	);
}

/** A script belongs to the element before it. */
function inSections(html: string): string {
	let out = "";
	let end = "";
	let isText = false;
	for (const { tag, attributes, outer } of parseHtml(html)) {
		if (tag === "h2") {
			out += `${isText ? "</div>" : ""}${end}<section class="pc-home-section">${outer}`;
			end = "</section>";
			isText = false;
			continue;
		}
		const isAttached = tag === "script" || outer.trim() === "";
		const wantsText = end !== "" && !WIDE.test(attribute(attributes, "class") ?? "");
		if (!isAttached && wantsText !== isText) {
			out += wantsText ? '<div class="pc-home-text pc-box">' : "</div>";
			isText = wantsText;
		}
		out += outer;
	}
	return `${out}${isText ? "</div>" : ""}${end}`;
}
