import { behavior, t } from "pancakemd/client";
import { copy } from "./clipboard";
import { scrollBox } from "./scroll-box";

export default behavior(".pc-code", (figure, { signal }) => {
	const pre = figure.querySelector<HTMLElement>(".pc-pre");
	const button = figure.querySelector<HTMLButtonElement>(".pc-copy:not(.pc-wrap)");
	if (!pre) {
		return;
	}
	button?.addEventListener("click", () => void copy(source(pre), button), { signal });
	const label = figure.querySelector(".pc-code-title")?.textContent || t("code");
	const wrap = pre.matches("[data-wrap]") ? undefined : wrapButton(pre, signal);
	const onResize = (isWide: boolean) => {
		if (isWide) {
			figure.querySelector(".pc-code-tools")?.prepend(wrap ?? "");
		} else if (!pre.matches("[data-wrap]")) {
			wrap?.remove();
		}
	};
	scrollBox(pre, { label, onResize }, signal);
	return () => wrap?.remove();
});

/** A page only gets this button on blocks with lines that do not fit. */
function wrapButton(pre: HTMLElement, signal: AbortSignal): HTMLButtonElement {
	const button = document.createElement("button");
	const label = t("code.wrap");
	button.type = "button";
	button.className = "pc-copy pc-wrap";
	button.title = label;
	button.setAttribute("aria-label", label);
	button.setAttribute("aria-pressed", "false");
	const toggle = () => {
		const isOn = pre.toggleAttribute("data-wrap");
		button.setAttribute("aria-pressed", String(isOn));
		for (const line of pre.querySelectorAll<HTMLElement>(".pc-line")) {
			line.style.setProperty("--pc-indent", `${indent(line.textContent)}ch`);
		}
	};
	button.addEventListener("click", toggle, { signal });
	return button;
}

/** The same count as `indent` in crates/core/src/code/render.rs. */
function indent(line: string): number {
	const space = /^[ \t]*/.exec(line)?.[0] ?? "";
	const tabs = space.split("\t").length - 1;
	return Math.min(24, space.length + tabs * 3) + (tabs > 0 ? 2 : 0);
}

/** What a reader wants to paste: without removed lines, diff headers and the output of commands. */
export function source(pre: HTMLElement): string {
	const lines = [...pre.querySelectorAll<HTMLElement>(".pc-line")];
	const wanted = lines.filter((line) => !line.matches('[data-mark="del"], [data-out], [data-hunk]'));
	return (wanted.length > 0 ? wanted : lines)
		.map((line) => line.textContent)
		.join("")
		.replace(/\n$/, "");
}
