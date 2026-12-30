import type { LayoutProps, RenderContext } from "pancakemd";

/** "Was this page helpful?" It sends nothing before the reader answers, and without scripts it is a plain form with two buttons. */
export default function Feedback({ site, page }: LayoutProps, { t }: RenderContext) {
	if (!site.feedback || page.frontmatter.feedback === false || page.listing || page.route === "/404/") {
		return null;
	}
	return (
		<form class="pc-feedback" method="post" action={site.feedback} data-pc-dev={site.dev}>
			<input type="hidden" name="page" value={`${site.base}${page.route.slice(1)}`} />
			<div class="pc-feedback-ask" role="group" aria-labelledby="pc-feedback-question">
				<p id="pc-feedback-question">{t("feedback.question")}</p>
				<button type="submit" name="helpful" value="yes">
					{t("feedback.yes")}
				</button>
				<button type="submit" name="helpful" value="no">
					{t("feedback.no")}
				</button>
			</div>
			<template>
				<p class="pc-feedback-status" role="status" data-thanks={t("feedback.thanks")} data-failed={t("feedback.failed")} data-empty={t("feedback.empty")} />
				<div class="pc-feedback-more" hidden>
					<label for="pc-feedback-message">{t("feedback.more")}</label>
					<textarea id="pc-feedback-message" name="message" rows={3} maxlength={2000} />
					<button type="button">{t("feedback.send")}</button>
				</div>
			</template>
		</form>
	);
}
