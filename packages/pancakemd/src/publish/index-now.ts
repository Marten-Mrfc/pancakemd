import type { ResolvedConfig } from "../config";

/** Proves that who sends addresses can also publish on the site. Everyone can read it, so it follows from the address. */
export function indexNowKey({ site = "", base }: Pick<ResolvedConfig, "site" | "base">): string {
	return new Bun.CryptoHasher("sha256").update(`pancakemd ${site}${base}`).digest("hex").slice(0, 32);
}

export function indexNowFiles(config: ResolvedConfig): [string, string][] {
	const key = indexNowKey(config);
	return config.indexNow && config.site ? [[`${key}.txt`, key]] : [];
}
