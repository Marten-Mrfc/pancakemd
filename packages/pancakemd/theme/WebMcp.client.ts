import { type Behavior, behavior } from "pancakemd/client";
import type { PageTool } from "./web-tools";

export type { PageTool } from "./web-tools";

interface Registry {
	waitForToolsUntil?(ready: Promise<unknown>): void;
}

/** Tools for an AI agent in the browser. A browser without WebMCP gets no more than this file. */
export default webTools();

/**
 * Adds your own tools to the default ones. In `components/WebMcp.client.ts`:
 * `export default webTools([{ name: "check_status", description: "Says whether the service works", run: () => status() }])`
 */
export function webTools(own: PageTool[] = []): Behavior {
	return behavior("html[data-pc-webmcp]", (_, { signal }) => {
		const registry = (window as { toolManager?: Registry }).toolManager ?? (document as { modelContext?: Registry }).modelContext;
		if (!registry) {
			return;
		}
		// The tools come after what a reader sees. Browsers with WebMCP all know requestIdleCallback.
		const ready = new Promise((done) => requestIdleCallback(done)).then(async () => (await import("./web-tools")).registerTools(own, signal));
		ready.catch(console.warn);
		registry.waitForToolsUntil?.(ready);
	});
}
