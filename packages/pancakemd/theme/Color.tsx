import type { ComponentProps, RenderContext } from "pancakemd";
import { labelText } from "./label";

const COLOR = /^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\([\w\s.,%/+-]+\))$/i;

export default function Color(props: ComponentProps, context: RenderContext) {
	const color = labelText(props);
	if (!COLOR.test(color)) {
		context.warn(`"${color}" is not a colour`, "Write :color[#0a7d5c]");
		return <code>{color}</code>;
	}
	return (
		<button type="button" class="pc-cmd pc-color" data-copy={color} title={context.t("copy")}>
			<span class="pc-color-swatch" style={`--color: ${color}`} />
			<code>{color}</code>
		</button>
	);
}
