import { type AssistantLink, type LayoutProps, type RenderContext, type SiteInfo, markdownHref, raw } from "pancakemd";
import { component } from "pancakemd/components";

const Icon = component("Icon");

/** Addresses that start a conversation with a question filled in. */
const ASSISTANTS: Record<string, AssistantLink> = {
	chatgpt: { label: "ChatGPT", href: "https://chatgpt.com/?q={prompt}" },
	claude: { label: "Claude", href: "https://claude.ai/new?q={prompt}" },
	perplexity: { label: "Perplexity", href: "https://www.perplexity.ai/?q={prompt}" },
};

/** Stand for the addresses of a page in the HTML that all pages share. */
const MARKDOWN = "pc:markdown";
const PROMPT = "pc:prompt";
const FEED = "pc:feed";
const shared = new WeakMap<SiteInfo, Map<boolean, string>>();

/** "Copy page" with a menu. The menu needs no script; copying does, so without scripts the button is a link. */
export default function PageActions({ site, page }: LayoutProps, { t }: RenderContext) {
	if (!site.markdown || page.frontmatter.llms === false || page.route === "/404/") {
		return null;
	}
	const hasFeed = Boolean(site.origin && page.feed);
	const known = shared.get(site) ?? new Map<boolean, string>();
	const html = known.get(hasFeed) ?? (<Actions site={site} hasFeed={hasFeed} t={t} />).value;
	shared.set(site, known.set(hasFeed, html));
	const markdown = encodeURI(markdownHref(site.base, page));
	const prompt = encodeURIComponent(t("actions.prompt", { url: `${site.origin}${markdown}` }));
	return raw(html.replaceAll(MARKDOWN, () => markdown).replaceAll(PROMPT, () => prompt).replace(FEED, () => `${site.base}${page.feed?.slice(1)}`));
}

function Actions({ site, hasFeed, t }: Pick<RenderContext, "site" | "t"> & { hasFeed: boolean }) {
	const assistants = site.origin ? site.assistants.map((item) => (typeof item === "string" ? ASSISTANTS[item] : item)) : [];
	return (
		<div class="pc-actions">
			<a class="pc-actions-copy" href={MARKDOWN} data-pc-copy-page>
				<span class="pc-actions-icon">
					<Icon name="copy" />
					<Icon name="check" />
				</span>
				<span class="pc-actions-label">{t("actions.copy")}</span>
			</a>
			<button type="button" class="pc-actions-more" popovertarget="pc-actions-menu" aria-label={t("actions.more")}>
				<Icon name="chevron-down" />
			</button>
			<div class="pc-actions-menu" id="pc-actions-menu" popover="auto">
				<ul>
					<li>
						<a href={MARKDOWN} autofocus>
							<Icon name="file-text" />
							{t("actions.markdown")}
						</a>
					</li>
					{hasFeed && (
						<li>
							<a href={FEED}>
								<Icon name="rss" />
								{t("actions.feed")}
							</a>
						</li>
					)}
					{site.printPage && (
						<li>
							<a href={`${site.base}print/`}>
								<Icon name="printer" />
								{t("actions.print")}
							</a>
						</li>
					)}
					{assistants.map(
						(assistant) =>
							assistant && (
								<li>
									<a href={assistant.href.replace("{prompt}", PROMPT)} target="_blank" rel="noopener" data-pc-assistant={assistant.label}>
										<Icon name="message-circle" />
										{t("actions.open", { name: assistant.label })}
										<Icon name="arrow-up-right" alt={t("actions.tab")} />
									</a>
								</li>
							),
					)}
					{site.browserAi.summary && <Assist job="summary" label={t("assist.summary")} hint={t("assist.download.hint")} icon="sparkles" />}
					{site.browserAi.ask && <Assist job="ask" label={t("assist.ask")} hint={t("assist.download.hint")} icon="message-circle-question-mark" />}
				</ul>
			</div>
		</div>
	);
}

/** Shows itself when the browser has a model that can do this. */
function Assist({ job, label, hint, icon }: { job: string; label: string; hint: string; icon: string }) {
	return (
		<li data-pc-ai={job} hidden>
			<button type="button">
				<Icon name={icon} />
				<span>
					<span data-pc-ai-label>{label}</span>
					<small data-pc-ai-hint hidden>
						{hint}
					</small>
				</span>
			</button>
		</li>
	);
}
