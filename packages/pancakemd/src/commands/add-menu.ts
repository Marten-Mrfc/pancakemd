import { type ResolvedConfig, loadConfig } from "../config";
import { ownConfig } from "../config-edit";
import { banner, color, heading, rows } from "../log";
import { type Section, filesOf, freeSections, print, write } from "./add";
import { askLanguage } from "./add-language";
import { askPage } from "./add-page";
import { addService, freeServices, servicePreview } from "./add-service";
import { BACK, erase } from "./ask";
import { type Group, type Item, choose } from "./choose";
import { KINDS, SERVICES_ABOUT } from "./sections";
import { lines, tree } from "./sketch";

type Chosen = () => Promise<typeof BACK | undefined>;

const PAGE = "One new page, with an outline to fill in";
const LANGUAGE = "Your site in another language";

/** Everything that the site does not have yet. Without a terminal it is only the list. */
export async function askWhat(root: string, canAsk: boolean): Promise<void> {
	const config = await loadConfig(root);
	const sections = freeSections(config);
	const services = freeServices(config, await ownConfig(root));
	banner("add", root);
	if (!canAsk) {
		const list = (title: string, items: [string, string][], note?: string) => {
			if (items.length === 0) {
				return;
			}
			heading(title, note);
			rows(items.map(([name, text]) => ({ name, text })));
			console.log("");
		};
		list("Pages and languages", [["page <path>", PAGE], ["language <code>", LANGUAGE]], "pancakemd add <name>");
		list("Sections", sections.map(({ name, about }) => [name, about]));
		list("Services", services.map((name) => [name, SERVICES_ABOUT[name] ?? ""]));
		return;
	}
	const groups: Group<Chosen>[] = [
		{
			title: "Pages",
			items: [
				{ name: "page", value: () => askPage(root, {}, true), preview: (width) => [color.bold("page"), ...lines(PAGE, width).map(color.dim), "", ...Object.entries(KINDS).filter(([kind]) => kind !== "post").map(([kind, about]) => `${kind.padEnd(17)}${color.dim(about)}`)] },
				{ name: "language", value: () => askLanguage(root, true), preview: (width) => [color.bold("language"), ...lines(LANGUAGE, width).map(color.dim), "", ...lines("Readers switch between languages at the top of each page. A page without a translation shows the original.", width), "", ...tree(["content/nl/index.md"])] },
			],
		},
		{ title: "Sections", items: sections.map((section) => sectionItem(config, section)) },
		{ title: "Services", items: services.map((name) => ({ name, value: () => addService(root, name, { canAsk: true, back: true }), preview: (width) => servicePreview(name, width) })) },
	];
	for (;;) {
		const chosen = await choose("What do you want to add?", groups.filter(({ items }) => items.length > 0));
		if (chosen === BACK || (await chosen()) !== BACK) {
			return;
		}
		erase(1);
	}
}

function sectionItem(config: ResolvedConfig, section: Section): Item<Chosen> {
	const add = async () => {
		console.log("");
		print(config, write(config, [section]));
		return undefined;
	};
	const preview = (width: number) => [color.bold(section.name), ...lines(section.about, width).map(color.dim), color.accent(`${config.base}${section.name}/`), "", ...tree([...filesOf(section).keys()])];
	return { name: section.name, value: add, preview };
}
