import { OTHER_ICONS } from "./icon-names";
import { iconShape } from "./icons";
import { escape } from "./jsx-runtime";
import type { Slot } from "./types";

/** Kinds of asides that other tools have, with the one that looks the same here. */
const KINDS: Record<string, string> = { default: "tip", error: "danger", check: "success", secondary: "note", question: "info", destructive: "danger", warn: "warning" };

type Adopt = (slot: Slot) => void;

const aside =
	(variant?: string): Adopt =>
	(slot) => {
		const written = String(variant ?? slot.props.type ?? slot.props.intent ?? "note").toLowerCase();
		slot.name = "Aside";
		slot.props = { ...slot.props, variant: KINDS[written] ?? written };
	};
const as =
	(name: string, props: Record<string, unknown> = {}): Adopt =>
	(slot) => {
		slot.name = name;
		slot.props = { ...props, ...slot.props } as Slot["props"];
	};

/** Our file tree reads a list. */
const inList: Adopt = (slot) => {
	slot.children = { ...slot.children, html: `<ul>${slot.children?.html ?? ""}</ul>` };
};

/** Components of Docusaurus, Starlight, Nextra, Mintlify and Fumadocs, by the name that a page uses. */
const ADOPTED = new Map<string, Adopt>([
	["Admonition", aside()],
	["Callout", aside()],
	["Note", aside("note")],
	["Info", aside("info")],
	["Tip", aside("tip")],
	["Check", aside("success")],
	["Warning", aside("warning")],
	["Caution", aside("caution")],
	["Danger", aside("danger")],
	["TabItem", (slot) => as("Tab", { label: slot.props.value })(slot)],
	["Accordion", as("Details")],
	["Expandable", as("Details")],
	["ResponseField", as("Field")],
	["ParamField", (slot) => as("Field", { name: slot.props.path ?? slot.props.query ?? slot.props.body ?? slot.props.header })(slot)],
	["Prompt", (slot) => as("Details", { label: slot.props.description ?? "Prompt" })(slot)],
	["Tile", as("Card")],
	["Youtube", (slot) => as("VideoPlayer", { src: `https://www.youtube.com/watch?v=${slot.props.id}`, alt: "Video" })(slot)],
	[
		"Tree",
		(slot) => {
			as("FileTree")(slot);
			inList(slot);
		},
	],
	["CardGroup", as("Cards")],
	["CardGrid", as("Cards")],
	[
		"LinkCard",
		(slot) => {
			as("Card")(slot);
			slot.children = { html: escape(String(slot.props.description ?? "")) };
		},
	],
	["LinkButton", (slot) => as("Button", { quiet: slot.props.variant !== undefined && slot.props.variant !== "primary" })(slot)],
]);

/** Components around content that say nothing to a reader. */
const WRAPPERS = new Set([
	"AccordionGroup",
	"Accordions",
	"AppOnly",
	"BrowserOnly",
	"BrowserWindow",
	"ClientOnly",
	"Color",
	"Color.Row",
	"Fragment",
	"Frame",
	"IframeWindow",
	"Listing",
	"PagesOnly",
	"Panel",
	"RequestExample",
	"ResponseExample",
	"Step",
	"View",
	"Visibility",
]);
/** Components that show something from their attributes. */
const WRITTEN: Record<string, (props: Slot["props"], content: string) => string> = {
	AgentsOnly: () => "",
	"Color.Item": ({ name, value }) => `<p>${text(name)} <code>${text(typeof value === "string" ? value : "")}</code></p>`,
	Image: ({ src, srcLight, alt }) => (src || srcLight ? `<img src="${text(src ?? srcLight)}" alt="${text(alt)}">` : ""),
	PipelineTag: () => "",
	TOCInline: () => "",
	Tooltip: ({ tip }, content) => `<abbr title="${text(tip)}">${content}</abbr>`,
	"FileTree.File": ({ name }) => `<li>${text(name)}</li>`,
	"FileTree.Folder": ({ name }, content) => `<li>${text(name)}/${content.trim() && `<ul>${content}</ul>`}</li>`,
	"Tree.File": ({ name }) => `<li>${text(name)}</li>`,
	"Tree.Folder": ({ name }, content) => `<li>${text(name)}/${content.trim() && `<ul>${content}</ul>`}</li>`,
};

const text = (value: unknown) => escape(String(value ?? ""));

/** Turns a component of another tool into PancakeMD's own, when the site has none with that name. */
export function adopt(slot: Slot, has: (name: string) => boolean): void {
	if (slot.kind === "component" && !has(slot.name)) {
		ADOPTED.get(slot.name)?.(slot);
	} else if (slot.name === "FileTree" && slot.children?.slots?.some(({ name }) => name.startsWith("FileTree."))) {
		inList(slot);
	}
}

/** Kinds of `:::` that only another tool has. Projects add ones of their own, such as `:::version-note`. */
export function adoptDirective(slot: Slot, has: (name: string) => boolean): void {
	const known = KINDS[slot.name] ?? /-(note|tip|warning)$/.exec(slot.name)?.[1];
	if (slot.kind === "directive" && known && !has(slot.name)) {
		slot.name = known;
	}
}

/** Gives an icon of another set the name that it has here, and leaves out the ones that are not here. */
export function adoptIcon({ name, kind, props }: Slot): void {
	const key = name === "Icon" && props.name === undefined ? "icon" : name === "Icon" ? "name" : "icon";
	const written = props[key];
	if (kind !== "component" || typeof written !== "string" || iconShape(written)) {
		return;
	}
	const plain = written.replace(/^(?:fa-|lucide:|mdi:|seti:)/, "");
	const known = [OTHER_ICONS[plain], plain].find((icon) => icon && iconShape(icon));
	delete props[key];
	if (known) {
		props[name === "Icon" ? "name" : key] = known;
	}
}

const PICTURE = /\.(?:png|jpe?g|webp|avif|gif|svg)$/i;

/** What a component without content probably shows, from the attributes that such components have everywhere: a video, a link or a picture. */
export function guessed({ name, kind, props }: Slot): string {
	const { href, title, description, src, alt, caption, id } = props;
	if (kind !== "component") {
		return "";
	}
	if (/youtube/i.test(name) && typeof id === "string" && /^[\w-]{11}$/.test(id)) {
		return `<p><a href="https://www.youtube.com/watch?v=${id}">${text(title ?? "YouTube")}</a></p>`;
	}
	if (typeof href === "string" && title) {
		return `<p><a href="${text(href)}">${text(title)}</a>${description ? ` ${text(description)}` : ""}</p>`;
	}
	if (typeof src !== "string" || !PICTURE.test(src)) {
		return "";
	}
	const image = `<img src="${text(src)}" alt="${text(alt ?? title)}">`;
	return caption ? `<figure>${image}<figcaption>${text(caption).replace(/^\*|\*$/g, "")}</figcaption></figure>` : `<p>${image}</p>`;
}

/** What a wrapper of another tool shows, or nothing when it is not one. */
export function unwrapped({ name, kind, props }: Slot, content = ""): string | undefined {
	if (kind !== "component") {
		return undefined;
	}
	const written = WRITTEN[name];
	if (written) {
		return written(props, content);
	}
	if (!WRAPPERS.has(name)) {
		return undefined;
	}
	if (name === "Visibility" && props.for === "agents") {
		return "";
	}
	const title = props.title ? `<h3>${escape(String(props.title))}</h3>` : "";
	const number = props.number ? `Listing ${props.number}` : "";
	const caption = [number, props.caption ?? ""].filter(Boolean).join(": ");
	return `${title}${content}${caption && `<p>${escape(caption)}</p>`}`;
}
