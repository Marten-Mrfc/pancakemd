import type { Child, NavItem, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";

const Icon = component("Icon");
const Badge = component("Badge");

/** From this many entries on, only the groups around the current page start open. */
const LONG = 60;

type Group = Extract<NavItem, { type: "group" }>;

export default function Sidebar({ items }: { items: NavItem[] }) {
	return <Items items={items} path="" open={count(items) < LONG} />;
}

function Items({ items, path, open }: { items: NavItem[]; path: string; open: boolean }) {
	return (
		<ul>
			{items.map((item, i) => (
				<li>{item.type === "link" ? <Entry {...item} /> : <Section group={item} path={`${path}${i}`} open={open} />}</li>
			))}
		</ul>
	);
}

function Entry(props: Extract<NavItem, { type: "link" }>, { t }: RenderContext) {
	const external = /^https?:/.test(props.href);
	return (
		<a href={props.href}>
			{text(props.draft ? { ...props, badge: t("draft") } : props)}
			{external && <Icon name="arrow-up-right" />}
		</a>
	);
}

function Section({ group, path, open }: { group: Group; path: string; open: boolean }, { t }: RenderContext) {
	const { label, href, icon, badge } = group;
	const title = text({ title: label, icon, badge });
	return (
		<>
			{href && (
				<a class="pc-nav-title" href={href}>
					{title}
				</a>
			)}
			<details data-pc-group={path} open={group.collapsed === undefined ? open : !group.collapsed}>
				<summary class={href ? "pc-nav-toggle" : "pc-nav-title"}>
					{href ? <span class="pc-sr">{t("sidebar.group", { name: label })}</span> : title}
				</summary>
				<Items items={group.items} path={`${path}.`} open={open} />
			</details>
		</>
	);
}

function text({ title, icon, badge }: { title: string; icon?: string; badge?: unknown }): Child {
	if (!icon && !badge) {
		return title;
	}
	const badgeProps = typeof badge === "object" && badge !== null ? badge : { label: badge };
	return (
		<>
			{icon && <Icon name={icon} />}
			<span>{title}</span>
			{badge && <Badge {...badgeProps} />}
		</>
	);
}

function count(items: NavItem[]): number {
	return items.reduce((sum, item) => sum + 1 + (item.type === "group" ? count(item.items) : 0), 0);
}
