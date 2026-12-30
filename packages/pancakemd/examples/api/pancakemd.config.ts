import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "Parcelroute API",
	description: "Book a courier, follow the parcel and hear when it arrives.",
	links: [
		{ label: "Dashboard", href: "https://example.com/dashboard" },
		{ label: "Status", href: "https://example.com/status", icon: "activity" },
	],
	footer: { text: "Parcelroute is a made-up service. This site is a PancakeMD example." },
	/** The languages of the sample requests. The first is shown until a reader picks another. */
	api: { samples: ["curl", "javascript", "python", "go", "php"] },
	search: { synonyms: [["parcel", "shipment", "package"], ["key", "token"], ["courier", "carrier"]] },
	/** Assistants may answer from these pages, but nobody may train a model on them. */
	aiCrawlers: "no-training",
	nav: ["index", "first-shipment", "signing-in", "statuses", "webhooks", "errors", "changelog", "..."],
});
