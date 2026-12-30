import type { LayoutProps, RenderContext } from "pancakemd";
import { Switch } from "./switch";

/** Goes to the same page in another language. */
export default function LanguageSwitch({ languages }: LayoutProps, context: RenderContext) {
	const { t } = context;
	const now = languages.find(({ current }) => current);
	if (!now) {
		return null;
	}
	return (
		<Switch
			class="pc-languages"
			icon="languages"
			label={t("languages")}
			value={now.label}
			items={languages.map((language) => ({ ...language, note: language.translated ? "" : t("language.missing") }))}
			context={context}
		/>
	);
}
