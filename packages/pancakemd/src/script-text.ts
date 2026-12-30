type Transpiler = new (options: object) => { transformSync(code: string): string };

/** Named here, because the types of Bun are not in every project that reads this file. */
const { Transpiler } = (globalThis as unknown as { Bun: { Transpiler: Transpiler } }).Bun;
const transpiler = new Transpiler({ loader: "js", minify: { whitespace: true, syntax: true, identifiers: true } });

/** A function as the shortest text that runs it, to put in a page. */
export function scriptText(run: () => void): string {
	return transpiler.transformSync(`(${String(run)})()`).trim().replaceAll("</", "<\\/");
}
