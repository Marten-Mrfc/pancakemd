import type { LayoutProps } from "pancakemd";
import { originalLanguage } from "./original";

export default function Content(props: LayoutProps) {
	return (
		<div class="pc-content" {...originalLanguage(props)} data-pc-ends>
			{props.content}
			<span hidden />
		</div>
	);
}
