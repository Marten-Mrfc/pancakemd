import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export default class KnownReporter implements Reporter {
	private known: string[] = [];
	private fixed: string[] = [];

	onTestEnd(test: TestCase, result: TestResult): void {
		for (const { type, description } of result.annotations) {
			const line = `  ${test.title}: ${description}`;
			if (type === "known") {
				this.known.push(line);
			}
			if (type === "fixed") {
				this.fixed.push(line);
			}
		}
	}

	onEnd(_result: FullResult): void {
		if (this.known.length > 0) {
			console.log(`\n${this.known.length} known problems, listed in tests/known-problems.ts:\n${this.known.sort().join("\n")}`);
		}
		if (this.fixed.length > 0) {
			console.log(`\nFixed, so remove from tests/known-problems.ts:\n${this.fixed.sort().join("\n")}`);
		}
	}
}
