import { defineConfig } from "pancakemd";

export default defineConfig({
	title: "Chairside help",
	description: "Answers for salons that take bookings with Chairside.",
	/** The Dutch pages are in `content/nl`. A page that is not there yet shows in English, with a line that says so. */
	languages: ["en", { code: "nl", title: "Hulp bij Chairside", description: "Antwoorden voor salons die met Chairside werken." }],
	announcement: { text: "Online payments now work with Apple Pay and Google Pay.", href: "/news/" },
	links: [{ label: "Open Chairside", href: "https://example.com/app" }],
	footer: {
		text: "Chairside is a made-up product. This site is a PancakeMD example.",
		columns: [
			{ title: "Help", links: [{ label: "Set up your salon", href: "/start/" }, { label: "Contact us", href: "/contact/" }] },
			{ title: "Chairside", links: [{ label: "What is new", href: "/news/" }, { label: "Status", href: "https://example.com/status" }] },
		],
	},
	/** Asks "Was this page helpful?" below every page, and sends the answers here. */
	feedback: "https://example.com/feedback",
	search: {
		synonyms: [["appointment", "booking"], ["customer", "client"], ["cancel", "cancellation"], ["afspraak", "boeking"]],
		report: "mailto:help@example.com?subject=I%20did%20not%20find%20{query}",
	},
	/** Pictures for shared links, one for each page. Used once `site` is set. */
	socialImages: true,
});
