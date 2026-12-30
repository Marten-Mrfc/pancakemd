import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "Northlight handbook",
	description: "How we work at Northlight, a small design and code studio.",
	look: "print",
	footer: { text: "Northlight is a made-up studio. This site is a PancakeMD example." },
	/** The whole handbook on one page, to print for a new colleague. */
	printPage: true,
	math: true,
	/** For the people who work here, and nobody else. A password on the server is what really keeps others out. */
	searchEngines: false,
	aiCrawlers: "refuse",
	search: { synonyms: [["holiday", "vacation", "leave"], ["ill", "sick"], ["invoice", "bill"]] },
});
