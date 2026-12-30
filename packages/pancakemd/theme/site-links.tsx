import type { HeaderLink, RenderContext, SiteLink } from "pancakemd";
import { component } from "pancakemd/components";
import { uid } from "./uid";

const Icon = component("Icon");

/** The links of the header. One with `items` opens a list; in the menu of a phone (`flat`) that list is always open. */
export function SiteLinks({ links, flat, context }: { links: HeaderLink[]; flat?: boolean; context: RenderContext }) {
	if (links.length === 0) {
		return null;
	}
	return (
		<ul class="pc-site-links">
			{links.map((link) => {
				if (!("items" in link)) {
					return <li>{single(link)}</li>;
				}
				return flat ? (
					<li class="pc-site-group">
						<span>{link.label}</span>
						<ul>{link.items.map(entry)}</ul>
					</li>
				) : (
					<li>
						<LinkMenu {...link} id={uid(context, "pc-links")} />
					</li>
				);
			})}
		</ul>
	);
}

function single({ label, href, icon }: SiteLink) {
	return (
		<a href={href} aria-label={icon ? label : undefined} title={icon ? label : undefined}>
			{icon ? <Icon name={icon} /> : label}
		</a>
	);
}

function LinkMenu({ label, icon, items, id }: { label: string; icon?: string; items: SiteLink[]; id: string }) {
	return (
		<div class="pc-switch" style={`--anchor: --${id}`}>
			<button type="button" class="pc-switch-open" popovertarget={id} aria-label={icon ? label : undefined}>
				{icon ? <Icon name={icon} /> : label}
				<Icon name="chevron-down" />
			</button>
			<div class="pc-switch-list" id={id} popover="auto">
				<ul>{items.map(entry)}</ul>
			</div>
		</div>
	);
}

function entry({ label, href, icon }: SiteLink) {
	return (
		<li>
			<a href={href}>
				{icon && <Icon name={icon} />}
				<span>{label}</span>
				{/^https?:/.test(href) && <Icon name="arrow-up-right" />}
			</a>
		</li>
	);
}
