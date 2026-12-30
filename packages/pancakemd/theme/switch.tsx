import type { Language, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { uid } from "./uid";

const Icon = component("Icon");

interface SwitchItem extends Partial<Language> {
	label: string;
	href: string;
	current: boolean;
	external?: boolean;
	/** Small text behind the label. */
	note: string;
}

interface SwitchProps {
	class: string;
	icon?: string;
	/** What the list is for, read out by screen readers. */
	label: string;
	value: string;
	items: SwitchItem[];
	context: RenderContext;
}

/** A button with a list of links. The browser opens and closes it, so it needs no script. */
export function Switch({ class: name, icon, label, value, items, context }: SwitchProps) {
	const id = uid(context, name);
	return (
		<div class={`pc-switch ${name}`} style={`--anchor: --${id}`}>
			<button type="button" class="pc-switch-open" popovertarget={id} aria-label={`${label}: ${value}`}>
				{icon && <Icon name={icon} />}
				<span class="pc-switch-value">{value}</span>
				<Icon name="chevron-down" />
			</button>
			<nav class="pc-switch-list" id={id} popover="auto" aria-label={label}>
				<ul>
					{items.map((item) => (
						<li>
							<a href={item.href} hreflang={item.code} aria-current={item.current ? "true" : undefined}>
								<Icon name="check" />
								<span lang={item.code} dir={item.dir}>
									{item.label}
								</span>
								{item.note && <small>{item.note}</small>}
								{item.external && <Icon name="arrow-up-right" />}
							</a>
						</li>
					))}
				</ul>
			</nav>
		</div>
	);
}
