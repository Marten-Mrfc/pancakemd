/** Agents such as Claude Code ask for Markdown in `Accept`; browsers never do. */
export function wantsMarkdown(request: Request): boolean {
	const accept = request.headers.get("accept") ?? "";
	const markdown = quality(accept, "text/markdown");
	return markdown > 0 && markdown >= quality(accept, "text/html");
}

/** Where the Markdown copy of a page can be: `/guide/start/` is `guide/start.md` or `guide/start/index.md`. */
export function copiesOfPage(path: string): string[] {
	const name = path.replace(/^\/+|\/+$/g, "");
	return name ? [`${name}.md`, `${name}/index.md`] : ["index.md"];
}

function quality(accept: string, type: string): number {
	const entry = accept.split(",").find((part) => part.split(";")[0]?.trim() === type);
	if (!entry) {
		return 0;
	}
	const q = /;\s*q=([\d.]+)/.exec(entry)?.[1];
	return q === undefined ? 1 : Number(q);
}
