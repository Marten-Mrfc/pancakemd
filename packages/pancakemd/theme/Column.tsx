import type { ComponentProps } from "pancakemd";

export default function Column(props: ComponentProps) {
	return <div class="pc-column pc-box">{props.children}</div>;
}
