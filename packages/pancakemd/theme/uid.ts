import type { Page, RenderContext } from "pancakemd";

const counters = new WeakMap<Page, Map<string, number>>();

/** An id that is unique on the page and stays the same between builds, such as "tabs-2". */
export function uid(context: RenderContext, prefix: string): string {
	const count = next(context.page, `id:${prefix}`);
	return `${prefix}-${count}`;
}

/** True the first time a page asks for this key, for markup that a page needs only once. */
export function firstOnPage(context: RenderContext, key: string): boolean {
	return next(context.page, `once:${key}`) === 1;
}

function next(page: Page, key: string): number {
	const counts = counters.get(page) ?? new Map<string, number>();
	counters.set(page, counts);
	const count = (counts.get(key) ?? 0) + 1;
	counts.set(key, count);
	return count;
}
