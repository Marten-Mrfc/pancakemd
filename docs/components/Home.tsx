import { readFileSync } from "node:fs";
import { type LayoutProps, raw } from "pancakemd";
import { splitLead } from "pancakemd/theme/lib/actions";
import { parseHtml } from "pancakemd/theme/lib/html";
import font from "./home/archivo.woff2" with { type: "file" };
import css from "./home/home.css" with { type: "text" };
import { PANCAKE } from "./home/pancake";
import { unfold } from "./home/unfold";

/** 6 kB inside the page, so the title never waits for a request or changes its shape. */
const FACE = `@font-face{font-family:"PancakeMD Home";src:url(data:font/woff2;base64,${readFileSync(font).toString("base64")}) format("woff2");font-display:block}`;

/** A sign beside each title to copy its address is as large as the title here. */
const ANCHOR = /<a class="pc-anchor"[^>]*>(.*?)<\/a>/g;

/** A narrow screen breaks the title here only. */
const HALVES = / (?=into )/;

/** The home page of PancakeMD: what it does, shown at once, and then what somebody wants to know before trying it. */
export default function Home({ page, content }: LayoutProps) {
	const { actions, command, rest } = splitLead(content.value.replaceAll(ANCHOR, "$1"));
	const [terms, proof] = parseHtml(rest.slice(0, rest.indexOf("<h2"))).filter(({ tag }) => tag === "p" || tag === "figure");
	return (
		<div class="home">
			<style>{raw(FACE + css)}</style>
			<div class="hero">
				<div class="hero-text">
					<h1>{page.title.split(HALVES).flatMap((half) => [<span>{half}</span>, " "])}</h1>
					<p class="promise">{page.description}</p>
					<div class="start">
						{raw((actions ?? "").replaceAll("pc-button", "call"))}
						{raw(command ?? "")}
					</div>
					{raw((terms?.outer ?? "").replace("<p", '<p class="terms"'))}
				</div>
				{raw(proof?.outer ?? "")}
			</div>
			<div class="pc-content sections" data-folded>
				{raw(inSections(rest.slice(rest.indexOf("<h2"))))}
			</div>
			<script>{raw(`(${String(unfold)})(document.currentScript.previousElementSibling)`)}</script>
			<noscript>
				<style>{raw("[data-folded] > .part { content-visibility: visible; }")}</style>
			</noscript>
		</div>
	);
}

/** Parts that look different have a name of their own, by what is in them. */
const NAMES = Object.entries({ stages: "part-start", race: "part-speed", facts: "part-facts", live: "part-live", paint: "part-paint", ways: "part-ways", "pc-details": "part-know" });

/** Every heading starts a section, and the paragraph after it belongs to the heading. The last section is the call to begin. */
function inSections(html: string): string {
	return html
		.split(/(?=<h2\b)/)
		.map((part, i, all) => {
			const [title, ...body] = parseHtml(part);
			const intro = body[0]?.tag === "p" && body.length > 1 && !isCall(body[0].inner) ? body.shift() : undefined;
			const name = i === all.length - 1 ? "part-end" : NAMES.find(([inside]) => part.includes(`class="${inside}"`))?.[1];
			const rest = body.map(({ outer, inner }) => (name === "part-end" && isCall(inner) ? outer.replace("<a", '<a class="call"') : outer)).join("");
			return `<section class="part ${name ?? ""}"><div class="part-head">${title?.outer}${intro?.outer ?? ""}</div>${rest}${name === "part-end" ? PANCAKE : ""}</section>`;
		})
		.join("");
}

/** A paragraph that is only a link is a next step. */
function isCall(inner: string): boolean {
	return /^<a\b[^>]*>[^<]*<\/a>$/.test(inner.trim());
}
