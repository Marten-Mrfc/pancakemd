import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelText } from "./label";

const Icon = component("Icon");

export default function Cmd(props: ComponentProps, context: RenderContext) {
	const command = labelText(props);
	if (!command) {
		context.warn("a :cmd has no command", "Write :cmd[npm install]");
		return null;
	}
	if (props.nocopy) {
		return <code class="pc-cmd">{command}</code>;
	}
	return (
		<button type="button" class="pc-cmd" data-copy={command} title={context.t("copy")}>
			<code>{command}</code>
			<span class="pc-cmd-icon">
				<Icon name="copy" />
				<Icon name="check" />
			</span>
		</button>
	);
}
