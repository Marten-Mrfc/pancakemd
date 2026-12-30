import { existsSync } from "node:fs";
import { basename } from "node:path";

interface Editor {
	/** What its command needs to open a file at a place. */
	args: (path: string, line: number, column: number) => string[];
	/** The start of an address that opens a file in it, for an editor that has one. */
	address?: string;
	/** Its name in the Applications folder of a Mac, where the command is not always installed. */
	app?: string;
}

const plain: Editor["args"] = (path, line, column) => [`${path}:${line}:${column}`];
const vscode: Editor["args"] = (path, line, column) => ["-g", ...plain(path, line, column)];
const jetbrains: Editor["args"] = (path, line) => ["--line", String(line), path];

/** Editors that open their own window. One that needs the terminal would fight with the dev server for it. */
const EDITORS: Partial<Record<string, Editor>> = {
	code: { args: vscode, address: "vscode://file", app: "Visual Studio Code" },
	"code-insiders": { args: vscode, address: "vscode-insiders://file", app: "Visual Studio Code - Insiders" },
	codium: { args: vscode, address: "vscodium://file", app: "VSCodium" },
	cursor: { args: vscode, address: "cursor://file", app: "Cursor" },
	windsurf: { args: vscode, address: "windsurf://file", app: "Windsurf" },
	zed: { args: plain, address: "zed://file", app: "Zed" },
	subl: { args: plain },
	webstorm: { args: jetbrains },
	phpstorm: { args: jetbrains },
	idea: { args: jetbrains },
};

function editorOf(command: string | undefined): [string, Editor] | undefined {
	const program = command?.trim().split(/\s+/)[0];
	const editor = program && EDITORS[basename(program).replace(/\.(cmd|exe)$/i, "")];
	return editor ? [program, editor] : undefined;
}

/** The editors to try, first the ones the user asks for. */
function candidates(): [string, Editor][] {
	const { PANCAKEMD_EDITOR, VISUAL, EDITOR } = process.env;
	return [PANCAKEMD_EDITOR, VISUAL, EDITOR, ...Object.keys(EDITORS)].flatMap((command) => {
		const found = editorOf(command);
		return found ? [found] : [];
	});
}

export function findEditor(): { path: string; args: Editor["args"] } | undefined {
	for (const [command, { args }] of candidates()) {
		const path = Bun.which(command);
		if (path) {
			return { path, args };
		}
	}
	return undefined;
}

/** The start of the addresses of the editor in PANCAKEMD_EDITOR. */
export function chosenAddress(): string | undefined {
	return editorOf(process.env.PANCAKEMD_EDITOR)?.[1].address;
}

/** The start of the addresses of the first editor on this computer that has them. */
export function installedAddress(): string | undefined {
	const isMac = process.platform === "darwin";
	return candidates().find(([command, { address, app }]) => address && (Bun.which(command) || (isMac && app && existsSync(`/Applications/${app}.app`))))?.[1].address;
}
