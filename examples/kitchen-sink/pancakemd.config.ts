import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "Kitchen sink",
	description: "Every PancakeMD component, with every option and the awkward cases.",
	links: [
		{ label: "Source", href: "https://example.com/source" },
		{ label: "Chat", href: "https://example.com/chat", icon: "message-circle" },
		{
			label: "More",
			items: [
				{ label: "Prose", href: "/layout/prose/", icon: "file-text" },
				{ label: "Lamp makers of the world", href: "https://example.com/makers" },
			],
		},
	],
	footer: {
		text: "Lantern is a made-up program.",
		columns: [
			{ title: "Areas", links: [{ label: "Blocks", href: "/blocks/aside/" }, { label: "Layout", href: "/layout/prose/" }] },
			{ title: "Elsewhere", links: [{ label: "Example", href: "https://example.com" }] },
		],
	},
	site: "https://kitchen-sink.example",
	socialImages: true,
	math: { macros: { R: "\\mathbb{R}" } },
	feedback: "/feedback",
	code: { links: { createLamp: "code/code-groups.md" } },
});
