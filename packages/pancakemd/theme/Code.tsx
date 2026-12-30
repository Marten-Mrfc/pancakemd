import { type ComponentProps, type RenderContext, raw } from "pancakemd";
import { component } from "pancakemd/components";
import { fileName } from "./file-name";
import { foldText } from "./fold-text";

const CopyButton = component("CopyButton");

/** A longer first line would run under the name of the language in the corner. */
const CLEAR_OF_LABEL = 64;

/** In a build the engine keeps most of `code` and `html` to itself: here are the first line of the code and the tags around it. */
export default function Code(props: ComponentProps, { t }: RenderContext) {
	const title = props.title ? String(props.title) : undefined;
	const [first = ""] = String(props.code ?? "").split("\n", 1);
	const isWrapped = String(props.html ?? "").slice(0, 300).includes("data-wrap");
	const showLanguage = !title && !props.terminal && Boolean(props.language) && (isWrapped || first.length <= CLEAR_OF_LABEL);
	return (
		<figure class="pc-code" data-lang={String(props.lang ?? "")} data-terminal={props.terminal ? "" : undefined} data-titled={title ? "" : undefined}>
			{title && (
				<figcaption class="pc-code-title">
					{fileName(title)}
				</figcaption>
			)}
			{raw(foldText(String(props.html ?? ""), t))}
			<div class="pc-code-tools" data-language={showLanguage ? String(props.language) : undefined}>
				{String(props.code ?? "").trim() !== "" && <CopyButton />}
			</div>
		</figure>
	);
}
