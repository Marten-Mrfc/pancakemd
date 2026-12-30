import { type LayoutProps, raw } from "pancakemd";
import picture from "./mascot/404.svg" with { type: "text" };

const STYLE = `
	.mascot-404 { --mascot-blue: light-dark(#1746c9, #5b80ff); margin-block-end: 1.5rem; }
	.mascot-404 svg { display: block; inline-size: min(100%, 27rem); margin-inline: auto; overflow: visible; }
	.pc-page-head:has(> .mascot-404)::before { content: none; }
`;

/** The page for an unknown address has the mascot as the nought of its number. */
export default function BeforeTitle({ page }: LayoutProps) {
	return (
		page.route === "/404/" && (
			<div class="mascot-404" aria-hidden="true">
				<style>{raw(STYLE)}</style>
				{raw(picture)}
			</div>
		)
	);
}
