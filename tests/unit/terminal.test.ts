import { expect, test } from "bun:test";
import { qrCode } from "../../packages/pancakemd/src/qr";
import { featuresOf } from "../../packages/pancakemd/src/terminal";

test("a terminal gets what it can show", () => {
	expect(featuresOf({ WT_SESSION: "1" }, "win32")).toMatchObject({ links: true, wavy: true, progress: true, clipboard: true, messages: 777 });
	expect(featuresOf({ TERM_PROGRAM: "vscode", WT_SESSION: "1" })).toMatchObject({ links: true, progress: true, messages: 99 });
	expect(featuresOf({ TERM_PROGRAM: "zed" })).toMatchObject({ links: true, wavy: true, progress: false });
	expect(featuresOf({ TERM: "xterm-kitty" }).links).toBe(true);
	expect(featuresOf({ VTE_VERSION: "7600" })).toMatchObject({ links: true, clipboard: false });
	expect(featuresOf({}, "win32")).toMatchObject({ links: true, progress: true, wavy: false });
});

test("a terminal that is not known, a build service and tmux get nothing", () => {
	for (const env of [{}, { TERM: "xterm-256color" }, { TERM_PROGRAM: "Apple_Terminal" }, { VTE_VERSION: "4600" }, { TERM_PROGRAM: "vscode", CI: "1" }, { WT_SESSION: "1", TMUX: "x" }]) {
		expect(Object.values(featuresOf(env, "linux")).some(Boolean)).toBe(false);
	}
});

test("a QR code has the size for its text, and stays as a reader of such codes understood it", () => {
	const dots = qrCode("http://192.168.1.20:4321/");
	expect(dots?.length).toBe(25);
	expect(Bun.hash((dots ?? []).map((row) => row.map(Number).join("")).join("\n")).toString(16)).toBe("affd6281fc5376a5");
	expect(qrCode("x".repeat(200))).toBeUndefined();
});
