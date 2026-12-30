import { type ComponentProps, raw } from "pancakemd";
import { headed } from "./home/headed";

/** For each heading what a piece of Markdown becomes, and then the Markdown. */
export default function More(props: ComponentProps) {
	return (
		<div class="more">
			{headed(props.children?.value).map(({ heading, body: [source = "", ...result] }) => (
				<div class="more-part">
					{raw(heading)}
					<div class="more-result">{raw(result.join(""))}</div>
					<div class="more-source">{raw(source)}</div>
				</div>
			))}
		</div>
	);
}
