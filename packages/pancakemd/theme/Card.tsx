import { type ComponentProps, Html, type RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { labelHtml } from "./label";
import { toneOf } from "./tones";

const Icon = component("Icon");

export default function Card(props: ComponentProps, context: RenderContext) {
	const title = labelHtml(props);
	const href = props.href === undefined ? undefined : String(props.href);
	const away = href !== undefined && /^https?:\/\//.test(href);
	return (
		<div
			class={props.horizontal ? "pc-card pc-card-row" : "pc-card"}
			data-pc-card={href === undefined ? undefined : ""}
			data-pc-tone={props.tone ? toneOf(props.tone, context) : undefined}
		>
			{props.image && (
				<img
					class="pc-card-image"
					src={props.image}
					alt={props.alt ?? ""}
					srcset={props.srcset}
					sizes={props.srcset ? "auto, (min-width: 46rem) 43rem, 100vw" : undefined}
					width={props.width}
					height={props.height}
					data-zoom="false"
					loading="lazy"
					decoding="async"
				/>
			)}
			{props.imageHtml instanceof Html && <div class="pc-card-image">{props.imageHtml}</div>}
			{(props.icon || props.iconHtml) && (
				<span class="pc-card-icon">{props.iconHtml instanceof Html ? props.iconHtml : <Icon name={props.icon} />}</span>
			)}
			<div class="pc-card-text">
				{title.value && (
					<p class="pc-card-title">
						{href === undefined ? title : <a href={href}>{title}</a>}
						{away && <Icon name="arrow-up-right" class="pc-card-away" />}
					</p>
				)}
				{props.children?.value.trim() && <div class="pc-card-body pc-box">{props.children}</div>}
			</div>
		</div>
	);
}
