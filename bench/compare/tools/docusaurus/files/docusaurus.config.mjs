/** Faster mode, and .md files as plain Markdown. Broken links are no reason to stop, as in the other tools. */
export default {
	title: "Bench",
	url: "https://example.com",
	baseUrl: "/",
	future: { v4: true, faster: true },
	onBrokenLinks: "ignore",
	markdown: { format: "detect", hooks: { onBrokenMarkdownLinks: "ignore", onBrokenMarkdownImages: "ignore" } },
	presets: [["classic", { docs: { routeBasePath: "/" }, blog: false }]],
};
