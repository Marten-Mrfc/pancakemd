/** The letters and digits of an id. Other tools write the rest of it differently. */
const key = (id: string) => id.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** Goes to the heading for an address from another tool, such as `#test-concurrent` for `#testconcurrent`. */
export function goToMatch(id: string): void {
	const wanted = key(id);
	const heading = wanted && [...document.querySelectorAll(".pc-content [id]")].find((element) => key(element.id) === wanted);
	if (heading) {
		location.replace(`#${heading.id}`);
	}
}
