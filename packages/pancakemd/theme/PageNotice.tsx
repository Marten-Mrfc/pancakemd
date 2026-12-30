import type { LayoutProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";

const Icon = component("Icon");

interface Notice {
	tone: string;
	text: string;
	href?: string;
	link?: string;
}

/** Says when a page is about another version, is not translated, or has a translation that is behind. */
export default function PageNotice(props: LayoutProps, { t }: RenderContext) {
	const notices = [versionNotice(props, t), languageNotice(props, t)].filter((notice) => notice !== undefined);
	return (
		<>
			{notices.map(({ tone, text, href, link }) => (
				<p class="pc-notice" data-pc-tone={tone} role="note">
					<Icon name={tone === "note" ? "languages" : "history"} />
					<span>
						{text} {href && <a href={href}>{link}</a>}
					</span>
				</p>
			))}
		</>
	);
}

function versionNotice({ versions }: LayoutProps, t: RenderContext["t"]): Notice | undefined {
	const now = versions.find(({ current }) => current);
	const today = versions.find(({ status }) => status === "current");
	if (!now || !today || now === today) {
		return undefined;
	}
	const values = { version: now.label, current: today.label };
	return {
		tone: "warning",
		text: t(`notice.${now.status}`, values),
		href: today.href,
		link: t(today.exists ? "notice.page" : "notice.home", values),
	};
}

function languageNotice({ page, languages }: LayoutProps, t: RenderContext["t"]): Notice | undefined {
	if (page.fallback) {
		return { tone: "note", text: t("notice.untranslated") };
	}
	const { lastUpdated, originalUpdated } = page;
	const [original] = languages;
	if (!original || !lastUpdated || !originalUpdated || originalUpdated <= lastUpdated) {
		return undefined;
	}
	return { tone: "note", text: t("notice.outdated"), href: original.href, link: t("notice.original", { language: original.label }) };
}
