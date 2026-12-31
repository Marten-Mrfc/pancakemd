import { createInterface } from "node:readline";
import { VERSION } from "../log";
import { hostedDocs, localDocs } from "../mcp/docs";
import { createProtocol } from "../mcp/protocol";

const PARSE_ERROR = -32700;

/** Lets a coding assistant search and read a site, over standard input and output, until the input ends. */
export async function mcp(site: string): Promise<void> {
	console.log = console.error;
	const docs = /^https?:/.test(site) ? await hostedDocs(site) : await localDocs(site);
	const respond = createProtocol(docs, { name: "pancakemd", version: VERSION });
	const answerTo = async (line: string) => {
		let message: unknown;
		try {
			message = JSON.parse(line);
		} catch {
			return { jsonrpc: "2.0", error: { code: PARSE_ERROR, message: "Not valid JSON" } };
		}
		return respond(message);
	};
	const pending = new Set<Promise<void>>();
	for await (const line of createInterface({ input: process.stdin })) {
		if (!line.trim()) {
			continue;
		}
		const work = answerTo(line).then((answer) => {
			pending.delete(work);
			if (answer) {
				process.stdout.write(`${JSON.stringify(answer)}\n`);
			}
		});
		pending.add(work);
	}
	await Promise.all(pending);
}
