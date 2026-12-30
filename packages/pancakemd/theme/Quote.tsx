import type { ComponentProps } from "pancakemd";
import { labelHtml } from "./label";

export default function Quote(props: ComponentProps) {
	const author = labelHtml(props);
	const name = props.href ? <a href={props.href}>{author}</a> : author;
	return (
		<figure class="pc-quote">
			<blockquote>{props.children}</blockquote>
			{author.value && (
				<figcaption>
					{props.image && <img src={props.image} srcset={props.srcset} sizes={props.srcset ? "40px" : undefined} alt="" width="40" height="40" loading="lazy" decoding="async" />}
					<span>
						<strong>{name}</strong>
						{props.role && <span class="pc-quote-role">{String(props.role)}</span>}
					</span>
				</figcaption>
			)}
		</figure>
	);
}
