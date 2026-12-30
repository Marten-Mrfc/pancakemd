import type { Registry } from "./registry";
import type { Component } from "./types";

export interface Profile {
	/** Time in the component itself, without the components inside it. */
	components: Record<string, { count: number; millis: number }>;
	pages: Record<string, number>;
}

export class Profiler {
	readonly result: Profile = { components: {}, pages: {} };
	/** Time spent in components inside the ones that are running, innermost last. */
	private inside: number[] = [];

	/** The same components, each with a clock around it. */
	watch(registry: Registry): Registry {
		const components = new Map([...registry.components].map(([name, component]) => [name, this.timed(name, component)]));
		const slots = new Map(
			[...registry.slots].map(([name, { before, after }]) => {
				const around = { before: before && this.timed(`${name}.before`, before), after: after && this.timed(`${name}.after`, after) };
				return [name, around];
			}),
		);
		return { ...registry, components, slots };
	}

	page<T>(source: string, render: () => T): T {
		const started = performance.now();
		const result = render();
		this.result.pages[source] = performance.now() - started;
		return result;
	}

	private timed(name: string, component: Component): Component {
		const entry = { count: 0, millis: 0 };
		return (props, context) => {
			this.result.components[name] = entry;
			this.inside.push(0);
			const started = performance.now();
			try {
				return component(props, context);
			} finally {
				const total = performance.now() - started;
				entry.count++;
				entry.millis += total - (this.inside.pop() ?? 0);
				if (this.inside.length > 0) {
					this.inside.push((this.inside.pop() ?? 0) + total);
				}
			}
		};
	}
}

export function mergeProfiles(profiles: Profile[]): Profile {
	const components: Profile["components"] = {};
	for (const [name, { count, millis }] of profiles.flatMap((profile) => Object.entries(profile.components))) {
		const known = components[name] ?? { count: 0, millis: 0 };
		components[name] = { count: known.count + count, millis: known.millis + millis };
	}
	return { components, pages: Object.assign({}, ...profiles.map((profile) => profile.pages)) };
}
