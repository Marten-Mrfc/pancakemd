import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { type HtmlNode, parseHtml, plainText } from "pancakemd/theme/lib/html";
import { PANCAKE } from "./home/pancake";
import { markdownBlocks } from "./home/source";

const Icon = component("Icon");

/** Each file of the example site, with the name that its page has in the sidebar. */
const FILES = [
	["guide/", "Guide"],
	["install.md", "Install"],
	["first-job.md", "Your first job"],
	["retries.md", "Retries"],
	["scheduling.md", "Scheduling"],
	["testing.md", "Testing"],
	["reference/", "Reference"],
	["cli.md", "Command line"],
	["queue.md", "queue"],
	["blog/", "Blog"],
	["kettle-2.md", "Kettle 2.0"],
	["safe-to-repeat.md", "Jobs that are safe to run twice"],
] as const;
const CURRENT = "retries.md";
/** The rest of the page is one click away, on the example site. */
const SHOWN = 5;

const LABEL = "One page of an example site. Above a line it is finished, with a sidebar, search and a table of contents. Below the line it is still the Markdown file it was made from.";

/**
 * One page twice in the same place: what PancakeMD makes of it above a line, and its Markdown below. The line goes down
 * with the scrolling. Takes the file as a code block, the same file as content, and a caption. Every block of Markdown
 * shares a row with its result, so nothing moves when the line passes.
 */
export default function Proof(props: ComponentProps, context: RenderContext) {
	const nodes = parseHtml(props.children?.value ?? "").filter((node) => node.tag !== "script");
	const code = nodes[0];
	const caption = nodes.at(-1);
	const blocks = nodes.slice(1, -1);
	const [head = [], ...source] = markdownBlocks(code?.outer ?? "");
	if (source.length !== blocks.length) {
		context.warn(`<Proof> has ${source.length} blocks of Markdown and ${blocks.length} of the page`, "Give it the same file twice, and then one paragraph");
	}
	const field = (name: string) => head.map(plainText).find((line) => line.startsWith(`${name}: `))?.slice(name.length + 2);
	return (
		<figure class="proof">
			<div class="sheet" role="img" aria-label={LABEL}>
				<div class="sheet-layer sheet-page" inert>
					<div class="sheet-bar">
						<b>Kettle</b>
						<span class="sheet-search">
							<Icon name="search" /> Search <kbd>Ctrl K</kbd>
						</span>
						<Icon name="sun" />
					</div>
					<ul class="sheet-side">{FILES.map(([file, name]) => <li class={kind(file)}>{name}</li>)}</ul>
					<div class="sheet-block sheet-title">
						<div class="sheet-h1">{field("title")}</div>
						<p>{field("description")}</p>
					</div>
					{blocks.slice(0, SHOWN).map((block) => <div class="sheet-block pc-content">{raw(asText(block))}</div>)}
					<div class="sheet-toc">
						<b>On this page</b>
						{blocks.filter(({ tag }) => tag === "h2").map(({ inner }) => <span>{plainText(inner)}</span>)}
					</div>
				</div>
				<div class="sheet-layer sheet-source" inert>
					<div class="sheet-bar">content/guide/{CURRENT}</div>
					<ul class="sheet-side">{FILES.map(([file]) => <li class={kind(file)}>{file}</li>)}</ul>
					{[head, ...source.slice(0, SHOWN)].map((lines) => <pre class="sheet-block">{raw(lines.join(""))}</pre>)}
				</div>
				<div class="sheet-line">
					<b class="sheet-get">You get</b>
					<b class="sheet-write">You write</b>
					{raw(PANCAKE)}
				</div>
			</div>
			<input class="sheet-range" type="range" min="0" max="100" value="50" aria-label="How much of the page is finished" />
			<figcaption>{raw(caption?.inner ?? "")}</figcaption>
			<script>{raw(`(${String(follow)})(document.currentScript.parentElement)`)}</script>
		</figure>
	);
}

/** Sent to the page as text. Lets the visitor move the line. Until then it goes along with the scrolling, in CSS. */
function follow(root: HTMLElement): void {
	const sheet = root.querySelector<HTMLElement>(".sheet");
	const line = root.querySelector<HTMLElement>(".sheet-line");
	const range = root.querySelector<HTMLInputElement>(".sheet-range");
	if (!sheet || !line || !range) {
		return;
	}
	const hold = (share: number) => {
		const kept = Math.min(1, Math.max(0, share));
		root.dataset.held = "";
		sheet.style.setProperty("--at", `calc(var(--sheet) * ${kept})`);
		range.value = String(Math.round(kept * 100));
	};
	const move = ({ clientY }: MouseEvent) => {
		const box = sheet.getBoundingClientRect();
		hold((clientY - box.top) / box.height);
	};
	sheet.addEventListener("click", move);
	range.addEventListener("input", () => hold(range.valueAsNumber / 100));
	range.addEventListener("focus", () => {
		const at = Number.parseFloat(getComputedStyle(sheet).getPropertyValue("--at"));
		range.value = String(Math.round((at / sheet.offsetHeight) * 100));
	});
	line.addEventListener("pointerdown", (event) => {
		event.preventDefault();
		line.setPointerCapture(event.pointerId);
		range.focus({ preventScroll: true });
	});
	line.addEventListener("pointermove", (event) => line.hasPointerCapture(event.pointerId) && move(event));
}

function kind(file: string): string | undefined {
	if (file.endsWith("/")) {
		return "sheet-folder";
	}
	return file === CURRENT ? "sheet-here" : undefined;
}

/** The copy in the picture must not add headings and anchors to the outline of the home page. */
function asText({ tag, inner, outer }: HtmlNode ): string {
	return tag === "h2" ? `<div class="sheet-h2">${plainText(inner)}</div>` : outer.replace(/ id="[^"]*"/g, "");
}
