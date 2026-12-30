import { type ComponentProps, raw } from "pancakemd";
import { withButtons } from "./actions";
import { labelHtml, labelText } from "./label";

/** A band that asks the reader to do something: a title, some text and a paragraph of links that become buttons. */
export default function Cta(props: ComponentProps) {
	return (
		<section class="pc-cta" aria-label={labelText(props) || undefined}>
			{labelText(props) && <h2 class="pc-cta-title">{labelHtml(props)}</h2>}
			{raw(withButtons(props.children?.value ?? ""))}
		</section>
	);
}
