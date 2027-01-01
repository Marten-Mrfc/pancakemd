import { behavior, t } from "pancakemd/client";
import { type Sources, colouredLines, playgroundPage } from "./playground-page";

/** After the last key. */
const PAUSE = 300;
/** Lines of output to keep, for a script that never stops. */
const MOST = 200;

interface Block {
	language: keyof Sources;
	area: HTMLTextAreaElement;
	/** With the colours of the build. */
	first: { html: string; text: string };
	show: (html: string) => void;
}

export default behavior(".pc-playground", (root, { signal }) => {
	const place = root.querySelector<HTMLElement>(".pc-playground-result");
	const reset = root.querySelector<HTMLButtonElement>(".pc-playground-reset");
	const blocks = [...root.querySelectorAll<HTMLElement>(".pc-code")].flatMap((figure) => editable(figure) ?? []);
	if (!place || !reset || blocks.length === 0) {
		return;
	}
	const log = document.createElement("pre");
	log.className = "pc-playground-log";
	log.setAttribute("role", "log");
	log.setAttribute("aria-label", t("output"));
	log.tabIndex = 0;
	const words = [["name", t("output")], ["hint", t("playground.hint")]].map(([name = "", text = ""]) => {
		const element = document.createElement("span");
		element.className = `pc-playground-${name}`;
		element.textContent = text;
		return element;
	});
	reset.before(...words);
	let page: HTMLIFrameElement | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const textOf = (language: keyof Sources) => blocks.filter((block) => block.language === language).map(({ area }) => area.value).join("\n");
	/** A new frame each time, so that nothing of the code before it is left. */
	const run = () => {
		const style = getComputedStyle(root);
		const next = document.createElement("iframe");
		next.className = "pc-playground-page";
		next.title = t("output");
		next.setAttribute("sandbox", "allow-scripts");
		next.srcdoc = playgroundPage(
			{ html: textOf("html"), css: textOf("css"), js: textOf("js") },
			{ dark: isDark(root), font: style.fontFamily, color: style.color, background: getComputedStyle(place).backgroundColor, accent: style.getPropertyValue("--pc-accent").trim() || "auto" },
		);
		log.replaceChildren();
		if (page) {
			page.replaceWith(next);
		} else {
			place.append(next, log);
		}
		page = next;
	};
	const later = () => {
		clearTimeout(timer);
		timer = setTimeout(run, PAUSE);
	};

	for (const { area, language, first, show } of blocks) {
		area.addEventListener(
			"input",
			() => {
				show(area.value === first.text ? first.html : colouredLines(area.value, language));
				reset.hidden = blocks.every((block) => block.area.value === block.first.text);
				later();
			},
			{ signal },
		);
		area.addEventListener("keydown", (event) => keepIndent(event, area), { signal });
	}
	reset.addEventListener(
		"click",
		() => {
			for (const { area, first, show } of blocks) {
				area.value = first.text;
				show(first.html);
			}
			reset.hidden = true;
			blocks.find(({ area }) => area.offsetParent)?.area.focus({ preventScroll: true });
			run();
		},
		{ signal },
	);
	addEventListener(
		"message",
		({ source, data }) => {
			if (source !== page?.contentWindow || typeof data?.pcPlayground !== "string" || typeof data.text !== "string") {
				return;
			}
			const line = document.createElement("div");
			line.dataset.level = data.pcPlayground;
			line.textContent = data.text || " ";
			log.append(line);
			if (log.childElementCount > MOST) {
				log.firstElementChild?.remove();
			}
		},
		{ signal },
	);
	// Chrome does not scroll to a frame that gets the focus and has nothing in it to operate.
	addEventListener("blur", () => document.activeElement === page && page?.scrollIntoView({ block: "nearest" }), { signal });
	const theme = new MutationObserver(() => page && run());
	theme.observe(document.documentElement, { attributeFilter: ["data-pc-theme"] });
	matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => page && run(), { signal });
	const near = new IntersectionObserver(
		([entry]) => {
			if (entry?.isIntersecting) {
				near.disconnect();
				run();
			}
		},
		{ rootMargin: "400px" },
	);
	near.observe(root);
	return () => {
		words.forEach((element) => element.remove());
		near.disconnect();
		theme.disconnect();
		clearTimeout(timer);
	};
});

/** Puts a text field over the code, with the same letters in the same places. */
function editable(figure: HTMLElement): Block | undefined {
	const code = figure.querySelector<HTMLElement>(".pc-pre > code");
	const name = figure.dataset.lang?.toLowerCase() ?? "";
	if (!code) {
		return undefined;
	}
	const lines = document.createElement("span");
	lines.append(...code.childNodes);
	const text = lines.textContent.replace(/\n$/, "");
	const area = document.createElement("textarea");
	area.className = "pc-playground-edit";
	area.value = text;
	area.spellcheck = false;
	area.autocapitalize = "off";
	area.autocomplete = "off";
	area.setAttribute("aria-label", t("playground.edit", { language: name.toUpperCase().replace("JAVASCRIPT", "JS") }));
	code.append(lines, area);
	const show = (html: string) => {
		lines.innerHTML = html;
	};
	return { language: name.startsWith("j") ? "js" : (name as "html" | "css"), area, first: { html: lines.innerHTML, text }, show };
}

/** A new line starts as far in as the one before it. Tab keeps moving to the next control. */
function keepIndent(event: KeyboardEvent, area: HTMLTextAreaElement): void {
	if (event.key !== "Enter" || event.isComposing || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
		return;
	}
	const before = area.value.slice(0, area.selectionStart);
	const indent = /(?:^|\n)([ \t]*)[^\n]*$/.exec(before)?.[1] ?? "";
	const unit = indent.startsWith(" ") || /\n {2}/.test(area.value) ? "  " : "\t";
	event.preventDefault();
	// The only way to add text that undo knows about.
	document.execCommand("insertText", false, `\n${indent}${/[{([]\s*$/.test(before) ? unit : ""}`);
}

function isDark(element: HTMLElement): boolean {
	const theme = document.documentElement.dataset.pcTheme;
	return theme ? theme === "dark" : getComputedStyle(element).colorScheme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches;
}
