import { behavior } from "pancakemd/client";

type Data = Record<string, string | boolean>;
/** What a reader did that a visitor counter cannot see by itself. The search box and the feedback form say it. */
type Told = { name: string; data: Data };
type Send = (name: string, data?: Data) => [path: string, body: object];

const VISIT = "";
/** Milliseconds without a letter, after which a search counts as finished. */
const TYPED = 2000;

/** A visit has no name. Each service gets it in its own words. */
const SERVICES: Record<string, (id: string) => Send> = {
	plausible: (domain) => (name, props) => ["/api/event", { n: name || "pageview", u: location.href, d: domain, r: document.referrer || null, p: props, i: !name }],
	umami: (website) => (name, data) => [
		"/api/send",
		{
			type: "event",
			payload: {
				website,
				hostname: location.hostname,
				url: location.pathname + location.search,
				title: document.title,
				referrer: document.referrer,
				language: navigator.language,
				screen: `${screen.width}x${screen.height}`,
				...(name && { name, data }),
			},
		},
	],
	posthog: (key) => (name, data) => [
		"/i/v0/e/",
		{
			api_key: key,
			event: name || "$pageview",
			distinct_id: "$posthog_cookieless",
			properties: {
				...data,
				$cookieless_mode: true,
				$process_person_profile: false,
				$current_url: location.href,
				$host: location.host,
				$pathname: location.pathname,
				$referrer: document.referrer || "$direct",
				$raw_user_agent: navigator.userAgent,
				title: document.title,
			},
		},
	],
};

/** Sends visits itself, because the scripts of these services take up to 120 kB. Nothing is kept in the browser. */
export default behavior<HTMLElement>(".pc-analytics", ({ dataset }, { signal }) => {
	const make = SERVICES[dataset.service ?? ""]?.(dataset.id ?? "");
	if (!make || navigator.webdriver) {
		return;
	}
	const send = (name: string, data?: Data) => {
		const [path, body] = make(name, data);
		// As plain text a browser needs no question to the server first.
		fetch(dataset.server + path, { method: "POST", body: JSON.stringify(body), keepalive: true, credentials: "omit" }).catch(() => {});
	};
	let waiting = 0;
	const visit = () => {
		send(VISIT);
		if (dataset.missing !== undefined) {
			send("Page not found", { path: location.pathname });
		}
	};
	document.addEventListener(
		"pancakemd:event",
		(event) => {
			const { name, data } = (event as CustomEvent<Told>).detail;
			if (name === "search") {
				clearTimeout(waiting);
				waiting = data.found ? 0 : window.setTimeout(send, TYPED, "Search without result", { query: data.query });
			} else if (name === "feedback") {
				send("Feedback", { helpful: data.helpful ? "yes" : "no" });
			}
		},
		{ signal },
	);
	// Chrome can prepare a page that nobody opens.
	if ((document as { prerendering?: boolean }).prerendering) {
		document.addEventListener("prerenderingchange", visit, { once: true, signal });
	} else {
		visit();
	}
});
