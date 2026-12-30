const TONES: Record<string, string> = {
	GET: "info",
	QUERY: "info",
	POST: "success",
	PUT: "warning",
	PATCH: "special",
	DELETE: "danger",
};

export function methodTone(method: string): string {
	return TONES[method.toUpperCase()] ?? "note";
}

export function escapeText(text: string): string {
	return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
