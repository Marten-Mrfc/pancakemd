import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelText } from "./label";

const Card = component("Card");

interface Target {
	title: string;
	description?: string | null;
	icon?: unknown;
}

/** A card for another page with its own title and description: "::page{to=./install.md}". */
export default function Page(props: ComponentProps, context: RenderContext) {
	const target = props.target as Target | undefined;
	if (!target) {
		context.warn("a ::page points at no page", "Write ::page{to=./install.md}");
		return null;
	}
	const text = props.description === undefined ? target.description : String(props.description);
	return (
		<Card label={labelText(props, target.title)} href={props.to} icon={props.icon ?? target.icon ?? "file-text"} horizontal>
			{text && <p>{text}</p>}
		</Card>
	);
}
