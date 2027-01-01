import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "PancakeMD",
	logo: { light: "logo.svg", dark: "logo-dark.svg" },
	covers: "../packages/pancakemd/src/index.ts",
	indexNow: true,
	cloudflare: { name: "pancakemd-docs" },
	printPage: true,
	browserAi: true,
	socialImages: true,
	code: {
		links: {
			defineConfig: "reference/01-config.md",
			ComponentProps: "guide/06-components.md#a-new-component",
			LayoutProps: "guide/06-components.md#parts-of-the-page",
			behavior: "guide/07-scripts.md",
		},
	},
	/** For https://pancakemd.com, until 25 May 2027: https://developer.chrome.com/origintrials/ */
	webmcp: { originTrial: "Akaw8AL1eVStCzPN4+DnOoX3IZRhp+I30HNFkY8HCtuX9wiKDAebQ08xTPPqOuF0HggyuPWSw/+M4+b4Y6c/2gsAAABNeyJvcmlnaW4iOiJodHRwczovL3BhbmNha2VtZC5jb206NDQzIiwiZmVhdHVyZSI6IldlYk1DUCIsImV4cGlyeSI6MTgxMTIwMzIwMH0=" },
	description: "Documentation sites from a folder of Markdown.",
	nav: {
		guide: [
			"start",
			"features",
			"writing",
			"any-folder",
			"navigation",
			"images",
			"styles",
			"publishing",
			"cloudflare",
			{ label: "Your own parts", items: ["components", "scripts", "sharing", "landing-page"] },
			{ label: "For your readers", items: ["search", "accessibility", "ai", "print-offline"] },
			{ label: "Larger sites", items: ["languages", "versions", "blog", "api"] },
			"moving",
			"comparison",
		],
		components: [
			{ label: "Everyday", items: ["asides", "tabs", "steps", "code-blocks", "cards", "tables"] },
			{ label: "Text and layout", items: ["details", "columns", "badges-and-icons", "keys-and-commands", "quotes-and-buttons", "files"] },
			{ label: "More with code", items: ["code-groups", "tour", "try", "logs", "replay", "math"] },
			{ label: "Pictures and drawings", items: ["video", "compare", "hotspots", "chart", "diagrams", "flow"] },
			{ label: "Questions and choices", items: ["audience", "wizard", "decide", "checklist", "quiz", "spoiler"] },
			{ label: "Reference", items: ["fields", "demo", "glossary", "changelog"] },
		],
	},
	footer: {
		text: "PancakeMD is free software under the MIT licence. The name is for a stack of pages, served warm.",
		columns: [
			{ title: "Begin", links: [{ label: "Install", href: "/guide/start/" }, { label: "Move a site", href: "/guide/moving/" }, { label: "Compare tools", href: "/guide/comparison/" }, { label: "Publish", href: "/guide/publishing/" }] },
			{ title: "Look up", links: [{ label: "Components", href: "/components/" }, { label: "Options", href: "/reference/config/" }, { label: "Commands", href: "/reference/commands/" }, { label: "Style tokens", href: "/reference/tokens/" }] },
			{ title: "For AI tools", links: [{ label: "How it works", href: "/guide/ai/" }, { label: "llms.txt", href: "/llms.txt" }, { label: "The whole site as text", href: "/llms-full.txt" }] },
		],
	},
	search: { synonyms: [["colour", "color", "accent"], ["override", "replace", "customize"], ["publish", "deploy", "host"]] },
	math: { macros: { R: "\\mathbb{R}", norm: "\\left\\lVert #1 \\right\\rVert" } },
});
