import { behavior } from "pancakemd/client";

const GISCUS = "https://giscus.app";
/** Languages of giscus that it writes in another way, or does not have. */
const LANGUAGES: Record<string, string> = { zh: "zh-CN", "pt-BR": "pt", nb: "en", sv: "en", fi: "en" };
const NEAR = "600px";

/** Loads the discussion when it is almost on the screen, and keeps its colours like those of the page. */
export default behavior<HTMLElement>(".pc-comments", (element, { signal }) => {
	const theme = () => document.documentElement.dataset.pcTheme ?? "preferred_color_scheme";
	const near = new IntersectionObserver(
		([entry]) => {
			if (!entry?.isIntersecting) {
				return;
			}
			near.disconnect();
			const script = document.createElement("script");
			script.src = `${GISCUS}/client.js`;
			script.crossOrigin = "anonymous";
			const { lang = "en", ...repository } = element.dataset;
			Object.assign(script.dataset, { ...repository, mapping: "pathname", strict: "1", reactionsEnabled: "1", inputPosition: "top", lang: LANGUAGES[lang] ?? lang, theme: theme() });
			element.append(script);
		},
		{ rootMargin: NEAR },
	);
	near.observe(element);
	const follow = new MutationObserver(() => {
		element.querySelector("iframe")?.contentWindow?.postMessage({ giscus: { setConfig: { theme: theme() } } }, GISCUS);
	});
	follow.observe(document.documentElement, { attributeFilter: ["data-pc-theme"] });
	signal.addEventListener("abort", () => {
		near.disconnect();
		follow.disconnect();
	});
});
