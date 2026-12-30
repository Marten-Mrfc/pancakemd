/** Widths of the characters from space to "~" in the bold font of social cards, in hundredths of the text size. */
const WIDTHS = [
	24, 34, 55, 65, 65, 102, 67, 34, 38, 38, 56, 68, 33, 47, 33, 39, 67, 43, 63, 65, 68, 64, 65, 58, 65, 65, 33, 34, 68, 68, 68, 56, 102, 75, 66, 74,
	72, 61, 59, 75, 75, 28, 58, 72, 57, 93, 76, 77, 65, 78, 66, 65, 67, 73, 75, 104, 74, 73, 66, 38, 39, 38, 49, 48, 37, 58, 63, 59, 63, 60, 40, 63,
	62, 27, 27, 58, 27, 91, 62, 61, 63, 63, 41, 56, 37, 62, 60, 85, 58, 60, 57, 47, 37, 47, 68,
];
const OTHER = 66;
const WIDE = 100;
/** Chinese, Japanese, Korean and emoji, which may also break anywhere. */
const IS_WIDE = /[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7ff\uf900-\ufaff\uff00-\uff60]|\p{Extended_Pictographic}/u;

export function textWidth(text: string, size: number): number {
	const units = [...text].reduce((sum, char) => sum + (IS_WIDE.test(char) ? WIDE : (WIDTHS[char.charCodeAt(0) - 32] ?? OTHER)), 0);
	return (units / 100) * size;
}

/** SVG does not break lines by itself. What does not fit in `max` lines ends with an ellipsis. */
export function wrapText(text: string, size: number, width: number, max: number): string[] {
	const lines: string[] = [];
	let line = "";
	for (const part of text.trim().split(/\s+/).flatMap((word, i) => pieces(word, size, width, i > 0))) {
		if (line && textWidth(line + part, size) > width) {
			lines.push(line);
			line = part.trimStart();
			continue;
		}
		line += part;
	}
	lines.push(line);
	if (lines.length <= max) {
		return lines;
	}
	const last = [...(lines[max - 1] ?? "")];
	while (last.length > 0 && textWidth(`${last.join("")}…`, size) > width) {
		last.pop();
	}
	return [...lines.slice(0, max - 1), `${last.join("").trimEnd()}…`];
}

/** A word, or its parts when it may break or does not fit on a line. */
function pieces(word: string, size: number, width: number, spaced: boolean): string[] {
	const space = spaced ? " " : "";
	if (!IS_WIDE.test(word) && textWidth(word, size) <= width) {
		return [space + word];
	}
	return [...word].map((char, i) => (i === 0 ? space + char : char));
}
