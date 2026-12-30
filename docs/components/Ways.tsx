import { type ComponentProps, raw } from "pancakemd";
import { headed } from "./home/headed";

/** Choices beside each other, one for each heading. */
export default function Ways(props: ComponentProps) {
	return (
		<div class="ways">
			{headed(props.children?.value).map(({ heading, body }) => (
				<div>
					{raw(heading)}
					{raw(body.join(""))}
				</div>
			))}
		</div>
	);
}
