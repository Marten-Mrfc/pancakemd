import { type Behavior, UPDATE_EVENT } from "./index";

type Entry = [name: string, behavior: Behavior | null | undefined];
type Root = Pick<ParentNode, "querySelectorAll">;

export function start(entries: Entry[]): void {
	const sync = createSync(entries, document);
	document.addEventListener(UPDATE_EVENT, sync);
	sync();
}

export function createSync(entries: Entry[], root: Root): () => void {
	const active = entries.flatMap(([name, behavior]) => {
		if (behavior && (typeof behavior.selector !== "string" || typeof behavior.setup !== "function")) {
			console.error(`[pancakemd] ${name}.client must export behavior(selector, setup) as default`);
			return [];
		}
		return behavior ? [{ name, behavior, mounted: new Map<Element, () => void>() }] : [];
	});
	return () => {
		for (const { mounted } of active) {
			for (const [element, stop] of mounted) {
				if (!element.isConnected) {
					mounted.delete(element);
					stop();
				}
			}
		}
		for (const { name, behavior, mounted } of active) {
			for (const element of root.querySelectorAll<HTMLElement>(behavior.selector)) {
				if (!mounted.has(element)) {
					mounted.set(element, mount(name, behavior, element));
				}
			}
		}
	};
}

function mount(name: string, behavior: Behavior, element: HTMLElement): () => void {
	const controller = new AbortController();
	const cleanup = guard(name, () => behavior.setup(element, { signal: controller.signal, reducedMotion }));
	return () => {
		controller.abort();
		if (typeof cleanup === "function") {
			guard(name, cleanup);
		}
	};
}

function reducedMotion(): boolean {
	return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function guard<T>(name: string, work: () => T): T | undefined {
	try {
		return work();
	} catch (error) {
		console.error(`[pancakemd] ${name}.client failed`, error);
		return undefined;
	}
}
