import { type addresses, color, info, rows, success } from "../log";
import { qrLines } from "../qr";
import { canCopy, copy, hyperlink, restoreTerminal } from "../terminal";

export interface Key {
	key: string;
	/** What it does, in one word for the list below the address. */
	name: string;
	description: string;
	run: () => unknown;
}

const INTERRUPT = "\x03";
const END = "\x04";
const SUSPEND = "\x1a";

/** One line with every key, such as "o open  r restart". */
export function keyLine(keys: Key[]): string {
	return [...keys, { key: "q", name: "quit" }].map(({ key, name }) => `${color.accent(key)}\u00a0${color.dim(name)}`).join("  ");
}

/** Keys for the address of a server: to copy it, and to open it on a phone. */
export function addressKeys({ local, network }: ReturnType<typeof addresses>): Key[] {
	const copyAddress = () => {
		copy(local);
		success(`Copied ${local}`);
	};
	return [
		...(canCopy() ? [{ key: "y", name: "copy", description: "Copy the address", run: copyAddress }] : []),
		{ key: "p", name: "phone", description: "Show a code that opens the site on your phone", run: () => showCode(network[0] ?? (new URL(local).hostname === "localhost" ? undefined : local)) },
	];
}

function showCode(address: string | undefined): void {
	if (!address) {
		info(`Your phone cannot reach this address. Start again with ${color.accent("--host")} for a code to scan`);
		return;
	}
	const lines = qrLines(address) ?? [];
	console.log(`\n${lines.map((line) => `    ${line}\n`).join("")}\n    ${color.dim("Scan this on the same network, or open")} ${color.accent(hyperlink(address, address))}\n`);
}

/** Runs a key when it is pressed, without Enter. Returns what stops listening. */
export async function listenToKeys(keys: Key[]): Promise<() => void> {
	const input = process.stdin;
	if (!(await isInForeground())) {
		return () => {};
	}
	let busy = false;
	const stop = () => {
		input.off("data", pressed);
		input.setRawMode(false);
		input.pause();
	};
	const interrupt = () => {
		stop();
		restoreTerminal();
		if (process.platform === "win32") {
			process.exit(0);
		}
		// To everything that was started with this command, as the terminal does it.
		process.kill(0, "SIGINT");
	};
	const press = async (key: string) => {
		if (key === INTERRUPT || key === END) {
			return interrupt();
		}
		if (key === SUSPEND && process.platform !== "win32") {
			input.setRawMode(false);
			process.once("SIGCONT", () => input.setRawMode(true));
			process.kill(0, "SIGTSTP");
			return;
		}
		if (key === "\r" || key === "\n") {
			console.log("");
			return;
		}
		if (key === "q") {
			stop();
			process.exit(0);
		}
		if (key === "h" || key === "?") {
			showKeys(keys);
			return;
		}
		const found = keys.find((item) => item.key === key.toLowerCase());
		if (!found || busy) {
			return;
		}
		busy = true;
		try {
			await found.run();
		} catch (error) {
			console.log(`  ${color.red("✗")} ${(error as Error).message}\n`);
		} finally {
			busy = false;
		}
	};
	const pressed = (data: Buffer | string) => void press(String(data));
	input.setRawMode(true);
	input.resume();
	input.on("data", pressed);
	return stop;
}

function showKeys(keys: Key[]): void {
	console.log("");
	rows([...keys, { key: "h", description: "Show these keys" }, { key: "q", description: "Stop" }].map(({ key, description }) => ({ name: key, text: description })));
	console.log("");
}

/** A command that was started with `&` would be stopped by the system as soon as it asks for a key. */
async function isInForeground(): Promise<boolean> {
	if (process.platform === "win32") {
		return true;
	}
	try {
		const command = Bun.spawn(["ps", "-o", "pgid=,tpgid=", "-p", String(process.pid)], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
		const [own, front] = (await new Response(command.stdout).text()).trim().split(/\s+/);
		return own === undefined || front === undefined || own === front;
	} catch {
		return true;
	}
}
