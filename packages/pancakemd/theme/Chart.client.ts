import { behavior } from "pancakemd/client";

/** Uses .pc-chart-plot in a line chart, and reads the values from the table below it. */
export default behavior(".pc-chart[data-type='line']", (chart, { signal }) => {
	const plot = chart.querySelector<HTMLElement>(".pc-chart-plot");
	const rows = [...chart.querySelectorAll<HTMLTableRowElement>(".pc-chart-data tbody tr")];
	const names = [...chart.querySelectorAll(".pc-chart-data thead :is(th, td)")].slice(1).map((cell) => cell.textContent ?? "");
	const marks = chart.querySelectorAll(".pc-chart-mark");
	if (!plot || rows.length < 2) {
		return;
	}
	const card = document.createElement("div");
	card.className = "pc-chart-card";
	card.setAttribute("role", "status");
	const rule = document.createElement("div");
	rule.className = "pc-chart-rule";
	plot.append(rule, card);
	plot.tabIndex = 0;
	let at = -1;

	const show = (index: number) => {
		if (index === at) {
			return;
		}
		at = index;
		const cells = [...(rows[index]?.cells ?? [])];
		const title = document.createElement("strong");
		title.textContent = cells[0]?.textContent ?? "";
		const lines = names.map((name, i) => {
			const line = document.createElement("span");
			const mark = marks[i]?.cloneNode(true);
			const value = document.createElement("b");
			value.textContent = cells[i + 1]?.textContent?.trim() || "–";
			line.append(mark ?? "", value, ` ${name}`);
			return line;
		});
		card.replaceChildren(title, ...lines);
		const share = index / (rows.length - 1);
		plot.style.setProperty("--at", `${share * 100}%`);
		const room = plot.clientWidth;
		const beside = share * room + 12;
		card.style.left = `${beside + card.offsetWidth > room ? Math.max(0, share * room - 12 - card.offsetWidth) : beside}px`;
		plot.setAttribute("data-active", "");
	};
	const hide = () => {
		at = -1;
		plot.removeAttribute("data-active");
		card.replaceChildren();
		card.style.left = "0";
	};

	const follow = (event: PointerEvent) => {
		const box = plot.getBoundingClientRect();
		const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
		show(Math.round(share * (rows.length - 1)));
	};
	plot.addEventListener("pointermove", follow, { signal });
	plot.addEventListener("pointerdown", follow, { signal });
	plot.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && hide(), { signal });
	plot.addEventListener("focus", () => plot.matches(":focus-visible") && show(rows.length - 1), { signal });
	plot.addEventListener("blur", hide, { signal });
	addEventListener("resize", hide, { signal });
	plot.addEventListener(
		"keydown",
		(event) => {
			const last = rows.length - 1;
			const moves: Record<string, number> = { ArrowLeft: Math.max(0, at - 1), ArrowRight: Math.min(last, at + 1), Home: 0, End: last };
			const next = moves[event.key];
			if (next !== undefined) {
				event.preventDefault();
				show(next);
			}
			if (event.key === "Escape") {
				hide();
			}
		},
		{ signal },
	);
});
