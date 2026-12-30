import type { ComponentProps, Component as ThemeComponent, RenderContext } from "./types";

export class Html {
	/**
	 * `compact` is the same as `value`, but in a build it has a short mark in the place of code and of long texts. It is
	 * there for components that look at what is around those, or only pass them on.
	 */
	constructor(readonly compact: string) {}

	get value(): string {
		return rendering?.fill ? rendering.fill(this.compact) : this.compact;
	}

	toString(): string {
		return this.value;
	}
}

export type Child = Html | string | number | boolean | null | undefined | Child[];

type Props = Record<string, unknown> & { children?: Child };
type Component = (props: Props, context?: RenderContext) => Child;

export interface Around {
	before?: ThemeComponent;
	after?: ThemeComponent;
}

interface Rendering {
	components: Map<string, ThemeComponent>;
	/** What goes before and after a layout part. */
	slots?: Map<string, Around>;
	context: RenderContext;
	/** Called when a component throws; what it returns takes the place of the component. */
	failed(name: string, error: unknown): Html;
	finished?(name: string, html: Html): Html;
	/** Puts code and texts back in the place of their marks. */
	fill?(html: string): string;
	/** What `once` made for this edition. */
	made?: Map<string, Html>;
	/** Gives a short mark for HTML that is the same on every page. */
	share?(html: Html): Html;
}

let rendering: Rendering | undefined;

export const VOID = new Set([
	"area",
	"base",
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"link",
	"meta",
	"source",
	"track",
	"wbr",
]);

const ESCAPES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
};

const SPECIAL = /[&<>"]/;

export function escape(value: string): string {
	return SPECIAL.test(value) ? value.replace(/[&<>"]/g, (c) => ESCAPES[c] ?? c) : value;
}

export function raw(value: string): Html {
	return new Html(value);
}

/** Strings are added rather than joined: the engine then copies a large sidebar once, not at every level around it. */
export function childHtml(child: Child): string {
	if (child == null || child === false || child === true) {
		return "";
	}
	if (child instanceof Html) {
		return child.compact;
	}
	if (!Array.isArray(child)) {
		return escape(String(child));
	}
	let html = "";
	for (const item of child) {
		html += childHtml(item);
	}
	return html;
}

export function toHtml(child: Child): Html {
	return child instanceof Html ? child : new Html(childHtml(child));
}

function attributes(props: Record<string, unknown>): string {
	let result = "";
	for (const key in props) {
		if (key !== "children") {
			result += attribute(key, props[key]);
		}
	}
	return result;
}

/** The compiled components call this for each attribute, see `scripts/jsx-strings.ts`. */
export function attribute(key: string, value: unknown): string {
	if (value == null || value === false) {
		return "";
	}
	const name = key === "className" ? "class" : key;
	return value === true ? ` ${name}` : ` ${name}="${escape(String(value))}"`;
}

/** Renders are synchronous, so nested components can read the page being rendered from here. */
export function renderWith<T>(next: Rendering, render: () => T): T {
	const previous = rendering;
	rendering = next;
	try {
		return render();
	} finally {
		rendering = previous;
	}
}

/**
 * HTML that is the same on every page of an edition: made for the first one, and in a build the other pages only get a
 * short mark for it. The name has to be different for each use.
 */
export function once(name: string, make: () => Child): Html {
	const known = rendering?.made?.get(name);
	if (known) {
		return known;
	}
	const html = toHtml(make());
	const shared = rendering?.share?.(html) ?? html;
	rendering?.made?.set(name, shared);
	return shared;
}

export function renderComponent(name: string, props: object): Html {
	if (!rendering) {
		throw new Error(`<${name}> can only be used while a page renders`);
	}
	const component = rendering.components.get(name);
	if (!component) {
		throw new Error(`there is no component called ${name}`);
	}
	const around = rendering.slots?.get(name);
	const html = renderOne(rendering, name, component, props);
	if (!around) {
		return html;
	}
	const beside = (side: keyof Around) => (around[side] ? renderOne(rendering as Rendering, `${name}.${side}`, around[side], props).compact : "");
	return new Html(beside("before") + html.compact + beside("after"));
}

function renderOne({ context, failed, finished }: Rendering, name: string, component: ThemeComponent, props: object): Html {
	try {
		const html = toHtml(component(props as ComponentProps, context));
		return finished ? finished(name, html) : html;
	} catch (error) {
		return failed(name, error);
	}
}

export function jsx(type: string | Component, props: Props): Html {
	if (typeof type === "function") {
		return toHtml(type(props, rendering?.context));
	}
	const open = `<${type}${attributes(props)}>`;
	if (VOID.has(type)) {
		return new Html(open);
	}
	return new Html(`${open}${childHtml(props.children)}</${type}>`);
}

export const jsxs = jsx;
export const jsxDEV = jsx;

export function Fragment(props: { children?: Child }): Html {
	return toHtml(props.children ?? null);
}

export namespace JSX {
	export type Element = Html;
	export interface IntrinsicElements {
		[name: string]: Record<string, unknown>;
	}
	export interface ElementChildrenAttribute {
		children: unknown;
	}
}
