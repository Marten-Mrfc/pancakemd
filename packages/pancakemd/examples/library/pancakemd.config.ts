import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "Kettle",
	description: "Background jobs for TypeScript, stored in the database you already have.",
	announcement: { text: "Kettle 2.0 is out: what changed, and how to move.", href: "/blog/kettle-2/" },
	links: [
		{
			label: "Community",
			items: [
				{ label: "Chat", href: "https://example.com/kettle/chat", icon: "message-circle" },
				{ label: "Discussions", href: "https://example.com/kettle/discussions", icon: "messages-square" },
			],
		},
		{ label: "Source", href: "https://example.com/kettle" },
	],
	editLink: "https://example.com/kettle/edit/main/docs/{path}",
	footer: { text: "Kettle is a made-up library. This site is a PancakeMD example." },
	nav: {
		guide: [
			"install",
			"first-job",
			{ label: "When it runs", icon: "clock", items: ["job-states", "retries", "scheduling"] },
			{ label: "Going live", icon: "rocket", items: ["testing", "production"] },
		],
	},
	search: { synonyms: [["job", "task"], ["retry", "attempt"], ["cron", "schedule"]] },
	/** These names become links wherever they stand in code. */
	code: {
		links: {
			queue: "reference/queue.md",
			work: "reference/work.md",
			Stop: "guide/retries.md#give-up-at-once",
		},
	},
	printPage: true,
});
