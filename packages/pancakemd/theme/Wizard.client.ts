import { behavior, t } from "pancakemd/client";
import { announce } from "./clipboard";
import { remember } from "./client-tools";

const paths = remember<string>();
const COPIED_MS = 1600;
const LEAVE_MS = 150;

/** Uses .pc-wizard with an id, .pc-wizard-step[data-path][data-state] and .pc-wizard-answer[data-to]. */
export default behavior(".pc-wizard", (root, { signal }) => {
	const find = <E extends HTMLElement>(name: string) => root.querySelector<E>(`.pc-wizard-${name}`);
	const steps = new Map([...root.querySelectorAll<HTMLElement>(".pc-wizard-step")].map((step) => [step.dataset.path ?? "", step]));
	const progress = find("progress");
	const trail = find("trail");
	const back = find<HTMLButtonElement>("back");
	const restart = find<HTMLButtonElement>("restart");
	const copy = find<HTMLButtonElement>("copy");
	const storageKey = root.dataset.persist === undefined ? undefined : `pc-wizard:${location.pathname}:${root.id}`;
	const hashStart = `#${root.id}=`;
	let current = "";

	const answerTo = (path: string) => root.querySelector<HTMLElement>(`.pc-wizard-answer[data-to="${CSS.escape(path)}"]`);

	const show = (wanted: string) => {
		let path = wanted;
		while (!steps.has(path)) {
			path = parent(path);
		}
		current = path;
		for (const [key, step] of steps) {
			step.dataset.state = key === path ? "current" : isAbove(key, path) ? "past" : "next";
			step.inert = key !== path;
		}
		for (const to of ancestors(path)) {
			const chosen = answerTo(to);
			for (const answer of chosen?.parentElement?.children ?? []) {
				answer.toggleAttribute("data-last", answer === chosen);
			}
		}
		const step = steps.get(path);
		if (progress) {
			progress.textContent = step?.dataset.progress ?? "";
		}
		trail?.replaceChildren(...crumbs(path));
		for (const button of [back, restart]) {
			button?.toggleAttribute("disabled", path === "");
		}
		copy?.toggleAttribute("hidden", !step?.classList.contains("pc-wizard-result"));
		paths.set(root, path);
		if (storageKey) {
			attempt(() => sessionStorage.setItem(storageKey, path));
		}
	};

	const crumbs = (path: string) =>
		ancestors(path).map((to) => {
			const from = parent(to);
			const answer = answerTo(to)?.textContent?.trim() ?? "";
			const question = steps.get(from)?.querySelector(".pc-wizard-question")?.textContent?.trim() ?? "";
			const button = document.createElement("button");
			button.type = "button";
			button.className = "pc-wizard-crumb";
			button.textContent = answer;
			button.title = question;
			button.setAttribute("aria-label", t("wizard.change", { question, answer }));
			button.addEventListener("click", () => go(from));
			const item = document.createElement("li");
			item.append(button);
			return item;
		});

	const go = (path: string) => {
		const isBack = isAbove(path, current);
		const before = steps.get(current);
		show(path);
		leave(before);
		const step = steps.get(current);
		const chosenBefore = isBack ? step?.querySelector<HTMLElement>("[data-last]") : undefined;
		(chosenBefore ?? step)?.focus({ preventScroll: true });
	};

	/** Orca says nothing about the new step when the button that had the focus disappears at the same moment. */
	const leave = (step: HTMLElement | undefined) => {
		if (!step || step === steps.get(current)) {
			return;
		}
		step.inert = false;
		step.setAttribute("data-leaving", "");
		setTimeout(() => {
			step.removeAttribute("data-leaving");
			step.inert = step !== steps.get(current);
		}, LEAVE_MS);
	};

	const goBack = () => current !== "" && go(parent(current));

	const readHash = () => {
		const hash = decodeURIComponent(location.hash);
		if (hash.startsWith(hashStart)) {
			show(hash.slice(hashStart.length));
			root.scrollIntoView({ block: "center" });
			return true;
		}
		return false;
	};

	root.addEventListener(
		"click",
		(event) => {
			const answer = event.target instanceof Element ? event.target.closest<HTMLElement>(".pc-wizard-answer") : undefined;
			if (answer) {
				go(answer.dataset.to ?? "");
			}
		},
		{ signal },
	);
	back?.addEventListener("click", goBack, { signal });
	restart?.addEventListener("click", () => go(""), { signal });
	copy?.addEventListener(
		"click",
		async () => {
			const url = new URL(location.href);
			url.hash = `${root.id}=${current}`;
			const label = copy.querySelector("span");
			const say = (text: string) => label && (label.textContent = text);
			const tell = (text: string) => {
				say(text);
				announce(text);
			};
			await navigator.clipboard.writeText(url.href).then(
				() => tell(t("copy.done")),
				() => tell(t("copy.failed")),
			);
			setTimeout(() => say(t("wizard.link")), COPIED_MS);
		},
		{ signal },
	);
	root.addEventListener(
		"keydown",
		(event) => {
			const target = event.target as HTMLElement;
			const step = steps.get(current);
			const onStep = target === step || target.classList.contains("pc-wizard-answer");
			if (!onStep || event.ctrlKey || event.metaKey || event.altKey) {
				return;
			}
			if (event.key === "Backspace") {
				event.preventDefault();
				goBack();
				return;
			}
			const answers = [...(step?.querySelectorAll<HTMLElement>(".pc-wizard-answer") ?? [])];
			const next = neighbour(event.key, answers.indexOf(target), answers.length);
			if (next !== undefined) {
				event.preventDefault();
				answers[next]?.focus();
			}
		},
		{ signal },
	);
	addEventListener("hashchange", readHash, { signal });

	if (!readHash()) {
		show(paths.get(root) ?? (storageKey && attempt(() => sessionStorage.getItem(storageKey))) ?? "");
	}
});

function neighbour(key: string, index: number, count: number): number | undefined {
	if (count === 0) {
		return undefined;
	}
	switch (key) {
		case "ArrowDown":
		case "ArrowRight":
			return (index + 1) % count;
		case "ArrowUp":
		case "ArrowLeft":
			return index <= 0 ? count - 1 : index - 1;
		case "Home":
			return 0;
		case "End":
			return count - 1;
		default:
			return undefined;
	}
}

function parent(path: string): string {
	return path.slice(0, Math.max(0, path.lastIndexOf(".")));
}

function isAbove(path: string, other: string): boolean {
	return path !== other && (path === "" || other.startsWith(`${path}.`));
}

function ancestors(path: string): string[] {
	return path === "" ? [] : [...ancestors(parent(path)), path];
}

function attempt<T>(work: () => T): T | undefined {
	try {
		return work();
	} catch {
		return undefined;
	}
}
