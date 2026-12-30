/** In local storage when the reader does not want the "/" key, because they talk to their computer or press it by accident. */
export const NO_SLASH = "pc-no-slash";
/** What always opens the search box, in words for `aria-keyshortcuts`. */
export const KEYS = "Control+K Meta+K";

/** Whether "/" opens the search box. */
export function hasSlash(): boolean {
	try {
		return !localStorage.getItem(NO_SLASH);
	} catch {
		return true;
	}
}
