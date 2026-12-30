import { behavior } from "pancakemd/client";

/** Sends the answer at once, and the message when the reader writes one. In `pancakemd dev` nothing is sent. */
export default behavior<HTMLFormElement>(".pc-feedback", (form, { signal }) => {
	const template = form.querySelector("template");
	template?.replaceWith(template.content);
	let loaded: Promise<ReturnType<typeof import("./feedback-form").feedbackForm>> | undefined;
	form.addEventListener(
		"submit",
		(event) => {
			event.preventDefault();
			const { submitter } = event;
			loaded ??= import("./feedback-form").then((module) => module.feedbackForm(form, signal));
			loaded.then(
				(answer) => answer(submitter),
				() => {
					loaded = undefined;
					const status = form.querySelector<HTMLElement>(".pc-feedback-status");
					if (status) {
						status.textContent = status.dataset.failed ?? "";
					}
				},
			);
		},
		{ signal },
	);
});
