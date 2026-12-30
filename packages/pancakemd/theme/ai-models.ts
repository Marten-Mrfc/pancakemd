import type { Job } from "./ai-box";

/** What the browser says about its model for a job, in the order of getting ready. */
export type ModelState = "unavailable" | "downloadable" | "downloading" | "available";

interface CreateOptions {
	[option: string]: unknown;
	signal?: AbortSignal;
	monitor?(monitor: EventTarget): void;
}

export interface SummaryModel {
	inputQuota: number;
	measureInputUsage(text: string): Promise<number>;
	summarizeStreaming(text: string, options: { signal: AbortSignal; context?: string }): AsyncIterable<string>;
	destroy(): void;
}

export interface ChatModel {
	/** In tokens, of about four characters. */
	contextWindow?: number;
	promptStreaming(text: string, options: { signal: AbortSignal }): AsyncIterable<string>;
	destroy(): void;
}

interface Factory<Model> {
	availability(options: object): Promise<ModelState>;
	create(options: CreateOptions): Promise<Model>;
}

/** https://developer.chrome.com/docs/ai/built-in-apis */
interface BuiltIn {
	Summarizer?: Factory<SummaryModel>;
	LanguageModel?: Factory<ChatModel>;
}

const builtIn = () => globalThis as BuiltIn;
const language = () => (document.documentElement.lang || "en").split("-")[0] as string;

const summaryOptions = () => ({ type: "key-points", format: "markdown", length: "medium", expectedInputLanguages: [language()], outputLanguage: language() });

const chatOptions = () => {
	const text = [{ type: "text", languages: [...new Set(["en", language()])] }];
	return { expectedInputs: text, expectedOutputs: [{ type: "text", languages: [language()] }] };
};

/** Unavailable also when the model does not know the language of the page. */
export async function modelState(job: Job): Promise<ModelState> {
	const { Summarizer, LanguageModel } = builtIn();
	const asked = job === "summary" ? Summarizer?.availability(summaryOptions()) : LanguageModel?.availability(chatOptions());
	return (await asked) ?? "unavailable";
}

/** Whether the model itself still has to come. With the model there, a job can need a small addition to it, and that is no reason to ask. */
export async function isLargeDownload(job: Job, state: ModelState): Promise<boolean> {
	return state === "downloadable" && (job === "ask" || (await modelState("ask")) !== "available");
}

/** Downloads the model when it is not there yet, which a browser only does right after a click. */
export function summaryModel(signal: AbortSignal, onProgress: (part: number) => void): Promise<SummaryModel> {
	const { Summarizer } = builtIn();
	return Summarizer ? Summarizer.create({ ...summaryOptions(), signal, monitor: progress(onProgress) }) : Promise.reject(new Error("no Summarizer"));
}

export function chatModel(instructions: string, signal: AbortSignal, onProgress: (part: number) => void): Promise<ChatModel> {
	const { LanguageModel } = builtIn();
	const initialPrompts = [{ role: "system", content: instructions }];
	return LanguageModel ? LanguageModel.create({ ...chatOptions(), initialPrompts, signal, monitor: progress(onProgress) }) : Promise.reject(new Error("no LanguageModel"));
}

export function languageName(): string {
	return new Intl.DisplayNames(["en"], { type: "language" }).of(language()) ?? "English";
}

function progress(onProgress: (part: number) => void): (monitor: EventTarget) => void {
	return (monitor) => monitor.addEventListener("downloadprogress", (event) => onProgress((event as ProgressEvent).loaded));
}
