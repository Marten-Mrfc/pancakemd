import type { ComponentProps, RenderContext } from "pancakemd";

export default function CopyButton(props: ComponentProps, { t }: RenderContext) {
	const label = String(props.label ?? t("copy.code"));
	return <button type="button" class="pc-copy" aria-label={label} title={label} />;
}
