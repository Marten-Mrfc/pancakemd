/** The clipboard API needs HTTPS or localhost; this works on a plain http address in the local network as well. */
export function writeWithSelection(text: string): boolean {
	const focused = document.activeElement;
	const field = document.createElement("textarea");
	field.value = text;
	field.className = "pc-sr";
	(focused?.closest("dialog") ?? document.body).append(field);
	field.select();
	const done = document.execCommand("copy");
	field.remove();
	if (focused instanceof HTMLElement) {
		focused.focus({ preventScroll: true });
	}
	return done;
}
