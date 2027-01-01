type Answer = (button: HTMLElement | null) => void;

/** Everything after the first answer. Few readers give one, so only they load this. */
export function feedbackForm(form: HTMLFormElement, signal: AbortSignal): Answer {
	const more = form.querySelector<HTMLElement>(".pc-feedback-more");
	const message = form.querySelector("textarea");
	const status = form.querySelector<HTMLElement>(".pc-feedback-status");
	const answers = form.querySelectorAll<HTMLButtonElement>("[name=helpful]");
	if (!more || !message || !status) {
		return () => {};
	}
	let helpful = "";

	const send = async (withMessage: boolean): Promise<boolean> => {
		const data = new FormData(form);
		data.set("helpful", helpful);
		if (!withMessage) {
			data.delete("message");
		}
		status.textContent = "";
		const sent = "pcDev" in form.dataset || (await post(form.action, data));
		status.textContent = (sent ? status.dataset.thanks : status.dataset.failed) ?? "";
		return sent;
	};

	const sendMessage = async () => {
		const isEmpty = !message.value.trim();
		message.ariaInvalid = `${isEmpty}`;
		if (isEmpty) {
			status.textContent = status.dataset.empty ?? "";
			message.focus();
		} else if (await send(true)) {
			more.hidden = true;
			status.tabIndex = -1;
			status.focus();
		}
	};

	more.querySelector("button")?.addEventListener("click", sendMessage, { signal });

	return async (answer) => {
		if (!(answer instanceof HTMLButtonElement) || answer.value === helpful) {
			return;
		}
		const before = helpful;
		helpful = answer.value;
		mark();
		if (await send(false)) {
			document.dispatchEvent(new CustomEvent("pancakemd:event", { detail: { name: "feedback", data: { helpful: helpful === "yes" } } }));
			more.hidden = false;
			return;
		}
		helpful = before;
		mark();
	};

	function mark(): void {
		for (const button of answers) {
			button.setAttribute("aria-pressed", String(button.value === helpful));
		}
	}
}

/** Another website often does not let a page read its answer, so only a failed connection counts as an error there. */
async function post(url: string, data: FormData): Promise<boolean> {
	try {
		const body = new URLSearchParams([...data].map(([name, value]) => [name, String(value)]));
		const response = await fetch(url, { method: "POST", body, mode: "no-cors", credentials: "omit", keepalive: true });
		return response.ok || response.type === "opaque";
	} catch {
		return false;
	}
}
