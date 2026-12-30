export interface Word {
	/** The word as it is in the index: lower case, no accents. */
	term: string;
	start: number;
	end: number;
}

/** The same list as in crates/core/src/search/words.rs. */
const STOPWORDS = new Set(
	"a aan an and are as at be bij by can dat de deze een en for from has have het how i if in into is it its je naar niet not of on ook or our so that the their then there these this to van voor was we were what when will with wordt you your zijn".split(
		" ",
	),
);
/** Words that turn a few terms into a question. */
const FILLERS = new Set("any could did do does get hoe ik kan make me mijn my need one should some waar waarom want way where which who why wil would".split(" "));
const MAX_CHARS = 40;
const UNSPACED = "\\u0e00-\\u0eff\\u1000-\\u109f\\u1780-\\u17ff\\u3040-\\u30ff\\u3400-\\u4dbf\\u4e00-\\u9fff\\uf900-\\ufaff\\u{20000}-\\u{3ffff}";
const LETTER = `(?![${UNSPACED}])[\\p{Alphabetic}\\p{N}]`;
const RUN = new RegExp(
	`[${UNSPACED}]+|${LETTER}(?:${LETTER}|[\\u0300-\\u036f]|_+(?=${LETTER})|(?<=\\p{N})\\.(?=\\p{N}))*(?:(\\+\\+|#)(?!${LETTER}))?`,
	"gu",
);
const HUMP = /(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|_+/u;
const LETTERS: Record<string, string> = { ß: "ss", æ: "ae", œ: "oe", ø: "o", ł: "l", đ: "d", ı: "i", ς: "σ" };

export function isStopword(term: string): boolean {
	return STOPWORDS.has(term);
}

export function isFiller(term: string): boolean {
	return isStopword(term) || FILLERS.has(term);
}

export function fold(text: string): string {
	const plain = text.toLowerCase();
	if (/^[\0-\x7f]*$/.test(plain)) {
		return plain;
	}
	return plain
		.replace(/[ßæœøłđıς]/g, (letter) => LETTERS[letter] ?? letter)
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.normalize("NFC");
}

/** The words of a text with their place in it. `words` in crates/core/src/search/words.rs must agree. */
export function words(text: string): Word[] {
	const found: Word[] = [];
	const add = (term: string, start: number, end: number) => {
		if (term && !/^\d$/.test(term) && [...term].length <= MAX_CHARS) {
			found.push({ term, start, end });
		}
	};
	for (const match of text.matchAll(RUN)) {
		const start = match.index;
		const run = match[0];
		const end = start + run.length;
		if (new RegExp(`^[${UNSPACED}]`, "u").test(run)) {
			let at = start;
			const chars = [...run];
			chars.forEach((char, i) => {
				const pair = char + (chars[i + 1] ?? "");
				add(pair, at, at + pair.length);
				at += char.length;
			});
			continue;
		}
		const symbol = match[1] ?? "";
		const name = symbol ? run.slice(0, -symbol.length) : run;
		const whole = fold(name).replaceAll("_", "");
		if (symbol) {
			add(whole + symbol, start, end);
		}
		if (whole.length === 1 && /['’]/.test(text[start - 1] ?? "") && !symbol) {
			continue;
		}
		add(whole, start, end);
		const parts = name.split(HUMP);
		if (parts.length > 1) {
			for (const part of parts.map(fold)) {
				if (part.length > 1 && part.length < whole.length) {
					add(part, start, end);
				}
			}
		}
	}
	return found;
}

/**
 * Ways to write a word without its ending, for English and Dutch: lamps, dimmed, configuring, lampen, ramen, huizen.
 * Two words belong together when they share one.
 */
export function stems(word: string): string[] {
	const found = [word];
	const add = (stem: string) => {
		if (stem.length >= 3 && !found.includes(stem)) {
			found.push(stem);
		}
	};
	if (!/^\p{L}{4,}$/u.test(word)) {
		return found;
	}
	if (word.endsWith("ies")) {
		add(`${word.slice(0, -3)}y`);
	}
	if (word.endsWith("s") && !word.endsWith("ss")) {
		add(word.slice(0, -1));
	}
	const root = word.replace(/(?:ing|ed|es|en|er|e)$/, "");
	if (root === word || root.length < 3 || !/[aeiouy]/.test(root)) {
		return found;
	}
	add(root);
	const last = root.at(-1) ?? "";
	if (last === root.at(-2)) {
		add(root.slice(0, -1));
	}
	if (word.endsWith("en")) {
		const hard = root.replace(/z$/, "s").replace(/v$/, "f");
		add(hard);
		add(hard.replace(/([aeou])([^aeiou])$/, "$1$1$2"));
	}
	return found;
}

/** Edits between a typed word and a word or, with `prefix`, the start of a word. Stops counting above `limit`. */
export function distance(typed: string, word: string, limit: number, prefix = false): number {
	if (typed.length - word.length > limit || (!prefix && word.length - typed.length > limit)) {
		return limit + 1;
	}
	const width = Math.min(word.length, typed.length + limit);
	let before: number[] = [];
	let row = Array.from({ length: width + 1 }, (_, i) => i);
	for (let i = 1; i <= typed.length; i++) {
		const next = [i];
		for (let j = 1; j <= width; j++) {
			const same = typed[i - 1] === word[j - 1];
			let cost = Math.min((row[j - 1] as number) + (same ? 0 : 1), (row[j] as number) + 1, (next[j - 1] as number) + 1);
			if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) {
				cost = Math.min(cost, (before[j - 2] as number) + 1);
			}
			next.push(cost);
		}
		if (Math.min(...next) > limit) {
			return limit + 1;
		}
		before = row;
		row = next;
	}
	return prefix ? Math.min(...row) : (row[width] as number);
}
