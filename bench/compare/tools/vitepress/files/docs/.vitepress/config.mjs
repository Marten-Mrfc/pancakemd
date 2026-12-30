import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const docs = join(import.meta.dirname, "../docs");
const title = (file) => /^title: (.*)$/m.exec(readFileSync(file, "utf8"))?.[1] ?? file;

/** VitePress makes no sidebar from folders, so this makes the one that the other tools make by themselves. */
const sidebar = readdirSync(docs).sort().map((folder) => ({
	text: folder,
	items: readdirSync(join(docs, folder)).filter((file) => file.endsWith(".md")).sort().map((file) => ({
		text: title(join(docs, folder, file)),
		link: `/docs/${folder}/${file.slice(0, -3)}`,
	})),
}));

export default { title: "Bench", cleanUrls: true, ignoreDeadLinks: true, themeConfig: { search: { provider: "local" }, sidebar } };
