import { expect, test } from "bun:test";
import type { ComponentProps, RenderContext } from "pancakemd";
import { motion, onceVisible, remember } from "pancakemd/theme/lib/client-tools";
import { announce, copy } from "pancakemd/theme/lib/clipboard";
import { type HtmlNode, attribute, parseHtml, plainText } from "pancakemd/theme/lib/html";
import { labelHtml, labelText } from "pancakemd/theme/lib/label";
import { type ListItem, type ParsedList, parseList } from "pancakemd/theme/lib/list";
import { TONES, toneOf } from "pancakemd/theme/lib/tones";
import { firstOnPage, uid } from "pancakemd/theme/lib/uid";
import { PUBLIC_HELPERS, privateHelpers } from "../../packages/pancakemd/src/public-helpers";

/** Sites depend on these names and types. A change here breaks them, so it needs a new major version. */
const promised = {
	"client-tools": {
		motion: motion satisfies (element: Element, speed: "fast" | "normal" | "slow", curve?: string) => KeyframeAnimationOptions,
		onceVisible: onceVisible satisfies (element: Element, signal: AbortSignal, run: () => void, threshold?: number) => void,
		remember: remember<string> satisfies () => { get(element: Element): string | undefined; set(element: Element, value: string): void },
	},
	clipboard: {
		announce: announce satisfies (message: string) => void,
		copy: copy satisfies (text: string, target: HTMLElement) => Promise<void>,
	},
	html: {
		attribute: attribute satisfies (attributes: string, name: string) => string | undefined,
		parseHtml: parseHtml satisfies (html: string) => HtmlNode[],
		plainText: plainText satisfies (html: string) => string,
	},
	label: {
		labelHtml: labelHtml satisfies (props: ComponentProps, fallback?: string) => { toString(): string },
		labelText: labelText satisfies (props: ComponentProps, fallback?: string) => string,
	},
	list: { parseList: parseList satisfies (html: string) => ParsedList | undefined },
	tones: { TONES: TONES satisfies string[], toneOf: toneOf satisfies (value: unknown, context: RenderContext) => string },
	uid: {
		firstOnPage: firstOnPage satisfies (context: RenderContext, key: string) => boolean,
		uid: uid satisfies (context: RenderContext, prefix: string) => string,
	},
};
const types: Record<string, string[]> = { html: ["HtmlNode"], list: ["ListItem", "ParsedList"] };

test("the public helpers are what the list says", () => {
	const names = Object.entries(promised).map(([file, values]) => [file, [...(types[file] ?? []), ...Object.keys(values)].sort()]);
	expect(Object.fromEntries(names)).toEqual(PUBLIC_HELPERS);
	const items: ListItem[] = parseList("<ul><li>One</li></ul>")?.items ?? [];
	expect(items).toHaveLength(1);
});

test("names what a copy uses without a promise", () => {
	const source = [
		'import { component } from "pancakemd/components";',
		'import Default from "pancakemd/theme/Footer";',
		'import { labelHtml, labelText as text } from "pancakemd/theme/lib/label";',
		'import { type HtmlNode, parseHtml, slugify } from "pancakemd/theme/lib/html";',
		'import { glide } from "pancakemd/theme/lib/glide";',
		'import { links } from "pancakemd/theme/site-links";',
		'void import("pancakemd/theme/lib/search-box").then(() => {});',
	];
	expect(privateHelpers(source.join("\n"))).toEqual(["glide", "html (slugify)", "search-box", "site-links"]);
});
