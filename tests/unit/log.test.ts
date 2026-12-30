import { expect, test } from "bun:test";
import { bar, wrap } from "../../packages/pancakemd/src/log";
import { LOGO_WIDTH, logo } from "../../packages/pancakemd/src/mark";
import { START } from "../support/cli";

function withWidth<T>(columns: number, work: () => T): T {
	const before = process.stdout.columns;
	process.stdout.columns = columns;
	try {
		return work();
	} finally {
		process.stdout.columns = before;
	}
}

const TEXT = "Fetch the whole history, with fetch-depth: 0 in GitHub Actions or git fetch --unshallow";

test("a long text breaks between words, with later lines below the first", () => {
	const lines = withWidth(50, () => wrap(TEXT, 6)).split("\n");
	expect(lines.length).toBeGreaterThan(1);
	expect(lines.every((line, i) => line.length + (i === 0 ? 6 : 0) < 50)).toBe(true);
	expect(lines.slice(1).every((line) => /^ {6}\S/.test(line))).toBe(true);
	expect(lines.map((line) => line.trim()).join(" ")).toBe(TEXT);
});

test("a text stays on one line in a pipe, and keeps the lines it has", () => {
	expect(withWidth(0, () => wrap(TEXT, 6))).toBe(TEXT);
	expect(withWidth(50, () => wrap(`${TEXT}\n  at x.ts`, 6))).toBe(`${TEXT}\n  at x.ts`);
});

test("a bar fills its width, and the smallest one shows", () => {
	expect(bar(1, 4)).toBe("━━━━");
	expect(bar(2, 4)).toBe("━━━━");
	expect(bar(0.4, 4)).toBe("━╸");
	expect(bar(0, 4)).toBe("╸");
});

test("the help names every command, with colours only where they are wanted", () => {
	const { FORCE_COLOR: _force, ...rest } = process.env;
	const help = (args: string[], env: Record<string, string>) =>
		Bun.spawnSync([...START, ...args], { env: { ...rest, ...env } }).stdout.toString();
	const plain = help(["--help"], { NO_COLOR: "1" });
	const commands = ["dev", "build", "preview", "check", "new", "migrate", "eject", "mcp", "doctor"];
	expect(commands.filter((name) => !new RegExp(`^    ${name} `, "m").test(plain))).toEqual([]);
	expect(plain).not.toContain("\x1b");
	expect(help(["build", "--help"], { FORCE_COLOR: "1", NO_COLOR: "" })).toContain("▀");
});

test("the logo is three lines of one width, and closes its colours", () => {
	const lines = logo();
	expect(lines.map((line) => Bun.stringWidth(line))).toEqual([LOGO_WIDTH, LOGO_WIDTH, LOGO_WIDTH]);
	for (const line of lines) {
		expect(line.lastIndexOf("49m") + line.lastIndexOf("39m")).toBeGreaterThan(line.lastIndexOf("▀"));
	}
});
