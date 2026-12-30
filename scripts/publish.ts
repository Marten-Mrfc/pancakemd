import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { SCOPE, TARGETS } from "./targets";

/**
 * Publishes the packed files that release.yml made: bun scripts/publish.ts <folder> [--dry-run]
 * The engines go first. A version that is already on npm is skipped, so a release that stopped halfway can run again.
 *
 * npm only takes a release from GitHub Actions for a package that exists and trusts the workflow. So a new package needs
 * one run on your own computer, with --trust. It asks you to sign in when that is needed.
 */
const REPOSITORY = "Marten-Mrfc/pancakemd";
const WORKFLOW = "release.yml";
/** `npm trust` came with 11.15. One exact version, because npx takes an older npm that fits a range, and Bun refuses a `^` on Windows. */
const NPM_WITH_TRUST = "npm@11.21.3";

const { values, positionals } = parseArgs({ options: { "dry-run": { type: "boolean" }, trust: { type: "boolean" } }, allowPositionals: true });
const folder = positionals[0];
if (!folder) {
	console.error("Name the folder with the packed files: bun scripts/publish.ts <folder>");
	process.exit(1);
}

function run(...command: string[]): boolean {
	return Bun.spawnSync(command, { stdio: ["inherit", "inherit", "inherit"] }).success;
}

/** What a command prints, or nothing when it fails. */
async function answer(...command: string[]): Promise<string> {
	const child = Bun.spawn(command, { stdio: ["ignore", "pipe", "ignore"] });
	const text = await new Response(child.stdout).text();
	return (await child.exited) === 0 ? text.trim() : "";
}

/** `pancakemd-linux-x64-gnu-0.1.0.tgz` is `@pancakemd/linux-x64-gnu`, and `pancakemd-0.1.0.tgz` is `pancakemd`. */
const files = readdirSync(folder).filter((file) => file.endsWith(".tgz"));
const packages = [...TARGETS.map((target) => target.name), ""].map((system) => {
	const start = system ? `pancakemd-${system}-` : "pancakemd-";
	const found = files.filter((file) => file.startsWith(start) && /^\d/.test(file.slice(start.length)));
	if (found.length !== 1) {
		console.error(`expected one ${start}<version>.tgz in ${folder}, found ${found.length}`);
		process.exit(1);
	}
	// npm takes `folder/file.tgz` for a repository on GitHub, and a full path for a file.
	return { name: system ? `${SCOPE}/${system}` : "pancakemd", version: found[0]!.slice(start.length, -".tgz".length), file: resolve(folder, found[0]!) };
});

if (values.trust && !(await answer("npm", "whoami")) && !run("npm", "login")) {
	process.exit(1);
}

const isOnNpm = async ({ name, version }: { name: string; version: string }) => (await answer("npm", "view", `${name}@${version}`, "version", "--prefer-online")) !== "";

/** npm shows a big package minutes after it took it. Who installs `pancakemd` before that gets no engine, and npm says nothing. */
async function waitForEngines(): Promise<void> {
	const engines = packages.filter(({ name }) => name !== "pancakemd");
	const end = Date.now() + 15 * 60_000;
	while (!(await Promise.all(engines.map(isOnNpm))).every(Boolean)) {
		if (Date.now() > end) {
			console.error("npm does not show all engines after 15 minutes, so pancakemd is not published. Run this again later.");
			process.exit(1);
		}
		await Bun.sleep(10_000);
	}
}

const published = await Promise.all(packages.map(isOnNpm));
for (const [index, { name, version, file }] of packages.entries()) {
	if (published[index]) {
		console.log(`${name}@${version} is already published`);
		continue;
	}
	if (name === "pancakemd" && !values["dry-run"] && !values.trust) {
		await waitForEngines();
	}
	// npm shows a new package only after some minutes and refuses it a second time, which must not stop the trust.
	if (!run("npm", "publish", file, "--access", "public", ...(values["dry-run"] ? ["--dry-run"] : [])) && !values.trust) {
		process.exit(1);
	}
}

if (values.trust) {
	const refused = packages.filter(({ name }) => {
		const trust = ["trust", "github", name, "--file", WORKFLOW, "--repo", REPOSITORY, "--allow-publish", "--yes"];
		return !run("npx", "--yes", NPM_WITH_TRUST, ...trust, ...(values["dry-run"] ? ["--dry-run"] : []));
	});
	if (refused.length > 0) {
		console.error(`not trusted yet: ${refused.map(({ name }) => name).join(", ")}`);
		process.exit(1);
	}
}
