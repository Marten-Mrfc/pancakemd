import { type WorkerSite, bodyOf, plain } from "./site";

/** The parts of a D1 database that this needs. */
export interface Database {
	prepare(sql: string): Statement;
	batch(statements: Statement[]): Promise<unknown>;
}

interface Statement {
	bind(...values: unknown[]): Statement;
}

export interface Limit {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

const TABLE = "CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY, date TEXT NOT NULL, page TEXT NOT NULL, helpful TEXT NOT NULL, message TEXT NOT NULL)";
const LONGEST_PAGE = 500;
const LONGEST_MESSAGE = 2000;

/** Keeps the answers to "Was this page helpful?". Nothing about the reader is kept: the address only counts how many came from it this minute. */
export async function keepFeedback(request: Request, { base }: WorkerSite, database: Database, limit?: Limit): Promise<Response> {
	if (request.method !== "POST") {
		return plain(405, "This takes the answers to the question below each page.", { Allow: "POST" });
	}
	const { origin } = new URL(request.url);
	if (request.headers.get("Origin") !== origin) {
		return plain(403, "Only the pages of this site can send feedback.");
	}
	const allowed = await limit?.limit({ key: request.headers.get("CF-Connecting-IP") ?? "" });
	if (allowed?.success === false) {
		return plain(429, "That is a lot of feedback. Try again in a minute.", { "Retry-After": "60" });
	}
	const text = await bodyOf(request);
	const form = new URLSearchParams(text ?? "");
	const page = form.get("page") ?? "";
	const helpful = form.get("helpful") ?? "";
	if (!page.startsWith(base) || page.length > LONGEST_PAGE || (helpful !== "yes" && helpful !== "no")) {
		return plain(400, "This needs a page, and yes or no.");
	}
	const message = (form.get("message") ?? "").trim().slice(0, LONGEST_MESSAGE);
	const row = database.prepare("INSERT INTO feedback (date, page, helpful, message) VALUES (?, ?, ?, ?)").bind(new Date().toISOString(), page, helpful, message);
	await database.batch([database.prepare(TABLE), row]);
	// Without scripts the browser shows the answer, so it goes back to the page.
	const isForm = request.headers.get("Sec-Fetch-Mode") === "navigate";
	return isForm ? new Response(null, { status: 303, headers: { Location: new URL(page.replace(/^\/+/, "/"), origin).href } }) : new Response(null, { status: 204 });
}
