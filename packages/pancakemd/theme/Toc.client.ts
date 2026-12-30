import { behavior } from "pancakemd/client";

interface Section {
	link: HTMLAnchorElement;
	/** Of the heading. The element itself can make place for a new one while someone writes. */
	id: string;
	top: number;
}

/** Follows the reader: marks the current section and slides the mark along the visible ones. */
export default behavior(".pc-toc-nav", (nav, { signal }) => {
	const list = nav.querySelector<HTMLElement>(".pc-toc-list");
	const now = nav.querySelector<HTMLElement>(".pc-toc-now");
	const toggle = nav.querySelector<HTMLButtonElement>(".pc-toc-toggle");
	const mark = nav.querySelector<HTMLElement>(".pc-toc-mark");
	if (!list || !now || !toggle || !mark) {
		return;
	}
	const sections = [...list.querySelectorAll<HTMLAnchorElement>("li a")].flatMap((link): Section[] => {
		const id = decodeURIComponent(link.hash.slice(1));
		return document.getElementById(id) ? [{ link, id, top: 0 }] : [];
	});
	const label = now.textContent;
	let stale = true;
	let frame = 0;
	let current: Section | undefined;
	let clicked: Section | undefined;

	const update = () => {
		frame = 0;
		const scroll = scrollY;
		const height = innerHeight;
		const end = document.documentElement.scrollHeight - height;
		if (stale) {
			stale = false;
			for (const section of sections) {
				section.top = (document.getElementById(section.id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY) + scroll;
			}
		}
		const start = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 8 || 80;
		const line = scroll + start + nearEnd(scroll, end, height) * (height - start);
		const active = clicked ?? sections.findLast(({ top }) => top <= line);
		const first = active ? sections.indexOf(active) : 0;
		const last = Math.max(first, sections.findLastIndex(({ top }) => top < scroll + height - 40));
		const box = list.getBoundingClientRect();
		const from = sections[first]?.link.getBoundingClientRect();
		const to = sections[last]?.link.getBoundingClientRect();

		if (from && to) {
			mark.style.clipPath = `inset(${from.top - box.top}px 0 ${Math.max(0, box.bottom - to.bottom)}px)`;
			mark.style.opacity = "1";
		}
		if (active !== current) {
			current?.link.removeAttribute("aria-current");
			active?.link.setAttribute("aria-current", "location");
			now.textContent = active?.link.textContent ?? label;
			current = active;
			keepVisible(nav, active?.link);
		}
	};
	const schedule = () => {
		frame ||= requestAnimationFrame(update);
	};
	const measure = () => {
		stale = true;
		schedule();
	};
	const close = () => toggle.setAttribute("aria-expanded", "false");

	addEventListener("scroll", schedule, { signal, passive: true });
	addEventListener("scrollend", () => (clicked = undefined), { signal });
	for (const event of ["wheel", "touchmove", "keydown"]) {
		addEventListener(event, () => (clicked = undefined), { signal, passive: true });
	}
	list.addEventListener(
		"click",
		(event) => {
			const link = (event.target as Element).closest("a");
			clicked = sections.find((section) => section.link === link);
			close();
			schedule();
		},
		{ signal },
	);
	toggle.addEventListener(
		"click",
		() => {
			toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true"));
			measure();
		},
		{ signal },
	);
	for (const name of ["click", "focusin"]) {
		document.addEventListener(name, ({ target }) => nav.contains(target as Node) || close(), { signal });
	}
	nav.addEventListener(
		"keydown",
		(event) => {
			if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
				close();
				toggle.focus();
			}
		},
		{ signal },
	);
	const observer = new ResizeObserver(measure);
	observer.observe(document.body);
	return () => {
		observer.disconnect();
		cancelAnimationFrame(frame);
	};
});

/** From 0 to 1 over the last screen, so that short sections at the end get their turn too. */
function nearEnd(scroll: number, end: number, height: number): number {
	const range = Math.min(height, end);
	return range > 0 ? Math.max(0, 1 - (end - scroll) / range) : 0;
}

function keepVisible(nav: HTMLElement, link: HTMLElement | undefined): void {
	const box = nav.getBoundingClientRect();
	const target = link?.getBoundingClientRect();
	if (!target || nav.scrollHeight <= nav.clientHeight || nav.matches(":hover, :focus-within")) {
		return;
	}
	if (target.top < box.top + 40 || target.bottom > box.bottom - 40) {
		nav.scrollBy({ top: target.top - box.top - box.height / 2 });
	}
}
