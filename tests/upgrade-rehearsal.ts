/**
 * The whole way from PancakeMD 0.1.1 on npm to this code, as a user goes it: bun tests/upgrade-rehearsal.ts
 * Needs the engine (bun run build:native), Node, npm, git and internet. `platforms.yml` also runs it on Windows and macOS.
 */
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import manifest from "../packages/pancakemd/package.json";
import { nativePackage } from "../packages/pancakemd/src/native";
import { programName } from "../scripts/targets";

const OLD = "0.1.1";
const NOW = manifest.version;
/** This code under a higher number, to go on from what is installed and runs at that moment. */
const NEXT = "99.0.0";
const NPM = "https://registry.npmjs.org";
const ROOT = join(import.meta.dir, "..");
const PACKAGE = join(ROOT, "packages/pancakemd");
const ENGINE = nativePackage();

const work = mkdtempSync(join(tmpdir(), "pancakemd-rehearsal-"));
const site = join(work, "my docs");
const tarballs = new Map<string, Uint8Array<ArrayBuffer>>();
let newest = NOW;

interface Result {
	code: number;
	output: string;
}

async function run(command: string[], cwd = site): Promise<Result> {
	const [name = "", ...args] = command;
	const env = { ...process.env, NO_COLOR: "1", npm_config_registry: server.url.href, npm_config_cache: join(work, "cache"), npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false" };
	const proc = Bun.spawn([Bun.which(name) ?? name, ...args], { cwd, stdin: "ignore", stdout: "pipe", stderr: "pipe", env });
	const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
	console.log(`\n$ ${command.join(" ")}\n${(out + err).trimEnd()}`);
	return { code, output: out + err };
}

async function must(command: string[], cwd?: string): Promise<string> {
	const { code, output } = await run(command, cwd);
	expect(code === 0, `${command.join(" ")} ended with ${code}`);
	return output;
}

function expect(isTrue: boolean, what: string): void {
	if (!isTrue) {
		throw new Error(what);
	}
}

function entry(name: string, version: string): Record<string, unknown> {
	const file = `${name.replace("/", "-")}-${version}.tgz`;
	const own = name === ENGINE ? { os: [process.platform], cpu: [process.arch] } : { bin: manifest.bin, optionalDependencies: { [ENGINE]: version } };
	const integrity = `sha512-${new Bun.CryptoHasher("sha512").update(tarballs.get(file) as Uint8Array<ArrayBuffer>).digest("base64")}`;
	return { name, version, ...own, dist: { tarball: `${server.url}files/${file}`, integrity } };
}

/** npm, with this code as the newest version of PancakeMD. */
const server: Bun.Server<undefined> = Bun.serve({
	port: 0,
	async fetch(request) {
		const path = decodeURIComponent(new URL(request.url).pathname).slice(1);
		const file = tarballs.get(path.replace(/^files\//, ""));
		if (file) {
			return new Response(file);
		}
		const [, name = "", version] = /^(pancakemd|@pancakemd\/[\w-]+)(?:\/([^/]+))?$/.exec(path) ?? [];
		if (name !== "pancakemd" && name !== ENGINE) {
			return Response.redirect(`${NPM}/${path.replace(/^(@[^/]+)\//, "$1%2f")}`);
		}
		const known = (await (await fetch(`${NPM}/${name.replace("/", "%2f")}`)).json()) as { versions: Record<string, unknown>; "dist-tags": Record<string, string>; time: Record<string, string> };
		const added = newest === NOW ? [NOW] : [NOW, NEXT];
		known.versions = { ...known.versions, ...Object.fromEntries(added.map((each) => [each, entry(name, each)])) };
		known["dist-tags"] = { latest: newest };
		if (!version) {
			return Response.json(known);
		}
		return Response.json(known.versions[version === "latest" ? newest : version] ?? {}, { status: known.versions[version] || version === "latest" ? 200 : 404 });
	},
});

/** The packages as a release has them, each under two numbers. */
async function pack(): Promise<void> {
	const made = join(work, "made");
	mkdirSync(made);
	await must(["bun", join(ROOT, "scripts/compile.ts"), "--program", made], ROOT);
	await must(["bun", "pm", "pack", "--destination", made], PACKAGE);
	const packed = readdirSync(made).find((file) => file.endsWith(".tgz")) ?? "";
	const files = await new Bun.Archive(await Bun.file(join(made, packed)).bytes()).files();
	for (const version of [NOW, NEXT]) {
		const main: Record<string, Uint8Array | string> = {};
		for (const [path, file] of files) {
			main[path] = path === "package/package.json" ? JSON.stringify({ ...manifest, version, scripts: {}, optionalDependencies: { [ENGINE]: version } }) : await file.bytes();
		}
		tarballs.set(`pancakemd-${version}.tgz`, await new Bun.Archive(main, { compress: "gzip" }).bytes());
		// npm keeps that the program can be started, which Bun.Archive does not.
		const folder = join(made, version);
		const program = programName(process.platform);
		mkdirSync(folder);
		writeFileSync(join(folder, "package.json"), JSON.stringify({ name: ENGINE, version, main: "pancakemd.node", os: [process.platform], cpu: [process.arch] }));
		copyFileSync(join(PACKAGE, "native/pancakemd.node"), join(folder, "pancakemd.node"));
		copyFileSync(join(made, program), join(folder, program));
		chmodSync(join(folder, program), 0o755);
		await must(["npm", "pack", "--silent"], folder);
		const file = `${ENGINE.replace("/", "-")}-${version}.tgz`;
		tarballs.set(file, await Bun.file(join(folder, file.slice(1))).bytes());
	}
}

function hasProgram(): void {
	const file = join(site, "node_modules", ENGINE, programName(process.platform));
	expect(existsSync(file), `${ENGINE} has no program`);
}

const read = (file: string) => readFileSync(join(site, file), "utf8");
const write = (file: string, text: string) => {
	mkdirSync(dirname(join(site, file)), { recursive: true });
	writeFileSync(join(site, file), text);
};
const installed = () => JSON.parse(read("node_modules/pancakemd/package.json")).version;
const save = (message: string) => must(["git", "-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--quiet", "-am", message]);

function change(file: string, from: string | RegExp, to: string): void {
	const text = read(file);
	expect(text.search(from) !== -1, `${file} has no ${from}`);
	write(file, text.replace(from, () => to));
}

/** The first minutes of somebody who starts with PancakeMD today. */
async function newSite(): Promise<void> {
	await must(["npx", "--yes", "pancakemd@latest", "new", "first docs"], work);
	const folder = join(work, "first docs");
	await must(["npm", "install"], folder);
	await must(["npm", "run", "build"], folder);
	expect(readFileSync(join(folder, "dist/index.html"), "utf8").includes("First docs"), "the new site has no first page");
}

/** A site with each way to change the theme. */
async function oldSite(): Promise<void> {
	write("package.json", JSON.stringify({ name: "my-docs", private: true, scripts: { build: "pancakemd build" }, dependencies: { pancakemd: `^${OLD}` } }, null, 2));
	write(".gitignore", "node_modules\ndist\n");
	write("pancakemd.config.ts", 'export default { title: "My docs", site: "https://docs.example.com", redirects: { "/old": "/guide/" }, accent: undefined };\n'.replace(", accent: undefined", ""));
	write("content/index.md", "---\ntitle: My docs\ndescription: All about lamps.\n---\n\n:::note[Hello]\nRead :color[#16a34a] and the [guide](./guide/index.md).\n:::\n");
	write("content/guide/index.mdx", "# Guide\n\n:::steps\n## Install\n\n```bash\nnpm i lamp\n```\n\n## Light it\n\nDone.\n:::\n\n<Lamp watts={5} />\n");
	write("components/Lamp.tsx", "export default ({ watts }: { watts: number }) => <b class=\"lamp\">{watts} watts</b>;\n");
	write("components/Footer.tsx", 'import { raw, type LayoutProps } from "pancakemd";\nimport Default from "pancakemd/theme/Footer";\nexport default (props: LayoutProps) => <><Default {...props} />{raw("<b>Wrapped</b>")}</>;\n');
	write("components/Aside.css", ".pc-aside { border-radius: 0; }\n");
	await must(["npm", "install"]);
	expect(installed() === OLD, `npm installed ${installed()}`);
	await must(["npx", "pancakemd", "eject", "PageMeta", "Meta", "Color", "--full"]);
	await must(["npx", "pancakemd", "eject", "Search", "--script", "--full"]);
	for (const file of ["PageMeta.tsx", "Meta.tsx", "Color.tsx", "Search.client.ts"]) {
		write(`components/${file}`, `${read(`components/${file}`).trimEnd()}\n\n/* Mine: ${file} */\n`);
	}
	await must(["npx", "pancakemd", "build"]);
	await must(["git", "init", "--quiet"]);
	await must(["git", "add", "."]);
	await save("Before");
}

function checkSite(): void {
	for (const file of ["PageMeta.tsx", "Meta.tsx", "Color.tsx", "Search.client.ts"]) {
		const text = read(`components/${file}`);
		expect(text.includes(`/* Mine: ${file} */`), `${file} lost the change of the user`);
		expect(text.startsWith(`// Copied from pancakemd ${NOW} `), `${file} did not take in the new default`);
		expect(!/^(?:<{7}|>{7})/m.test(text), `${file} has marks of a conflict`);
	}
	expect(read("components/Footer.tsx").includes("Wrapped"), "Footer.tsx changed");
	const html = read("dist/guide/index.html");
	expect(html.includes("5 watts") && html.includes("<b>Wrapped</b>"), "the page misses a component of the site");
}

try {
	await pack();
	await newSite();
	mkdirSync(site);
	await oldSite();

	const first = await must(["npx", "--yes", "pancakemd@latest", "upgrade"]);
	expect(installed() === NOW, `${installed()} is installed after the first upgrade`);
	hasProgram();
	expect(first.includes(`What changed since ${OLD}`), "the news is missing");
	await must(["npx", "pancakemd", "build"]);
	checkSite();
	await save("On this version");

	newest = NEXT;
	await must(["npx", "pancakemd", "upgrade"]);
	expect(installed() === NEXT, `${installed()} is installed after the second upgrade`);
	hasProgram();
	await must(["npx", "pancakemd", "build"]);
	checkSite();
	console.log(`\n✓ From ${OLD} to ${NOW}, and from there to the next version, on ${process.platform}`);
} finally {
	server.stop(true);
	rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
