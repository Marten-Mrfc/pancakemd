import type { LayoutProps } from "pancakemd";

/** Where a service takes visits, when it runs on its own servers. */
const SERVERS = { plausible: "https://plausible.io", umami: "https://gateway.umami.is", posthog: "https://us.i.posthog.com" };

/** Counts visits at the service in the config. In `pancakemd dev` there is nothing to count. */
export default function Analytics({ site, page }: LayoutProps) {
	if (!site.analytics || site.dev) {
		return null;
	}
	const { service, id, server = SERVERS[service] } = site.analytics;
	return <span class="pc-analytics" hidden data-service={service} data-id={id} data-server={server} data-missing={page.route === "/404/"} />;
}
