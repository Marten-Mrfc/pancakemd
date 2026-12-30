import { expect, spyOn, test } from "bun:test";
import { behavior } from "pancakemd/client";
import { createSync } from "../../packages/pancakemd/src/client/runtime";

function fakePage(...elements: { isConnected: boolean }[]) {
	const root = { querySelectorAll: () => elements.filter((element) => element.isConnected) };
	return { elements, root: root as unknown as ParentNode };
}

test("sets up each element once and cleans up when it leaves", () => {
	const { elements, root } = fakePage({ isConnected: true });
	const log: string[] = [];
	const sync = createSync(
		[
			[
				"Demo",
				behavior(".demo", (element, { signal }) => {
					const id = elements.indexOf(element);
					log.push(`setup ${id}`);
					signal.addEventListener("abort", () => log.push(`abort ${id}`));
					return () => log.push(`cleanup ${id}`);
				}),
			],
		],
		root,
	);
	sync();
	sync();
	expect(log).toEqual(["setup 0"]);
	(elements[0] as { isConnected: boolean }).isConnected = false;
	elements.push({ isConnected: true });
	sync();
	sync();
	expect(log).toEqual(["setup 0", "abort 0", "cleanup 0", "setup 1"]);
});

test("one failing script does not stop the others", () => {
	const errors = spyOn(console, "error").mockImplementation(() => {});
	const { root } = fakePage({ isConnected: true });
	let ran = false;
	createSync(
		[
			["Crash", behavior("*", () => { throw new Error("boom"); })],
			["Wrong", {} as never],
			["Off", null],
			["Fine", behavior("*", () => { ran = true; })],
		],
		root,
	)();
	expect(ran).toBe(true);
	expect(errors.mock.calls.map(([message]) => message)).toEqual([
		"[pancakemd] Wrong.client must export behavior(selector, setup) as default",
		"[pancakemd] Crash.client failed",
	]);
	errors.mockRestore();
});
