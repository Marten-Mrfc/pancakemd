import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { type HtmlNode, attribute, parseHtml } from "./html";

const Icon = component("Icon");
/** A shorter list is seen whole, so a filter would only add to it. */
const FILTER_FROM = 5;

interface Problem {
	code: string;
	/** The heading without the code. */
	title: string;
	heading: HtmlNode;
	body: string;
}

interface Group {
	heading?: HtmlNode;
	before: string;
	problems: Problem[];
}

/** Error codes that open to their cause and solution: headings that start with a code, each with text below it. */
export default function Errors(props: ComponentProps, context: RenderContext) {
	const { t, warn } = context;
	const groups = readGroups(props.children?.value ?? "");
	const count = groups.reduce((sum, { problems }) => sum + problems.length, 0);
	if (count === 0) {
		warn(":::errors has no error codes in it", "Write a heading with a code for each:\n### `E1042` The lamp does not answer");
		return props.children ?? null;
	}
	return (
		<div class="pc-errors" role="group" aria-label={t("errors")}>
			{count >= FILTER_FROM && (
				<div class="pc-errors-tools">
					<label class="pc-errors-filter">
						<Icon name="search" />
						<input type="search" placeholder={t("errors.filter")} aria-label={t("errors.filter")} autocomplete="off" spellcheck="false" />
					</label>
					<p class="pc-errors-count" role="status">
						{t("errors.count", { count })}
					</p>
				</div>
			)}
			{groups.map(({ heading, before, problems }) => (
				<div class="pc-errors-group">
					{heading && raw(heading.outer)}
					{before && raw(before)}
					{problems.length > 0 && (
						<div class="pc-errors-list">
							{problems.map((problem) => (
								<Row problem={problem} />
							))}
						</div>
					)}
				</div>
			))}
		</div>
	);
}

function Row({ problem: { code, title, heading, body } }: { problem: Problem }) {
	return (
		<details class="pc-error" data-code={code}>
			<summary>
				{/* The address that an app can open: the code as it is. The heading keeps the one of every heading. */}
				{attribute(heading.attributes, "id") !== code && <span class="pc-error-place" id={code} />}
				{raw(`<${heading.tag}${heading.attributes}><code>${code}</code> <span>${title}</span></${heading.tag}>`)}
				<Icon name="chevron-right" class="pc-chevron" />
			</summary>
			<div class="pc-error-body pc-box">{raw(body)}</div>
		</details>
	);
}

function readGroups(html: string): Group[] {
	const groups: Group[] = [{ before: "", problems: [] }];
	for (const node of parseHtml(html)) {
		const group = groups.at(-1) as Group;
		const isHeading = /^h[2-6]$/.test(node.tag);
		const [, code, title = ""] = (isHeading && /^\s*(?:<a\b[^>]*>\s*)?<code[^>]*>([^<]+)<\/code>([\s\S]*)$/.exec(node.inner)) || [];
		if (code) {
			group.problems.push({ code, title: title.replace(/<a\b[^>]*class="[^"]*anchor[^>]*>[\s\S]*?<\/a>/, "").replace(/^[\s:.–—-]+/, "").trim(), heading: node, body: "" });
		} else if (isHeading) {
			groups.push({ heading: node, before: "", problems: [] });
		} else if (group.problems.length > 0) {
			(group.problems.at(-1) as Problem).body += node.outer;
		} else {
			group.before += node.outer;
		}
	}
	return groups.filter(({ heading, before, problems }) => heading || before || problems.length > 0);
}
