import { chromium } from "@playwright/test";
import { type Load, load, serve } from "./slow-phone";

const HELP = `usage: bun bench/reader.ts <folder of a build> [route ...] [--rounds <n>]

Opens pages of a built site as a reader with a slow phone does: a processor that is 6 times slower, and a mobile
network with 1.6 Mbit/s and 150 ms delay. Prints the median of the rounds (default 3).`;

function median(values: number[]): number {
	return values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

const args = process.argv.slice(2);
const at = args.indexOf("--rounds");
const rounds = at < 0 ? 3 : Number(args.splice(at, 2)[1]);
const [folder, ...routes] = args;
if (!folder || args.includes("--help") || !(rounds > 0)) {
	console.log(HELP);
	process.exit(folder ? 0 : 1);
}
const server = await serve(folder);
const browser = await chromium.launch();
const columns: (keyof Load)[] = ["paint", "largest", "ready", "blocked", "shift", "requests", "kilobytes", "elements"];
console.log(`| Page | First text | Largest part | Scripts ready | Blocked | Shift | Requests | kB | Elements |\n|${" --- |".repeat(9)}`);
for (const route of routes.length > 0 ? routes : ["/"]) {
	const loads: Load[] = [];
	for (let i = 0; i < rounds; i++) {
		loads.push(await load(browser, server.url + route));
	}
	const cells = columns.map((column) => {
		const value = median(loads.map((result) => result[column]));
		return ["paint", "largest", "ready", "blocked"].includes(column)
			? `${value.toFixed(0)} ms`
			: value.toFixed(column === "shift" ? 4 : column === "kilobytes" ? 1 : 0);
	});
	console.log(`| ${[route, ...cells].join(" | ")} |`);
}
await browser.close();
server.close();
process.exit(0);
