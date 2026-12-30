import type { Html } from "pancakemd";

/** A path with its folders dimmed, so the file name stands out. Other titles stay as they are. */
export function fileName(title: string): Html {
	const at = /\s/.test(title) ? 0 : title.lastIndexOf("/") + 1;
	return (
		<span class="pc-code-name">
			{at > 0 && <span class="pc-code-path">{title.slice(0, at)}</span>}
			{title.slice(at)}
		</span>
	);
}
