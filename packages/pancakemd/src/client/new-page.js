import { element, mount } from "./panel.js";

const LINK = "pc-dev-link";
const TRIES = 50;
const STYLE = `
	.bar {
		position: fixed; inset: auto 12px 56px 12px; margin-inline: auto; width: fit-content; max-width: calc(100vw - 24px); z-index: 2147483000;
		display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 10px 14px; background: var(--bg); border: 1px solid var(--line);
		border-radius: 12px; box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
	}
`;

let host;

/** The text of a link is the best title for the page that it leads to. */
addEventListener(
	"click",
	(event) => {
		const link = event.target instanceof Element ? event.target.closest("a[href]") : undefined;
		if (link) {
			sessionStorage.setItem(LINK, JSON.stringify([link.pathname, link.textContent.trim()]));
		}
	},
	{ capture: true },
);

const ask = async (body) => {
	const answer = await fetch("/__pancakemd/page", { method: "POST", body: JSON.stringify(body) }).catch(() => undefined);
	return answer?.ok ? answer.json() : undefined;
};

/** Where a page is missing, this makes it. */
export async function offerPage({ source }) {
	host?.remove();
	host = undefined;
	const path = decodeURIComponent(location.pathname);
	if (!/(?:^|\/)404(?:\.\w+)?$/.test(source) || /\/404\/?$/.test(path)) {
		return;
	}
	const found = await ask({ path });
	if (!found?.file || host) {
		return;
	}
	const mounted = mount("pancakemd-new-page", STYLE);
	host = mounted.host;
	const make = element("button", { type: "button", textContent: `Make ${found.file}` });
	const text = element("span", { textContent: "This page is not there yet." });
	const bar = element("div", { class: "bar" }, text, make);
	bar.setAttribute("role", "status");
	make.addEventListener("click", async () => {
		make.disabled = true;
		const [from, title] = JSON.parse(sessionStorage.getItem(LINK) ?? "[]");
		const made = await ask({ path, title: decodeURIComponent(from ?? "") === path ? title : "", make: true });
		for (let i = 0; made?.file && i < TRIES; i++) {
			if ((await fetch(location.href, { method: "HEAD" }).catch(() => undefined))?.ok) {
				location.reload();
				return;
			}
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		text.textContent = "That did not work. Look at the terminal of pancakemd dev.";
	});
	mounted.root.append(bar);
}
