import { expect, test } from "../support/dev-site";

const BLOCKS = 40;
const code = (i: number) => `\`\`\`ts\n${`export const value = (text: string) => text.split("${i}").filter(Boolean);\n`.repeat(12)}\`\`\``;
const text = Array.from({ length: BLOCKS }, (_, i) => `## Part ${i}\n\nText ${i}.\n\n- One\n- Two\n\n${code(i)}\n`).join("\n");

/**
 * Dev loads the styles of every component on every page. One rule such as "a:has(:checked) span" or "h2 + *" is enough to
 * make the browser work out all of a page again after any change in it: write what comes after :has() or + with a class.
 */
test("something new on a page leaves the styles of the rest alone", async ({ page, startDev }) => {
	const site = await startDev({ "content/index.md": `---\ntitle: Code\n---\n\n${text}` });
	await page.goto(site.url, { waitUntil: "networkidle" });
	const { all, ...changes } = await page.evaluate(async () => {
		const content = document.querySelector<HTMLElement>(".pc-content");
		if (!content) {
			throw new Error("no content");
		}
		/** The shortest of a few, in ms, from the change until every element has its place. */
		const cost = async (prepare: () => () => void) => {
			const times: number[] = [];
			for (let i = 0; i < 5; i++) {
				await new Promise(requestAnimationFrame);
				const change = prepare();
				document.body.getBoundingClientRect();
				const started = performance.now();
				change();
				document.body.getBoundingClientRect();
				times.push(performance.now() - started);
			}
			return Math.min(...times);
		};
		const paragraph = () => Object.assign(document.createElement("p"), { textContent: "New." });
		return {
			all: await cost(() => {
				content.style.display = "none";
				return () => content.style.removeProperty("display");
			}),
			start: await cost(() => () => content.prepend(paragraph())),
			middle: await cost(() => () => content.querySelector("h2:nth-of-type(20)")?.after(paragraph())),
			end: await cost(() => () => content.append(paragraph())),
			gone: await cost(() => () => content.querySelector("p")?.remove()),
			block: await cost(() => {
				const block = content.querySelector(".pc-code")?.cloneNode(true) ?? "";
				return () => content.append(block);
			}),
		};
	});
	for (const [change, took] of Object.entries(changes)) {
		expect(took, `${change}, where the whole page takes ${all} ms`).toBeLessThan(all / 3);
	}
});
