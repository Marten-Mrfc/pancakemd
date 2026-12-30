import type { UserConfig } from "./types";

export { component } from "./components";
export { type PageMetadata, extraTags, pageMetadata, translations } from "./publish/meta";
export { type IconShape, iconShape, similarIcon } from "./icons";
export { type Child, Fragment, Html, once, raw, toHtml } from "./jsx-runtime";
export { scriptText } from "./script-text";
export type * from "./types";
export type { TextKey, Translate } from "./i18n/text";

export function defineConfig(config: UserConfig): UserConfig {
	return config;
}
export { editHref, markdownHref } from "./links";
