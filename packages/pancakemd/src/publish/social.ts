import { mkdirSync } from "node:fs";
import { rename } from "node:fs/promises";
import { basename, join } from "node:path";
import { cacheFolder } from "../cache-folder";
import type { ResolvedConfig } from "../config";
import { loadSharp } from "../images";
import { type CardFile, drawAnyCard, drawCard, writeCardFiles } from "../native";
import { PACKAGE } from "../package-dir";
import type { Diagnostic } from "../types";

type Sharp = NonNullable<Awaited<ReturnType<typeof loadSharp>>>;

export const FONTS = ["Regular", "Bold"].map((weight) => join(PACKAGE, `fonts/PancakemdSans-${weight}.otf`));
const STYLES = /<style\b/;
let fonts: Promise<unknown> | undefined;

export async function cardPng(root: string, svg: string): Promise<Uint8Array<ArrayBuffer>> {
	return drawCard(svg, FONTS) ?? (await otherPng(root, svg));
}

/** One of the user can have anything in it, and other scripts need a font of the system. sharp knows more of CSS. */
async function otherPng(root: string, svg: string): Promise<Uint8Array<ArrayBuffer>> {
	const sharp = STYLES.test(svg) ? await loadSharp(root) : undefined;
	const drawn = sharp ? undefined : drawAnyCard(svg, FONTS);
	if (drawn) {
		return drawn;
	}
	if (!sharp) {
		throw new Error("SocialCard does not give a drawing that PancakeMD can read");
	}
	fonts ??= addFonts(sharp);
	await fonts;
	return new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
}

/** Using a font file once makes it known to the SVG renderer too, so cards look the same on machines without fonts. */
async function addFonts(sharp: Sharp): Promise<void> {
	for (const fontfile of FONTS) {
		await sharp({ text: { text: "a", font: "PancakeMD Sans", fontfile } }).png().toBuffer();
	}
}

/** Writes the pictures of an edition while its pages still render. Pictures from earlier builds are used again. */
export class CardWriter {
	private known = new Set<string>();
	private writing: Promise<void>[] = [];
	private started = 0;
	private parts = 0;
	private cache: string;

	constructor(private config: ResolvedConfig) {
		this.cache = join(cacheFolder(config.root), "social");
	}

	/** Takes pictures as SVG, by path in the published folder. */
	add(cards: Map<string, string>): void {
		const files = [...cards].filter(([path]) => !this.known.has(path)).map(([path, svg]): CardFile => {
			this.known.add(path);
			return { svg, cached: join(this.cache, basename(path)), target: join(this.config.out, path) };
		});
		if (files.length === 0) {
			return;
		}
		this.started ||= performance.now();
		const job = this.write(files);
		// The build looks at what went wrong when all pages are done.
		job.catch(() => {});
		this.writing.push(job);
	}

	/** Waits for the last one. Without any picture the time is undefined. */
	async finish(): Promise<{ problems: Diagnostic[]; millis?: number }> {
		try {
			await Promise.all(this.writing);
			return { problems: [], millis: this.started ? performance.now() - this.started : undefined };
		} catch (error) {
			return { problems: [{ level: "warning", code: "image/social", message: `cannot make pictures for shared links: ${(error as Error).message}` }] };
		}
	}

	private async write(files: CardFile[]): Promise<void> {
		mkdirSync(this.cache, { recursive: true });
		await Promise.all(
			(await writeCardFiles(files, FONTS)).map(async ({ svg, cached, target }) => {
				const png = await otherPng(this.config.root, svg);
				const part = `${cached}.${process.pid}-${this.parts++}.part`;
				await Promise.all([Bun.write(part, png).then(() => rename(part, cached)), Bun.write(target, png)]);
			}),
		);
	}
}
