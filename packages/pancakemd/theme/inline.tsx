import { type Html, raw, scriptText } from "pancakemd";

const sources = new Map<() => void, Html>();

/**
 * Runs a function in the page before it is painted. It is sent as text, so it cannot use anything from outside itself.
 * Every page carries it, so it goes out as small as possible.
 */
export function inline(run: () => void) {
	const source = sources.get(run) ?? raw(scriptText(run));
	sources.set(run, source);
	return <script>{source}</script>;
}
