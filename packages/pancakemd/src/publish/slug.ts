/** A text as a name for files and addresses. Empty when it has no Latin letters or digits. */
export function slug(text: string): string {
	return text
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^a-z\d]+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 50);
}
