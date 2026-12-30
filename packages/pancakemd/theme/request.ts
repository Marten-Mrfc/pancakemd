/** One filled-in field of a request form. */
export interface RequestValue {
	name: string;
	/** Where it goes: path, query, header, form or part. */
	in: string;
	value: string | File;
	type?: string | undefined;
	/** One parameter with commas instead of one for each value of a list. */
	joined?: boolean | undefined;
	/** `filter[name]=x` instead of `name=x`. */
	deep?: boolean | undefined;
	/** Stands before a credential, such as Bearer. */
	prefix?: string | undefined;
}

/** The address with its parameters filled in. A relative server starts at the page's own website. */
export function requestUrl(server: string, path: string, values: RequestValue[], page: string): string {
	let filled = path;
	const query = new URLSearchParams();
	for (const field of values) {
		if (field.in === "path") {
			filled = filled.replaceAll(`{${field.name}}`, encodeURIComponent(listText(field)));
		}
		if (field.in === "query") {
			for (const [name, value] of queryParts(field)) {
				query.append(name, value);
			}
		}
	}
	const url = new URL(server.replace(/\/$/, "") + filled, page);
	for (const [name, value] of query) {
		url.searchParams.append(name, value);
	}
	return url.href;
}

function queryParts(field: RequestValue): [string, string][] {
	const { name, type, joined, deep } = field;
	const text = String(field.value);
	if (type === "array" && !joined) {
		return listItems(text).map((item) => [name, item]);
	}
	if (type === "object") {
		const entries = Object.entries(readObject(text) ?? {}).map(([key, value]): [string, string] => [key, plain(value)]);
		if (deep) {
			return entries.map(([key, value]) => [`${name}[${key}]`, value]);
		}
		return joined ? [[name, entries.flat().join(",")]] : entries;
	}
	return [[name, listText(field)]];
}

function listText({ type, value }: RequestValue): string {
	return type === "array" ? listItems(String(value)).join(",") : String(value);
}

function listItems(text: string): string[] {
	return text
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
}

export function readObject(text: string): Record<string, unknown> | undefined {
	try {
		const value: unknown = JSON.parse(text);
		return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
	} catch {
		return undefined;
	}
}

function plain(value: unknown): string {
	return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** The value of a credential: with its prefix once, and a name and password in base64. */
export function credential(value: string, prefix = ""): string {
	const text = value.trim();
	if (!prefix || text.toLowerCase().startsWith(`${prefix.toLowerCase()} `)) {
		return text;
	}
	if (prefix !== "Basic") {
		return `${prefix} ${text}`;
	}
	const encoded = text.includes(":") ? btoa(String.fromCharCode(...new TextEncoder().encode(text))) : text;
	return `${prefix} ${encoded}`;
}

/** JSON with line breaks. Left alone when it has a number that JavaScript cannot hold, because that would show another one. */
export function readable(text: string): string {
	if (/\d{16}/.test(text)) {
		return text;
	}
	try {
		return JSON.stringify(JSON.parse(text), null, 2);
	} catch {
		return text;
	}
}

/** Whether an answer can be shown as text. */
export function isText(type: string): boolean {
	return type === "" || /^text\/|json|xml|yaml|javascript|urlencoded|graphql/i.test(type);
}

export function sizeText(bytes: number, language: string): string {
	const [value, unit] = bytes < 1000 ? [bytes, "byte"] : bytes < 1e6 ? [bytes / 1000, "kilobyte"] : [bytes / 1e6, "megabyte"];
	return new Intl.NumberFormat(language, { style: "unit", unit, unitDisplay: unit === "byte" ? "long" : "short", maximumFractionDigits: 1 }).format(value);
}

/** A request as the form holds it, before the browser sends it. */
export interface FilledRequest {
	method: string;
	url: string;
	headers: [string, string][];
	body?: string | undefined;
	/** The fields of a form, sent as `application/x-www-form-urlencoded` or in parts. */
	form?: { isMultipart: boolean; fields: [string, string | File][] } | undefined;
}

/** The same request for a terminal. */
export function curlText({ method, url, headers, body, form }: FilledRequest): string {
	const parts = [`curl${method === "GET" ? "" : ` -X ${method}`} ${shell(url)}`];
	for (const [name, value] of headers) {
		parts.push(`-H ${shell(`${name}: ${value}`)}`);
	}
	for (const [name, value] of form?.fields ?? []) {
		if (value instanceof File) {
			parts.push(`-F ${shell(`${name}=@${value.name}`)}`);
		} else {
			parts.push(`${form?.isMultipart ? "--form-string" : "--data-urlencode"} ${shell(`${name}=${value}`)}`);
		}
	}
	if (body !== undefined) {
		parts.push(`--data-raw ${shell(body)}`);
	}
	return parts.join(" \\\n  ");
}

function shell(text: string): string {
	return `'${text.replaceAll("'", "'\\''")}'`;
}

export interface JsonToken {
	kind: "key" | "string" | "constant";
	start: number;
	end: number;
}

/** The parts of JSON that get a colour. Other text has none. */
export function jsonTokens(text: string): JsonToken[] {
	if (!/^\s*[[{]/.test(text)) {
		return [];
	}
	const tokens: JsonToken[] = [];
	for (const match of text.matchAll(/("(?:[^"\\\n]|\\.)*")(\s*:)?|\b(?:true|false|null)\b|-?\b\d[\d.eE+-]*/g)) {
		const [whole, quoted, colon] = match;
		const kind = quoted ? (colon ? "key" : "string") : "constant";
		tokens.push({ kind, start: match.index, end: match.index + (quoted ?? whole).length });
	}
	return tokens;
}
