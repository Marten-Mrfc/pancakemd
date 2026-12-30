import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const KITCHEN_SINK = join(import.meta.dir, "../examples/kitchen-sink");
const PER_GROUP = 20;

/** Shows every tool at once to compare them, which says nothing about the size of a page someone would write. */
const OVERVIEW = join("interactive", "tools.md");

/** Kitchen sink pages, so that a new component is part of the benchmark as soon as it has a page. */
function templates(only: string): string[] {
	const content = join(KITCHEN_SINK, "content");
	return readdirSync(content, { recursive: true, encoding: "utf8" })
		.filter((file) => /\.mdx?$/.test(file) && !/(^|[\\/])index\.mdx?$/.test(file) && file !== OVERVIEW && file.includes(only))
		.sort()
		.map((file) =>
			readFileSync(join(content, file), "utf8")
				.replaceAll("../images/", "../../images/")
				.replaceAll('from="./', 'from="../../data/')
				.replace(/\]\(\.\.?\/[^)]*\.mdx?(?:#[^)]*)?\)/g, "](./index.md)")
				.replace(/((?:to|href)=["']?)\.\.?\/[^"'\s}]*\.mdx?/g, "$1./index.md"),
		);
}

/** Writes a site of the given size and returns the number of pages in it. `only` picks the kitchen sink pages to copy. */
export function generate(site: string, pages: number, only = ""): number {
	const bodies = templates(only);
	rmSync(site, { recursive: true, force: true });
	mkdirSync(join(site, "components"), { recursive: true });
	mkdirSync(join(site, "content"), { recursive: true });
	cpSync(join(KITCHEN_SINK, "variables.yml"), join(site, "variables.yml"));
	cpSync(join(KITCHEN_SINK, "content/images"), join(site, "content/images"), { recursive: true });
	cpSync(join(KITCHEN_SINK, "content/reference"), join(site, "content/data"), { recursive: true, filter: (file) => !file.endsWith(".md") });
	cpSync(join(KITCHEN_SINK, "content/glossary"), join(site, "content/glossary"), { recursive: true });
	writeFileSync(join(site, "package.json"), '{ "name": "bench-site", "private": true }\n');
	writeFileSync(join(site, "pancakemd.config.ts"), 'export default { title: "Bench" };\n');
	writeFileSync(join(site, "components/Probe.tsx"), "export default function Probe() { return null; }\n");
	writeFileSync(join(site, "content/index.md"), "---\ntitle: Bench\n---\n\nHello.\n");
	for (let i = 0; i < pages; i++) {
		const group = String(Math.floor(i / PER_GROUP)).padStart(3, "0");
		const dir = join(site, "content/docs", `g${group}`);
		if (i % PER_GROUP === 0) {
			mkdirSync(dir, { recursive: true });
			cpSync(join(KITCHEN_SINK, "content/code/bulb.example.ts"), join(dir, "bulb.example.ts"));
			writeFileSync(join(dir, "index.md"), `---\ntitle: Group ${group}\n---\n\nGroup landing page.\n`);
		}
		const body = (bodies[i % bodies.length] ?? "").replace(/^title: .*$/m, `title: Page ${i}`);
		writeFileSync(join(dir, `p${String(i).padStart(4, "0")}.mdx`), body);
	}
	// Not at the top, where it would give the first page a sidebar, which a page with only text does not have.
	writeFileSync(join(site, "content/docs/probe.mdx"), "---\ntitle: Probe\ndescription: The component that the benchmark edits.\n---\n\n<Probe />\n");
	const glossary = readdirSync(join(site, "content/glossary")).length;
	return pages + Math.ceil(pages / PER_GROUP) + glossary + 2;
}
