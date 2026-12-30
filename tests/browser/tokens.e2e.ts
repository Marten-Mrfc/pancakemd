import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "../support/test";

const LOOKS = join(import.meta.dirname, "../../packages/pancakemd/theme/styles/looks");

const ACCENTS = ["", "#ffe600", "#0a0a0a", "#39ff14", "#ff0000", "#0000ff"];
const TONES = ["accent", "info", "tip", "success", "warning", "danger", "note", "special"];
const SURFACES = ["bg", "surface", "raised", "overlay", "inset"];

const pairs: [front: string, back: string, minimum: number][] = [
	...SURFACES.flatMap((surface): [string, string, number][] => [
		...["strong", "text", "muted", "faint", "accent-text"].map((text): [string, string, number] => [text, surface, 4.5]),
		["border-strong", surface, 3],
	]),
	...TONES.flatMap((tone): [string, string, number][] => [
		[`${tone}-text`, `${tone}-soft`, 4.5],
		["text", `${tone}-soft`, 4.5],
	]),
	["on-accent", "accent-solid", 4.5],
];

const cases = [...ACCENTS.map((accent) => ({ look: "", accent })), ...["print"].flatMap((look) => ["", "#ffe600", "#0000ff"].map((accent) => ({ look, accent })))];

for (const theme of ["light", "dark"]) {
	for (const { look, accent } of cases) {
		test(`tokens are readable with ${accent || "the default accent"}, ${look || "the default look"}, ${theme}`, async ({ page }) => {
			await page.goto("/");
			if (look) {
				await page.addStyleTag({ content: `@layer pc.tokens {${readFileSync(join(LOOKS, `${look}.css`), "utf8")}}` });
			}
			const failures = await page.evaluate(
				({ accent, theme, pairs }) => {
					document.documentElement.dataset.pcTheme = theme;
					document.documentElement.style.setProperty("--pc-accent", accent);
					const probe = document.body.appendChild(document.createElement("i"));
					const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
					if (!canvas) {
						return ["no canvas"];
					}
					const luminance = (token: string) => {
						probe.style.color = `var(--pc-${token})`;
						canvas.fillStyle = getComputedStyle(probe).color;
						canvas.fillRect(0, 0, 1, 1);
						const [r = 0, g = 0, b = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => {
							const channel = value / 255;
							return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
						});
						return 0.2126 * r + 0.7152 * g + 0.0722 * b;
					};
					return pairs.flatMap(([front, back, minimum]) => {
						const [low = 0, high = 0] = [luminance(front), luminance(back)].sort((a, b) => a - b);
						const contrast = (high + 0.05) / (low + 0.05);
						return contrast < minimum ? [`${front} on ${back} is ${contrast.toFixed(2)}`] : [];
					});
				},
				{ accent, theme, pairs },
			);
			expect(failures).toEqual([]);
		});
	}
}
