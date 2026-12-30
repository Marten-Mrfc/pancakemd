import { pathToFileURL } from "node:url";

export interface Position {
	line: number;
	character: number;
}

export interface Mistake {
	message: string;
	severity?: number;
	range: { start: Position };
}

interface Answer {
	id?: number;
	method?: string;
	params?: { items?: unknown[] };
	result?: unknown;
}

const HEADER_END = "\r\n\r\n";

/** Talks to the language server that an editor would use, over its input and output. */
export class LanguageServer {
	private process: Bun.Subprocess<"pipe", "pipe", "ignore">;
	private waiting = new Map<number, (result: unknown) => void>();
	private nextId = 0;
	isClosed = false;
	private ready: Promise<unknown>;

	constructor(command: string[], root: string) {
		this.process = Bun.spawn(command, { cwd: root, stdin: "pipe", stdout: "pipe", stderr: "ignore" });
		this.process.unref();
		void this.listen();
		const rootUri = pathToFileURL(root).href;
		const capabilities = { textDocument: { hover: { contentFormat: ["markdown"] }, diagnostic: {} } };
		const folders = [{ uri: rootUri, name: "site" }];
		this.ready = this.request("initialize", { processId: process.pid, rootUri, workspaceFolders: folders, capabilities }).then(() =>
			this.send({ method: "initialized", params: {} }),
		);
	}

	/** Runs something with a file that is not on the disk. */
	async withFile<T>(uri: string, languageId: string, text: string, run: () => Promise<T>): Promise<T> {
		await this.ready;
		this.send({ method: "textDocument/didOpen", params: { textDocument: { uri, languageId, version: 1, text } } });
		try {
			return await run();
		} finally {
			this.send({ method: "textDocument/didClose", params: { textDocument: { uri } } });
		}
	}

	/** What an editor shows for the name at each place, as Markdown. */
	hovers(uri: string, places: Position[]): Promise<(string | undefined)[]> {
		return Promise.all(
			places.map(async (position) => {
				const found = (await this.request("textDocument/hover", { textDocument: { uri }, position })) as { contents?: { value?: string } } | null;
				return found?.contents?.value;
			}),
		);
	}

	async mistakes(uri: string): Promise<Mistake[]> {
		const found = (await this.request("textDocument/diagnostic", { textDocument: { uri } })) as { items?: Mistake[] } | null;
		return (found?.items ?? []).filter(({ severity }) => severity === 1);
	}

	/** Undefined when the server has stopped. */
	private request(method: string, params: object): Promise<unknown> {
		if (this.isClosed) {
			return Promise.resolve(undefined);
		}
		const id = ++this.nextId;
		return new Promise((resolve) => {
			this.waiting.set(id, resolve);
			this.send({ id, method, params });
		});
	}

	private send(message: object): void {
		if (this.isClosed) {
			return;
		}
		const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...message }));
		this.process.stdin.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}${HEADER_END}`), body]));
		void this.process.stdin.flush();
	}

	private async listen(): Promise<void> {
		let rest = Buffer.alloc(0);
		for await (const chunk of this.process.stdout) {
			rest = this.read(Buffer.concat([rest, chunk]));
		}
		this.isClosed = true;
		for (const resolve of this.waiting.values()) {
			resolve(undefined);
		}
	}

	/** Handles every whole message, and returns what is left. */
	private read(data: Buffer): Buffer<ArrayBuffer> {
		let at = 0;
		for (;;) {
			const end = data.indexOf(HEADER_END, at);
			const size = Number(/Content-Length: (\d+)/i.exec(data.toString("latin1", at, Math.max(at, end)))?.[1]);
			const start = end + HEADER_END.length;
			if (end < 0 || !(start + size <= data.length)) {
				return Buffer.from(data.subarray(at));
			}
			this.handle(JSON.parse(data.toString("utf8", start, start + size)) as Answer);
			at = start + size;
		}
	}

	private handle({ id, method, params, result }: Answer): void {
		if (id === undefined) {
			return;
		}
		if (method) {
			this.send({ id, result: params?.items?.map(() => null) ?? null });
			return;
		}
		this.waiting.get(id)?.(result);
		this.waiting.delete(id);
	}
}
