/** The HTML of a page in parts, of which only the regions change while someone writes. */
export interface PageParts {
	/** As HTML. */
	title: string;
	/** Everything up to the body that makes a difference to what the reader sees. */
	head: string;
	body: string;
	/** With a mark in the place of the blocks. */
	regions: { name: string; html: string }[];
	/** The elements of the text, each with what stands between it and the next one. Not on a page without a text. */
	blocks?: string[];
	/** The body without what is in the regions. */
	around: string;
}

interface Change {
	before: string;
	after: string;
}

/**
 * What to change in a page. With `blocks`, the regions come without the text of the page: `at` blocks before the change
 * and `rest` blocks after it stay, so that a long page does not go to the browser twice for one word.
 */
export interface PageChange {
	regions: (Change & { name: string })[];
	blocks?: Change & { at: number; rest: number };
	/** For a change outside of the regions. */
	body?: Change;
}

/** The text of a page. The browser looks for it in the same place. */
const TEXT = '[data-pc-region="main"] .pc-content';

/** Parts of the head that only other programs read, and the title. */
const UNSEEN = /<meta\b[^>]*>|<title\b[\s\S]*?<\/title>|<script type="application\/ld\+json">[\s\S]*?<\/script>|<link rel="(?!stylesheet|preload|modulepreload)[^>]*>/g;

/** Stand in a page while it is taken apart: around each region, before each block, and after the last block. */
const [EDGE = "", BLOCK = "", TEXT_END = ""] = ["region", "block", "text"].map((name) => `<!--pancakemd-${name}-${crypto.randomUUID()}-->`);

const HTML = { html: true };

/** A region inside another one is a part of that one. */
export function takeApart(html: string): PageParts {
	const names: string[] = [];
	const depth = { region: 0, text: 0 };
	let hasText = false;
	const rewriter = new HTMLRewriter()
		.on(`${TEXT} > *`, {
			element(block) {
				if (depth.text === 1) {
					block.before(BLOCK, HTML);
				}
			},
		})
		.on(TEXT, {
			element(text) {
				if (hasText && depth.text === 0) {
					return;
				}
				hasText = true;
				depth.text++;
				text.onEndTag((tag) => {
					depth.text--;
					if (depth.text === 0) {
						tag.before(TEXT_END, HTML);
					}
				});
			},
		})
		.on("[data-pc-region]", {
			element(region) {
				if (depth.region === 0) {
					names.push(region.getAttribute("data-pc-region") ?? "");
					region.prepend(EDGE, HTML);
				}
				depth.region++;
				region.onEndTag((tag) => {
					depth.region--;
					if (depth.region === 0) {
						tag.before(EDGE, HTML);
					}
				});
			},
		});
	const pieces = rewriter.transform(html).split(EDGE);
	const [first = ""] = pieces;
	const open = /<body\b[^>]*>/.exec(html);
	const [head, body] = open ? [html.slice(0, open.index), html.slice(open.index + open[0].length)] : ["", html];
	const parts: PageParts = {
		title: /<title\b[^>]*>([\s\S]*?)<\/title>/.exec(head)?.[1] ?? "",
		head: head.replace(UNSEEN, "") + (open?.[0] ?? ""),
		body: body.replace(/<\/body>[\s\S]*$/, ""),
		regions: names.map((name, i) => ({ name, html: pieces[2 * i + 1] ?? "" })),
		around: [first.slice(head.length), ...pieces.filter((_, i) => i > 0 && i % 2 === 0)].join(EDGE),
	};
	for (const region of parts.regions) {
		const [text = "", end] = region.html.split(TEXT_END);
		const [start = "", ...blocks] = text.split(BLOCK);
		if (end !== undefined) {
			region.html = start + TEXT_END + end;
			parts.blocks = blocks;
		}
	}
	return parts;
}

/**
 * What a tab needs to get from one version of a page to the next. `code` tells that components can have changed, and
 * `inBlocks` that the tab can follow single blocks. Nothing when both look the same.
 */
export function changeBetween(before: PageParts, after: PageParts, { code, inBlocks }: { code: boolean; inBlocks: boolean }): PageChange | undefined {
	if (before.around !== after.around) {
		return { regions: [], body: { before: before.body, after: after.body } };
	}
	const blocks = inBlocks && (!code || frame(before) === frame(after)) ? changedBlocks(before, after) : undefined;
	const text = (parts: PageParts, html = "") => html.replace(TEXT_END, () => (blocks ? "" : (parts.blocks ?? []).join("")));
	const regions = before.regions.flatMap(({ name, html }, i) => {
		const change = { name, before: text(before, html), after: text(after, after.regions[i]?.html) };
		return change.before === change.after ? [] : [change];
	});
	return regions.length > 0 || blocks?.before !== blocks?.after ? { regions, blocks } : undefined;
}

/** Every region as it is now, for a tab where something else than this server changed the page. */
export function wholeRegions({ regions, blocks = [] }: PageParts): PageChange {
	return { regions: regions.map(({ name, html }) => ({ name, before: "", after: html.replace(TEXT_END, () => blocks.join("")) })) };
}

const frame = ({ regions }: PageParts) => regions.find(({ html }) => html.includes(TEXT_END))?.html;
/** The tag around the text. A browser that has another one there cannot keep the blocks in it. */
const tag = (parts: PageParts) => /<[^<]*$/.exec(frame(parts)?.split(TEXT_END)[0] ?? "")?.[0];

function changedBlocks(before: PageParts, after: PageParts): PageChange["blocks"] {
	const [old, now] = [before.blocks, after.blocks];
	if (!old || !now || tag(before) !== tag(after)) {
		return undefined;
	}
	const most = Math.min(old.length, now.length);
	let at = 0;
	while (at < most && old[at] === now[at]) {
		at++;
	}
	let rest = 0;
	while (rest < most - at && old[old.length - 1 - rest] === now[now.length - 1 - rest]) {
		rest++;
	}
	return { at, rest, before: old.slice(at, old.length - rest).join(""), after: now.slice(at, now.length - rest).join("") };
}
