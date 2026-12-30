import { type ComponentProps, Html, type RenderContext, iconShape, raw, similarIcon } from "pancakemd";

/** Pages repeat the same few icons, so each one is drawn once per worker. */
const drawn = new Map<string, Html>();

export default function Icon(props: ComponentProps, context: RenderContext) {
	if (props.name instanceof Html) {
		return props.name;
	}
	const name = String(props.name ?? props.label ?? "");
	const key = `${name}|${props.class ?? ""}|${props.alt ?? ""}`;
	const icon = drawn.get(key) ?? draw(name, props, context);
	if (icon) {
		drawn.set(key, icon);
	}
	return icon ?? null;
}

function draw(name: string, props: ComponentProps, context: RenderContext): Html | undefined {
	const shape = iconShape(name);
	if (!shape) {
		const known = similarIcon(name);
		context.warn(`unknown icon "${name}"`, known ? `Did you mean "${known}"?` : "Names are listed at https://lucide.dev/icons");
		return undefined;
	}
	const alt = props.alt === undefined ? undefined : String(props.alt);
	const classes = ["pc-icon", shape.custom && "pc-icon-own", props.class && String(props.class)];
	return (
		<svg
			class={classes.filter(Boolean).join(" ")}
			viewBox={shape.viewBox}
			role={alt ? "img" : undefined}
			aria-label={alt}
			aria-hidden={alt ? undefined : "true"}
		>
			{raw(shape.body)}
		</svg>
	);
}
