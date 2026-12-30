import type { t as Texts } from "pancakemd/client";
import { type ChatModel, type SummaryModel, chatModel, isLargeDownload, languageName, modelState, summaryModel } from "./ai-models";
import { type Block, type Inline, blocksOf, readableBy } from "./ai-text";
import { browserDocs, currentMarkdown, siteBase } from "./browser-docs";
import { announce } from "./clipboard";
import { sectionOf } from "./docs-sections";

export type Job = "summary" | "ask";

interface Source {
	title: string;
	href: string;
	text: string;
}

/** Pages that the model reads for one question, and the most characters of each. */
const SOURCES = 3;
const LONGEST_SOURCE = 4_000;
const LONGEST_PAGE = 40_000;
/** Characters in a token, on the low side. */
const TOKEN = 3;
/** The part of what the model can hold that one question may take, so that earlier answers stay in it. */
const SHARE = 0.4;

const boxes = new Map<Job, () => void>();
let made = 0;

/** Given by the script of the page. This file cannot import it, because the build tools also read the files of the theme. */
let t: typeof Texts;

export function openAiBox(job: Job, title: string, texts: typeof Texts): void {
	t = texts;
	const known = boxes.get(job) ?? createBox(job, title);
	boxes.set(job, known);
	known();
}

/** A window that keeps its answers while the page is open. Returns what opens it. */
function createBox(job: Job, title: string): () => void {
	const id = `pc-assist-${++made}`;
	const close = element("button", "pc-assist-close", "×");
	close.type = "button";
	close.ariaLabel = t("assist.close");
	const heading = element("h2", "pc-assist-title", title);
	heading.id = id;
	const log = element("div", "pc-assist-log");
	const bar = element("div", "pc-assist-bar");
	bar.append(heading, close);
	const dialog = element("dialog", "pc-assist");
	dialog.setAttribute("aria-labelledby", id);
	dialog.setAttribute("closedby", "any");
	dialog.append(bar, log, element("p", "pc-assist-note", t("assist.note")));
	document.body.append(dialog);

	let running: AbortController | undefined;
	/** A request that is stopped leaves what it has. */
	const run = async (work: (signal: AbortSignal) => Promise<void>) => {
		const own = new AbortController();
		running?.abort();
		running = own;
		dialog.toggleAttribute("data-pc-busy", true);
		try {
			await work(own.signal);
		} catch (error) {
			if (!own.signal.aborted) {
				console.warn("[pancakemd] the AI of the browser failed", error);
				const box = log.querySelector(".pc-assist-download");
				const problem = t(box ? "assist.download.failed" : "assist.failed");
				box?.remove();
				log.append(element("p", "pc-assist-problem", problem));
				announce(problem);
			}
		} finally {
			if (running === own) {
				running = undefined;
				dialog.toggleAttribute("data-pc-busy", false);
			}
		}
	};
	close.addEventListener("click", () => dialog.close());
	dialog.addEventListener("close", () => {
		// A download goes on, so that the answer is there when the reader comes back.
		if (!log.querySelector(".pc-assist-download")) {
			running?.abort();
		}
	});

	const start = job === "summary" ? summary(log, run) : questions(dialog, log, run, () => running?.abort());
	let isDone = false;
	const begin = async () => {
		log.replaceChildren();
		const state = await modelState(job);
		const go = async (onProgress = showDownload(log)) => {
			isDone = await start(onProgress);
			log.querySelector(".pc-assist-download")?.remove();
		};
		if (state === "available") {
			await go(() => {});
		} else if (await isLargeDownload(job, state)) {
			askForDownload(dialog, log, () => void go());
		} else {
			await go();
		}
	};
	return () => {
		dialog.showModal();
		if (!isDone && !running) {
			void begin();
		}
	};
}

type Run = (work: (signal: AbortSignal) => Promise<void>) => Promise<void>;
/** Whether it worked, so that it does not have to happen again when the window opens the next time. */
type Start = (onProgress: (part: number) => void) => Promise<boolean>;

/** Several gigabytes are not something to begin without saying so, and without another way. */
function askForDownload(dialog: HTMLDialogElement, log: HTMLElement, begin: () => void): void {
	const facts = element("ul", "");
	facts.append(...[t("assist.download.size"), t("assist.download.once"), t("assist.download.remove")].map((text) => element("li", "", text)));
	const start = element("button", "pc-assist-send", t("assist.download.start"));
	const skip = element("button", "pc-assist-skip", t("assist.download.skip"));
	start.type = "button";
	skip.type = "button";
	start.addEventListener("click", begin);
	skip.addEventListener("click", () => dialog.close());
	const buttons = element("div", "pc-assist-choice");
	buttons.append(start, skip);
	const box = downloadBox(log);
	box.append(element("h3", "pc-assist-heading", t("assist.download.title")), element("p", "", t("assist.download.why")), facts, buttons, ...otherAssistants());
	box.focus();
}

/** The links from the menu of the page, for a reader who does not want the download. */
function otherAssistants(): HTMLElement[] {
	const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("[data-pc-assistant]"), ({ href, dataset }) => {
		const link = element("a", "", dataset.pcAssistant);
		link.href = href;
		link.target = "_blank";
		link.rel = "noopener";
		return link;
	});
	if (links.length === 0) {
		return [];
	}
	const line = element("p", "pc-assist-instead", `${t("assist.download.instead")} `);
	line.append(...links.flatMap((link, i) => (i === 0 ? [link] : [", ", link])));
	return [line];
}

/** Returns what shows how far the download is. The box goes away with the first answer. */
function showDownload(log: HTMLElement): (part: number) => void {
	const text = element("p", "pc-assist-heading", t("assist.download.ready"));
	const bar = element("progress", "");
	bar.ariaLabel = t("assist.download.ready");
	const box = downloadBox(log);
	box.append(text, bar, element("p", "", t("assist.download.carry")));
	box.focus();
	const percent = new Intl.NumberFormat(document.documentElement.lang || undefined, { style: "percent" });
	return (part) => {
		if (part >= 1) {
			// Unpacking and loading, of which the browser does not say how far it is.
			bar.removeAttribute("value");
			text.textContent = t("assist.download.ready");
			return;
		}
		bar.value = part;
		text.textContent = t("assist.download.busy", { part: percent.format(part) });
	};
}

function downloadBox(log: HTMLElement): HTMLElement {
	const box = element("div", "pc-assist-download");
	box.tabIndex = -1;
	log.replaceChildren(box);
	return box;
}

function summary(log: HTMLElement, run: Run): Start {
	let isDone = false;
	return async (onProgress) => {
		await run(async (signal) => {
			const working = waiting(log);
			let model: SummaryModel | undefined;
			try {
				const page = readableBy((await currentMarkdown()) ?? "", LONGEST_PAGE);
				model = await summaryModel(signal, onProgress);
				const used = await model.measureInputUsage(page);
				const text = used > model.inputQuota ? readableBy(page, Math.floor((page.length * model.inputQuota * 0.95) / used)) : page;
				const answer = element("div", "pc-assist-answer");
				log.replaceChildren(answer);
				await write(answer, model.summarizeStreaming(text, { signal, context: `A page of documentation: ${document.title}` }));
				isDone = true;
			} finally {
				working.remove();
				model?.destroy();
			}
		});
		return isDone;
	};
}

function questions(dialog: HTMLElement, log: HTMLElement, run: Run, stop: () => void): Start {
	const docs = browserDocs();
	const hasSearch = document.querySelector(".pc-search") !== null;
	const form = element("form", "pc-assist-form");
	const input = element("input", "");
	input.type = "text";
	input.name = "question";
	input.autocomplete = "off";
	input.maxLength = 500;
	input.placeholder = t("assist.question");
	input.ariaLabel = t("assist.question");
	const send = element("button", "pc-assist-send", t("assist.send"));
	const cancel = element("button", "pc-assist-stop", t("assist.stop"));
	cancel.type = "button";
	form.append(input, send, cancel);
	let model: ChatModel | undefined;

	cancel.addEventListener("click", () => {
		stop();
		input.focus();
	});
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		const question = input.value.trim();
		if (!question) {
			return;
		}
		input.value = "";
		const answer = element("div", "pc-assist-answer");
		log.append(element("p", "pc-assist-question", question));
		void run(async (signal) => {
			const working = waiting(log);
			try {
				const longest = Math.floor((model?.contextWindow ?? 4_000) * TOKEN * SHARE);
				const found = hasSearch ? await sourcesFor(question, longest) : [await openPage(longest)];
				if (found.length === 0) {
					log.append(element("p", "pc-assist-answer", t("assist.none")));
					announce(t("assist.none"));
					return;
				}
				const excerpts = found.map(({ title, text }) => `<page title="${title}">\n${text}\n</page>`).join("\n\n");
				const chunks = model?.promptStreaming(`${excerpts}\n\nQuestion: ${question}`, { signal });
				if (!chunks) {
					throw new Error("the model is gone");
				}
				log.append(answer);
				await write(answer, chunks, () => working.remove());
				log.append(sourceList(found));
			} finally {
				working.remove();
			}
		});
	});

	async function sourcesFor(question: string, longest: number): Promise<Source[]> {
		const { pages } = await docs.search(question);
		const each = Math.min(LONGEST_SOURCE, Math.floor(longest / SOURCES));
		const read = pages.slice(0, SOURCES).map(async ({ title, url, hits }) => {
			const whole = await docs.read(url);
			if (whole === undefined) {
				return [];
			}
			const parts = hits.slice(0, 2).map(({ heading }) => (heading && sectionOf(whole, heading)) || whole);
			const text = [...new Set(parts.length > 0 ? parts : [whole])].map((part) => readableBy(part, Math.floor(each / Math.max(1, parts.length)))).join("\n\n");
			return [{ title, text, href: `${siteBase()}${hits[0]?.url ?? url}` }];
		});
		return (await Promise.all(read)).flat();
	}

	return async (onProgress) => {
		await run(async (signal) => {
			const working = waiting(log);
			try {
				model = await chatModel(instructions(docs.title), signal, onProgress);
				log.after(form);
				input.focus();
			} finally {
				working.remove();
			}
		});
		return dialog.contains(form);
	};
}

async function openPage(longest: number): Promise<Source> {
	return { title: document.title, href: location.pathname, text: readableBy((await currentMarkdown()) ?? "", longest) };
}

const instructions = (title: string) =>
	`You answer questions about ${title}. Each question comes with parts of its documentation. Answer only from those parts, in a few sentences or a short list, in ${languageName()}. When they do not have the answer, say that the documentation does not tell. Copy names, options and code exactly. Do not make up links.`;

function sourceList(sources: Source[]): HTMLElement {
	const list = element("ul", "");
	for (const { title, href } of sources) {
		const link = element("a", "", title);
		link.href = href;
		const item = element("li", "");
		item.append(link);
		list.append(item);
	}
	const box = element("div", "pc-assist-sources");
	box.append(element("p", "", t("assist.sources")), list);
	return box;
}

function waiting(log: HTMLElement): HTMLElement {
	const line = element("p", "pc-assist-busy", t("assist.busy"));
	log.append(line);
	line.scrollIntoView({ block: "nearest" });
	return line;
}

/** Shows an answer while the model writes it, and reads it out when it is complete. */
async function write(target: HTMLElement, chunks: AsyncIterable<string>, onFirst = () => {}): Promise<void> {
	let text = "";
	let frame = 0;
	const draw = () => {
		frame = 0;
		target.replaceChildren(...blocksOf(text).map(blockElement));
		target.scrollIntoView({ block: "end" });
	};
	for await (const chunk of chunks) {
		if (!text) {
			onFirst();
		}
		text += chunk;
		frame ||= requestAnimationFrame(draw);
	}
	cancelAnimationFrame(frame);
	draw();
	announce(target.textContent);
}

/** Only text of the model ends up in the page, never HTML. */
function blockElement(block: Block): HTMLElement {
	if (block.kind === "code") {
		const code = element("pre", "", block.text);
		code.tabIndex = 0;
		return code;
	}
	if (block.kind === "list") {
		const list = element(block.ordered ? "ol" : "ul", "");
		list.append(...block.items.map((item) => withInline(element("li", ""), item)));
		return list;
	}
	return withInline(element("p", block.kind === "title" ? "pc-assist-heading" : ""), block.text);
}

function withInline<E extends HTMLElement>(target: E, parts: Inline[]): E {
	target.append(...parts.map(([text, kind]) => (kind ? element(kind, "", text) : text)));
	return target;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, name: string, text = ""): HTMLElementTagNameMap[K] {
	const made = document.createElement(tag);
	if (name) {
		made.className = name;
	}
	made.textContent = text;
	return made;
}
