/** Texts by name. Forgets the oldest ones once they are too long together. */
export class RecentTexts {
	private texts = new Map<string, string>();
	private size = 0;

	constructor(private limit: number) {}

	get(name: string): string | undefined {
		return this.texts.get(name);
	}

	set(name: string, text: string): void {
		this.forget(name);
		this.texts.set(name, text);
		this.size += text.length;
		for (const oldest of this.texts.keys()) {
			if (this.size <= this.limit || oldest === name) {
				return;
			}
			this.forget(oldest);
		}
	}

	private forget(name: string): void {
		this.size -= this.texts.get(name)?.length ?? 0;
		this.texts.delete(name);
	}
}
