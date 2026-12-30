import { expect, test } from "bun:test";
import { join } from "node:path";
import { addressesFor } from "../../packages/pancakemd/src/file-link";
import { START } from "../support/cli";

const ZED = "zed://file";
const CODE = "vscode://file";
const PAGE = "/docs/my page#1.md";
const PATH = "/docs/my%20page%231.md";

function addressIn(env: Record<string, string>, { chosen, installed }: { chosen?: string; installed?: string } = {}): string | undefined {
	return addressesFor(env, { chosen, installed: () => installed })?.(PAGE, 12, 5);
}

test("the terminals of Zed and VS Code open a file themselves, at the line", () => {
	expect(addressIn({ TERM_PROGRAM: "zed" }, { installed: CODE })).toBe(`file://${PATH}:12:5`);
	expect(addressIn({ TERM_PROGRAM: "vscode" }, { installed: ZED })).toBe(`file://${PATH}#12:5`);
});

test("another terminal names the editor, and the one in PANCAKEMD_EDITOR wins", () => {
	expect(addressIn({ TERM_PROGRAM: "ghostty" }, { installed: CODE })).toBe(`${CODE}${PATH}:12:5`);
	expect(addressIn({ TERM_PROGRAM: "ghostty" }, { chosen: ZED, installed: CODE })).toBe(`${ZED}${PATH}:12:5`);
	expect(addressIn({ TERM_PROGRAM: "vscode" }, { chosen: ZED })).toBe(`${ZED}${PATH}:12:5`);
	expect(addressIn({ TERM_PROGRAM: "ghostty" })).toBe(`file://${PATH}`);
});

test("a folder and a file without a place get a plain address", () => {
	const addresses = addressesFor({}, { installed: () => CODE });
	expect(addresses?.("/docs/dist")).toBe("file:///docs/dist");
	expect(addressesFor({ TERM_PROGRAM: "vscode" }, { installed: () => CODE })?.("/docs/dist")).toBe("file:///docs/dist");
});

test("a file on another computer opens only in the editor that is connected to it", () => {
	const SSH_CONNECTION = "10.0.0.1 1 10.0.0.2 22";
	expect(addressIn({ SSH_CONNECTION, TERM_PROGRAM: "ghostty" }, { installed: CODE })).toBeUndefined();
	expect(addressIn({ SSH_CONNECTION, TERM_PROGRAM: "vscode" }, { chosen: ZED })).toBe(`file://${PATH}#12:5`);
});

test("Windows finds a file inside WSL", () => {
	const env = { WT_SESSION: "1", WSL_DISTRO_NAME: "Ubuntu" };
	expect(addressIn(env, { installed: CODE })).toBe(`vscode://vscode-remote/wsl+Ubuntu${PATH}:12:5`);
	expect(addressIn(env)).toBe(`file://wsl.localhost/Ubuntu${PATH}`);
});

test("a problem opens its file, and a pipe or a plain terminal gets no links", () => {
	const root = join(import.meta.dir, "../../examples/kitchen-sink");
	const { FORCE_COLOR: _color, NO_COLOR: _none, CI: _ci, SSH_CONNECTION: _ssh, PANCAKEMD_EDITOR: _editor, ...rest } = process.env;
	const check = (env: Record<string, string>) => {
		const { stdout, stderr } = Bun.spawnSync([...START, "doctor", root], { env: { ...rest, TERM_PROGRAM: "zed", ...env } });
		return stdout.toString() + stderr.toString();
	};
	expect(check({ FORCE_COLOR: "1", FORCE_HYPERLINK: "1" })).toContain(`\x1b]8;;${Bun.pathToFileURL(join(root, "pancakemd.config.ts"))}:1\x1b\\`);
	expect(check({ FORCE_COLOR: "1" })).not.toContain("\x1b]8");
	expect(check({})).not.toContain("\x1b]8");
	expect(check({ NO_COLOR: "1", FORCE_HYPERLINK: "1" })).not.toContain("\x1b]8");
});
