import { type ComponentProps, raw } from "pancakemd";
import { headed } from "./home/headed";

/** Steps with a heading each, and how long they take as the last line. */
export default function Stages(props: ComponentProps) {
	return (
		<ol class="stages">
			{headed(props.children?.value).map(({ heading, body }) => (
				<li>
					{raw(heading)}
					{raw(body.slice(0, -1).join(""))}
					{raw((body.at(-1) ?? "").replace("<p", '<p class="stage-time"'))}
				</li>
			))}
		</ol>
	);
}
