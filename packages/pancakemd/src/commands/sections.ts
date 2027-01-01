/** The sections that `pancakemd add` knows by itself, each a page or a folder in `section-files/`, with what they are. */
export const ABOUT: Record<string, string> = {
	blog: "Dated posts, with authors, tags and a feed",
	changelog: "What changed in each version, from your CHANGELOG.md if you have one",
	api: "A page for every endpoint of an OpenAPI file",
	tutorial: "A first result, step by step",
	faq: "Questions that open to their answer",
	troubleshooting: "Questions that lead to the cause, and messages with their solution",
	glossary: "Your terms, explained where they are used",
	roadmap: "What is planned, in progress and done, on a board",
	errors: "Each error code with its cause and solution, to paste a message in",
};

/** The kinds of page that `pancakemd add page` knows, each a file in `page-kinds/`. */
export const KINDS: Record<string, string> = {
	"how-to": "Steps to get one thing done",
	tutorial: "A first result, for somebody new",
	reference: "Options and values to look up",
	explanation: "How something works, and why",
	troubleshooting: "From what you see to the solution",
	post: "News with a date, for the blog",
	blank: "Only a title",
};

/** What `pancakemd add` connects a site to. */
export const SERVICES_ABOUT: Record<string, string> = {
	cloudflare: "Hosting, with search for AI agents and stored feedback",
	"github-pages": "Hosting from your repository, and a check of each pull request",
	plausible: "Visitor counts without cookies",
	umami: "Visitor counts without cookies, also on your own server",
	posthog: "Visits next to what people do in your product",
	comments: "A discussion on GitHub below your posts",
};
