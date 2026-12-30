/**
 * Makes the tag that says which themes the page has. Until a page is painted the browser shows an empty one in the
 * colour of that tag, as it was first: with "light dark" in the HTML that is black on a dark system, also when the
 * reader chose light, and changing the tag afterwards does not help. Runs inside the page, after `applyTheme`.
 */
export function addThemeTag(): void {
	const tag = document.createElement("meta");
	tag.name = "color-scheme";
	tag.content = document.documentElement.dataset.pcTheme ?? "light dark";
	document.head.append(tag);
}
