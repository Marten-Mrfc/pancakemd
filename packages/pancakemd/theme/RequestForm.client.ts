import { behavior } from "pancakemd/client";
import { copy } from "./clipboard";
import type { RequestWords } from "./RequestForm";
import { credential, curlText, type FilledRequest, isText, jsonTokens, type RequestValue, readable, readObject, requestUrl, sizeText } from "./request";

type Control = HTMLInputElement | HTMLSelectElement;

const LONGEST_ANSWER = 200_000;
/** Longer answers have no colours, because each word takes a range. */
const LONGEST_COLOURED = 50_000;
const KEPT = "pc-request-keys";

/** Uses form.pc-request-form[data-method][data-path] with controls that say in data-name and data-in where they go. */
export default behavior<HTMLFormElement>(".pc-request-form", (form, { signal, reducedMotion }) => {
	const words = JSON.parse(form.dataset.words ?? "{}") as RequestWords;
	const find = <E extends HTMLElement>(name: string) => form.querySelector<E>(`.pc-request-${name}`);
	const status = find("status");
	const result = find("result");
	const note = find("note");
	const answer = find("answer");
	const output = form.querySelector<HTMLElement>(".pc-request-content > pre");
	const copyAnswer = form.querySelector<HTMLButtonElement>(".pc-request-content > .pc-copy");
	const send = find<HTMLButtonElement>("send");
	const headers = form.querySelector(".pc-request-headers > pre");
	const body = find<HTMLTextAreaElement>("body");
	const server = find<Control>("server");
	const address = find("url");
	const keep = form.querySelector<HTMLInputElement>(".pc-request-keep > input");
	const controls = [...form.querySelectorAll<Control>("[data-in]")];
	const fields = body ? [...controls, body] : controls;
	const secrets = controls.filter((control) => control.matches(".pc-request-secret"));
	let running: AbortController | undefined;
	let savedUrl = "";

	const say = (tone: string, title = "", facts = "") => {
		if (status) {
			const strong = document.createElement("strong");
			strong.textContent = title;
			status.dataset.pcTone = tone;
			status.replaceChildren(...(title ? [strong, facts] : []));
		}
	};
	const setRunning = (controller: AbortController | undefined) => {
		running = controller;
		if (send) {
			send.textContent = controller ? words.cancel : words.send;
		}
	};
	const show = async (response: Response, started: number) => {
		const content = await response.blob();
		const time = Math.round(performance.now() - started);
		const { lang } = document.documentElement;
		const title = `${response.status} ${response.statusText}`.trim();
		const facts = `${new Intl.NumberFormat(lang).format(time)} ms, ${sizeText(content.size, lang)}`;
		say(response.ok ? "success" : "danger", title, ` ${facts}`);
		if (headers) {
			headers.textContent = [...response.headers].map(([name, value]) => `${name}: ${value}`).join("\n");
		}
		if (!output || !answer) {
			return;
		}
		URL.revokeObjectURL(savedUrl);
		answer.hidden = false;
		const hasText = content.size > 0 && isText(content.type);
		if (copyAnswer) {
			copyAnswer.hidden = !hasText;
		}
		if (content.size === 0) {
			output.textContent = words.empty;
			return;
		}
		if (!hasText) {
			output.replaceChildren(saveLink(content));
			return;
		}
		const text = await content.text();
		output.textContent = text.length > LONGEST_ANSWER ? text.slice(0, LONGEST_ANSWER) : readable(text);
		colour(output);
		if (text.length > LONGEST_ANSWER) {
			output.prepend(`${words.cut} `, saveLink(content), "\n\n");
		}
	};
	const saveLink = (content: Blob) => {
		// Opened in a tab instead of saved, HTML from the API would run as a page of this site.
		savedUrl = URL.createObjectURL(new Blob([content], { type: "application/octet-stream" }));
		const link = document.createElement("a");
		link.href = savedUrl;
		link.download = "answer";
		link.textContent = words.save;
		return link;
	};
	const run = async () => {
		const controller = new AbortController();
		const started = performance.now();
		if (answer) {
			answer.hidden = true;
		}
		if (note) {
			note.hidden = true;
		}
		let request: Request;
		try {
			request = toRequest(fill());
		} catch (error) {
			say("danger", `${words.invalid} ${String((error as Error).message)}`);
			return;
		}
		say("note");
		setRunning(controller);
		try {
			await show(await fetch(request, { signal: AbortSignal.any([controller.signal, signal]) }), started);
		} catch {
			say("danger", controller.signal.aborted ? "" : words.failed);
		} finally {
			setRunning(undefined);
			// On a phone the answer is below the fields.
			result?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "instant" : "smooth" });
		}
	};
	const values = (from = controls) => from.flatMap((control) => read(control) ?? []);
	const url = (from: RequestValue[]) => requestUrl(server?.value ?? "", form.dataset.path ?? "", from, location.href);
	const fill = (): FilledRequest => {
		const filled = values();
		const sent = filled.filter((field) => field.in === "header").map(({ name, value }): [string, string] => [name, String(value)]);
		const fields = filled.filter((field) => field.in === "part" || field.in === "form");
		const text = body?.value.trim() ? body.value : undefined;
		if (text !== undefined) {
			sent.push(["Content-Type", body?.dataset.type ?? ""]);
		}
		return {
			method: form.dataset.method ?? "GET",
			url: url(filled),
			headers: sent,
			body: text,
			form:
				text === undefined && fields.length > 0
					? { isMultipart: fields[0]?.in === "part", fields: fields.map(({ name, value }) => [name, value]) }
					: undefined,
		};
	};
	const check = () => {
		if (body?.dataset.json !== undefined) {
			body.setCustomValidity(!body.value.trim() || isJson(body.value) ? "" : words.json);
		}
		for (const control of controls.filter((field) => field.dataset.type === "object")) {
			control.setCustomValidity(!control.value || readObject(control.value) ? "" : words.object);
		}
		const wrong = fields.filter((control) => !control.validity.valid);
		fields.forEach(explain);
		wrong[0]?.focus();
		return wrong.length === 0;
	};
	/** Says below the field what is wrong with it, in the language of the page, for as long as it is wrong. */
	const explain = (control: Control | HTMLTextAreaElement) => {
		const known = document.getElementById(`${control.id}-error`);
		const { valid, valueMissing } = control.validity;
		const about = document.getElementById(`${control.id}-about`)?.id ?? "";
		if (valid) {
			known?.remove();
			control.removeAttribute("aria-invalid");
			about ? control.setAttribute("aria-describedby", about) : control.removeAttribute("aria-describedby");
			return;
		}
		const error = known ?? document.createElement("p");
		error.id = `${control.id}-error`;
		error.className = "pc-request-error";
		error.textContent = valueMissing ? words.missing : control.validationMessage;
		control.after(error);
		control.setAttribute("aria-invalid", "true");
		control.setAttribute("aria-describedby", `${error.id} ${about}`.trim());
	};
	/** The address as it will be sent. A key in it stays out of sight. */
	const showAddress = () => {
		try {
			const base = requestUrl(server?.value ?? "", "", [], location.href).replace(/\/$/, "");
			const full = url(values(controls.filter((control) => !secrets.includes(control))));
			if (address) {
				address.textContent = full.slice(base.length).replace(/%7B/gi, "{").replace(/%7D/gi, "}");
			}
		} catch {
			return;
		}
	};
	const keyName = (control: Control) => `${server?.value} ${control.dataset.name} ${control.dataset.prefix}`;
	const keepKeys = () => {
		const kept = readKept();
		for (const control of secrets) {
			delete kept[keyName(control)];
			if (keep?.checked && control.value) {
				kept[keyName(control)] = control.value;
			}
		}
		writeKept(kept);
	};
	const useKept = () => {
		const kept = readKept();
		for (const control of secrets) {
			const value = kept[keyName(control)];
			if (value && keep) {
				control.value = value;
				keep.checked = true;
			}
		}
	};

	// The form checks itself on submit, so that a message goes away as soon as the text is right.
	form.noValidate = true;
	form.addEventListener(
		"input",
		(event) => {
			const control = event.target as Control;
			control.setCustomValidity("");
			if (control.ariaInvalid) {
				explain(control);
			}
			if (control === keep || (keep?.checked && secrets.includes(control))) {
				keepKeys();
			}
			if (control === server && keep?.checked) {
				useKept();
			}
			showAddress();
		},
		{ signal },
	);
	form.addEventListener(
		"submit",
		(event) => {
			event.preventDefault();
			if (running) {
				running.abort();
				return;
			}
			if (check()) {
				void run();
			}
		},
		{ signal },
	);
	form.addEventListener(
		"keydown",
		(event) => {
			if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
				event.preventDefault();
				form.requestSubmit();
			}
		},
		{ signal },
	);
	const curl = find<HTMLButtonElement>("curl");
	curl?.addEventListener("click", () => check() && void copy(curlText(fill()), curl), { signal });
	copyAnswer?.addEventListener("click", () => void copy(output?.textContent ?? "", copyAnswer), { signal });
	useKept();
	showAddress();
	return () => URL.revokeObjectURL(savedUrl);
});

function toRequest({ method, url, headers, body, form }: FilledRequest): Request {
	const content = form && (form.isMultipart ? new FormData() : new URLSearchParams());
	for (const [name, value] of form?.fields ?? []) {
		(content as FormData).append(name, value);
	}
	return new Request(url, { method, headers, ...((body ?? content) === undefined ? {} : { body: body ?? content }) } as RequestInit);
}

function read(control: Control): RequestValue | undefined {
	const { name = "", in: place = "", type, prefix, joined, deep } = control.dataset;
	const file = control instanceof HTMLInputElement ? control.files?.[0] : undefined;
	if (type === "file") {
		return file && { name, in: place, value: file };
	}
	if (!control.value) {
		return undefined;
	}
	const value = prefix === undefined ? control.value : credential(control.value, prefix);
	return { name, in: place, value, type, joined: joined !== undefined, deep: deep !== undefined };
}

/** Colours words without an element for each of them. */
function colour(output: HTMLElement): void {
	const text = output.firstChild;
	const ranges = { key: new Highlight(), string: new Highlight(), constant: new Highlight() };
	if (text instanceof Text && text.data.length <= LONGEST_COLOURED) {
		for (const { kind, start, end } of jsonTokens(text.data)) {
			ranges[kind].add(new StaticRange({ startContainer: text, startOffset: start, endContainer: text, endOffset: end }));
		}
	}
	for (const [kind, highlight] of Object.entries(ranges)) {
		CSS.highlights.set(`pc-request-${kind}`, highlight);
	}
}

/** Only for this tab, and only when the reader asked for it. */
function readKept(): Record<string, string> {
	try {
		return JSON.parse(sessionStorage.getItem(KEPT) ?? "{}") as Record<string, string>;
	} catch {
		return {};
	}
}

function writeKept(kept: Record<string, string>): void {
	try {
		if (Object.keys(kept).length > 0) {
			sessionStorage.setItem(KEPT, JSON.stringify(kept));
		} else {
			sessionStorage.removeItem(KEPT);
		}
	} catch {
		return;
	}
}

function isJson(text: string): boolean {
	try {
		JSON.parse(text);
		return true;
	} catch {
		return false;
	}
}
