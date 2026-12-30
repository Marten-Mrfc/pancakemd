import type { RenderContext, Slot } from "pancakemd";
import { uid } from "./uid";

const ids = new WeakMap<Slot, string>();

/** The panels render before the group around them, so whoever comes first picks the id. */
export function tabsId(group: Slot, context: RenderContext): string {
	const id = ids.get(group) ?? uid(context, "tabs");
	ids.set(group, id);
	return id;
}

export function isTab(slot: Slot): boolean {
	return slot.name === "Tab" || slot.name === "tab";
}
