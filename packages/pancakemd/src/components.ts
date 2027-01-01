import { type Html, renderComponent } from "./jsx-runtime";
import type { LayoutProps } from "./types";

export type LayoutPart = (props: LayoutProps) => Html;

/**
 * A component looked up by name when it renders, so the user's file is used when there is one.
 * To get the default itself, for example to wrap it, import it from "pancakemd/theme/<Name>".
 */
export function component<P extends object = Record<string, unknown>>(name: string): (props: P) => Html {
	return (props) => renderComponent(name, props);
}

export const Head: LayoutPart = component("Head");
export const Meta: LayoutPart = component("Meta");
export const Header: LayoutPart = component("Header");
export const Brand: LayoutPart = component("Brand");
export const HeaderNav: LayoutPart = component("HeaderNav");
export const Search: LayoutPart = component("Search");
export const MobileMenu: LayoutPart = component("MobileMenu");
export const ThemeToggle: LayoutPart = component("ThemeToggle");
export const Breadcrumbs: LayoutPart = component("Breadcrumbs");
export const SidebarEdge: LayoutPart = component("SidebarEdge");
export const VersionSwitch: LayoutPart = component("VersionSwitch");
export const LanguageSwitch: LayoutPart = component("LanguageSwitch");
export const PageNotice: LayoutPart = component("PageNotice");
export const PageTitle: LayoutPart = component("PageTitle");
export const PageActions: LayoutPart = component("PageActions");
export const Home: LayoutPart = component("Home");
export const Content: LayoutPart = component("Content");
export const Feedback: LayoutPart = component("Feedback");
export const Comments: LayoutPart = component("Comments");
export const Analytics: LayoutPart = component("Analytics");
export const PageMeta: LayoutPart = component("PageMeta");
export const Pager: LayoutPart = component("Pager");
export const Toc: LayoutPart = component("Toc");
export const Announcement: LayoutPart = component("Announcement");
export const Footer: LayoutPart = component("Footer");

/** Parts that are not a place on the page, or whose place has no room beside it. */
const WITHOUT_SLOTS = new Set(["Layout", "Head", "SocialCard", "SidebarMore", "PageActions", "Analytics"]);

/** Whether `Footer.before.tsx` and `Footer.after.tsx` work for a component. */
export function hasSlots(name: string): boolean {
	return LAYOUT_PARTS.has(name) && !WITHOUT_SLOTS.has(name);
}

/** Components that make up the page around the content; they get LayoutProps, so Markdown cannot use them as tags. */
export const LAYOUT_PARTS: ReadonlySet<string> = new Set([
	"Layout",
	"Sidebar",
	"SidebarMore",
	"Head",
	"Meta",
	"SocialCard",
	"Header",
	"Brand",
	"HeaderNav",
	"Search",
	"ThemeToggle",
	"MobileMenu",
	"Breadcrumbs",
	"SidebarEdge",
	"VersionSwitch",
	"LanguageSwitch",
	"PageNotice",
	"PageTitle",
	"PageActions",
	"Content",
	"Home",
	"Feedback",
	"Comments",
	"Analytics",
	"PageMeta",
	"Pager",
	"Toc",
	"Footer",
	"Announcement",
]);
