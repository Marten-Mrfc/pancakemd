import type { LayoutProps, RenderContext } from "pancakemd";
import { Switch } from "./switch";

/** Goes to the same page in another version, or to the home page of a version that does not have it. */
export default function VersionSwitch({ versions }: LayoutProps, context: RenderContext) {
	const { t } = context;
	const now = versions.find(({ current }) => current);
	if (!now) {
		return null;
	}
	return (
		<Switch
			class="pc-versions"
			label={t("versions")}
			value={now.label}
			items={versions.map((version) => ({
				...version,
				note: version.external || version.exists ? t(`version.${version.status}`) : t("switch.missing"),
			}))}
			context={context}
		/>
	);
}
