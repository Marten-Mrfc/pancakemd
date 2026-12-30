import { type ComponentProps, raw } from "pancakemd";
import { parseHtml } from "pancakemd/theme/lib/html";

/** How wide the pictures stand here. The engine expects them in a column of text. */
const SIZES = "(width > 44rem) min(31vw, 40rem), 94vw";

/** Pictures of whole sites, each a link with its name as the next paragraph. */
export default function Looks(props: ComponentProps) {
	const parts = parseHtml(props.children?.value ?? "").filter(({ tag }) => tag === "p");
	const sites = parts.flatMap((picture, i) => (i % 2 === 0 ? [{ picture: picture.inner, name: parts[i + 1]?.inner ?? "" }] : []));
	return (
		<div class="looks" data-peek="false">
			{sites.map(({ picture, name }) => raw(picture.replaceAll(/ sizes="[^"]*"/g, ` sizes="${SIZES}"`).replace(/<\/a>$/, `<span>${name}</span></a>`)))}
		</div>
	);
}
