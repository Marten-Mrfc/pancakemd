export interface ThemeColor {
	light: string;
	dark: string;
}

/** The same as --pc-bg. */
export const THEME_COLOR: ThemeColor = { light: "#f7f8fa", dark: "#1b1d21" };

/** Follows a --pc-bg from the user's styles when it is a plain colour, or one for each theme. */
export function themeColor(styles: string): ThemeColor {
	const value = [...styles.matchAll(/--pc-bg:\s*([^;}]+)/g)].at(-1)?.[1]?.trim() ?? "";
	const pair = /^light-dark\(\s*([^,()]+)\s*,\s*([^,()]+)\)$/.exec(value);
	if (pair?.[1] && pair[2]) {
		return { light: pair[1].trim(), dark: pair[2].trim() };
	}
	return value && !/[()]/.test(value) ? { light: value, dark: value } : THEME_COLOR;
}

const DEFAULT_ACCENT: ThemeColor = { light: "#2359a8", dark: "#8db6f2" };

/** The accent colour of the site per theme. The user's styles come last in the bundle. */
export function accentOf(styles: string): ThemeColor {
	const value = [...styles.matchAll(/--pc-accent:\s*([^;}]+)/g)].at(-1)?.[1]?.trim() ?? "";
	const part = String.raw`((?:[^(),]|\([^)]*\))+)`;
	const pair = new RegExp(String.raw`^light-dark\(\s*${part},\s*${part}\)$`).exec(value);
	const hex = (color: string | undefined, fallback: string) => (color && Bun.color(color.trim(), "hex")) || fallback;
	return { light: hex(pair?.[1] ?? value, DEFAULT_ACCENT.light), dark: hex(pair?.[2] ?? value, DEFAULT_ACCENT.dark) };
}

export function isLight(color: string): boolean {
	const [r = 0, g = 0, b = 0] = (Bun.color(color, "[rgb]") ?? []).map((part) => (part / 255) ** 2.2);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4;
}
