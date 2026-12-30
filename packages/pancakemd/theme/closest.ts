type Entry = [href: string, title: string];

const ENOUGH = 0.45;
const ENDING = /(?:\/index)?(?:\.(?:html?|mdx?))?\/*$/;

/** The pages whose address looks most like the one asked for. The last part counts most, as pages move between folders. */
export function closest(path: string, pages: Entry[], limit = 3): Entry[] {
	const wanted = parts(path);
	return pages
		.map((page): [number, Entry] => {
			const known = parts(page[0]);
			const last = alike(wanted.at(-1) ?? "", known.at(-1) ?? "");
			return [last * 0.75 + alike(wanted.join("/"), known.join("/")) * 0.25, page];
		})
		.filter(([score]) => score >= ENOUGH)
		.sort((a, b) => b[0] - a[0])
		.slice(0, limit)
		.map(([, page]) => page);
}

/** The page that an old address meant for sure: the same path with a number to sort by, another case or an ending such as `.html`. */
export function sameAs(path: string, pages: Entry[]): string | undefined {
	const plain = (address: string) => address.toLowerCase().replace(ENDING, "");
	const wanted = plain(path).replace(/(?<=\/)\d{1,3}[-_.]+(?=[^\d/])/g, "");
	const found = pages.filter(([href]) => plain(href) === wanted);
	return found.length === 1 ? found[0]?.[0] : undefined;
}

function parts(path: string): string[] {
	const clean = path.toLowerCase().replace(ENDING, "");
	return clean.split("/").filter(Boolean).map((part) => part.replace(/^\d+[-_.]/, ""));
}

/** From 0 to 1: the share of neighbouring letter pairs that two words have in common. */
function alike(a: string, b: string): number {
	if (a === b) {
		return 1;
	}
	const pairs = (word: string) => Array.from({ length: Math.max(0, word.length - 1) }, (_, i) => word.slice(i, i + 2));
	const left = pairs(b);
	const total = left.length + Math.max(0, a.length - 1);
	let shared = 0;
	for (const pair of pairs(a)) {
		const at = left.indexOf(pair);
		if (at >= 0) {
			left.splice(at, 1);
			shared++;
		}
	}
	return total === 0 ? 0 : (2 * shared) / total;
}
