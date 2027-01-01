/** The sections that `pancakemd add` knows by itself, each a page or a folder in `section-files/`, with what they are. */
export const ABOUT: Record<string, string> = {
	blog: "Dated posts, with authors, tags and a feed",
	changelog: "What changed in each version, from your CHANGELOG.md if you have one",
	api: "A page for every endpoint of an OpenAPI file",
	tutorial: "A first result, step by step",
	faq: "Questions that open to their answer",
	troubleshooting: "Questions that lead to the cause, and messages with their solution",
	glossary: "Your terms, explained where they are used",
};
