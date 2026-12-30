import { type ComponentProps, type PageReference, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { escapeText, methodTone } from "./http";
import { labelText } from "./label";

const Badge = component("Badge");
const CopyButton = component("CopyButton");
const RequestForm = component("RequestForm");

/** The address of an API call: `::endpoint[GET /lamps/{id}]`. With `to` it is a row that links to its page, and with `request` readers can send it. */
export default function Endpoint(props: ComponentProps, context: RenderContext) {
	const [, method, path] = /^\s*([A-Za-z]+)\s+(\S[\s\S]*)$/.exec(labelText(props)) ?? [];
	if (!method || !path) {
		context.warn("an endpoint needs a method and a path", "Write ::endpoint[GET /lamps/{id}]");
		return null;
	}
	const badge = <Badge label={method.toUpperCase()} tone={methodTone(method)} plain />;
	const address = <code class="pc-endpoint-path">{raw(escapeText(path).replace(/\//g, "/<wbr>").replace(/\{[^}]*\}/g, "<var>$&</var>"))}</code>;
	if (props.to) {
		const title = (props.target as PageReference | undefined)?.title;
		const named = title !== undefined && !title.endsWith(path);
		return (
			<a class="pc-endpoint pc-endpoint-link" href={props.to} data-deprecated={props.deprecated ? "" : undefined}>
				{badge}
				<span class="pc-endpoint-title">
					{named ? title : address}
					{props.deprecated && <span class="pc-endpoint-old"> ({context.t("field.deprecated")})</span>}
				</span>
				{named && address}
			</a>
		);
	}
	const server = String(props.server ?? "").replace(/\/$/, "");
	return (
		<div class="pc-endpoint pc-endpoint-bar" data-server={server || undefined}>
			{badge}
			<span class="pc-endpoint-address">
				{server && !props.request && <span class="pc-endpoint-server">{server}</span>}
				{address}
			</span>
			<CopyButton label={context.t("copy.address")} />
			{props.request && <RequestForm request={props.request} />}
		</div>
	);
}
