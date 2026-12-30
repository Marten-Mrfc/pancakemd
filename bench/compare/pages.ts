import { type Color, hsl, png } from "./picture";

/** What the pages are made of. Each of them is written so that every tool supports it in the same way. */
export type Kind = "plain" | "text" | "code" | "pictures";

export interface Made {
	path: string;
	content: string | Uint8Array;
}

const PER_FOLDER = 20;

export const folderOf = (i: number) => `part-${String(Math.floor(i / PER_FOLDER)).padStart(3, "0")}`;
export const routeOf = (i: number) => `docs/${folderOf(i)}/page-${String(i).padStart(4, "0")}`;

/** Every page has one, so that a check can tell whether the newest text is there. */
export const markOf = (i: number, value = "first") => `Mark ${i} ${value} end.`;

const WORDS =
	"lamp schedule level porch hall signal server answer second state part system time light evening morning switch room sensor value change list user door window colour group report minute network address limit garden kitchen".split(" ");
const JOINS = "sends keeps finds shows waits reads needs moves starts stops follows changes".split(" ");

/** The same numbers in every run, and other ones for every page. */
function dice(seed: number): (sides: number) => number {
	let state = (seed + 1) * 2_654_435_761;
	return (sides) => {
		state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 1_013_904_223) >>> 0;
		return state % sides;
	};
}

function sentence(roll: (sides: number) => number): string {
	const word = () => WORDS[roll(WORDS.length)];
	const join = () => JOINS[roll(JOINS.length)];
	const extra = roll(3) === 0 ? `, and a \`${word()}-${roll(90)}\` ${join()} **every ${word()}** of it` : "";
	return `The ${word()} of a ${word()} ${join()} the ${word()} when a ${word()} ${join()} another ${word()}${extra}.`;
}

const paragraph = (roll: (sides: number) => number) => Array.from({ length: 5 }, () => sentence(roll)).join(" ");

function head(i: number, title: string, mark: string): string {
	return `---\ntitle: ${title}\ndescription: Settings of part ${i} of the system.\n---\n\nPart ${i} keeps a list of lamps and a list of schedules. When the time of a schedule arrives, it looks up the lamps and sends each of them the new **level**. A lamp that does not answer is tried again after a second, see [the documentation](https://example.com/${i}).\n\n${markOf(i, mark)}\n`;
}

const fence = (language: string, code: string) => `\`\`\`${language}\n${code.trim()}\n\`\`\``;

const PLAIN = (i: number) => `
## Install part ${i}

${fence("sh", `lantern install part-${i} --channel stable`)}

- Runs on Linux, macOS and Windows
- Needs \`lantern\` 2.4 or newer
- Stores its state in \`/var/lib/lantern/${i}\`

## Configure

| Option | Type | Default |
|---|---|---|
| \`port\` | number | ${8000 + i} |
| \`host\` | string | localhost |
| \`retries\` | number | 3 |

${fence("json", `{\n  "port": ${8000 + i},\n  "host": "localhost",\n  "lamps": ["porch", "hall"]\n}`)}

## Use it from code

${fence("ts", `import { connect } from "lantern";\n\nconst lantern = await connect({ port: ${8000 + i} });\nfor (const lamp of lantern.lamps) {\n\tawait lamp.dim(${i % 100});\n}`)}

### When it fails

The call throws when the server does not answer within five seconds. Catch the error, wait, and try again. Doing this more than three times in a row is rarely useful, because the server reports its own problems in the log.
`;

const TEXT = (i: number) => {
	const roll = dice(i);
	return Array.from({ length: 8 }, (_, part) => `\n## Part ${part + 1} of ${i}\n\n${paragraph(roll)}\n\n${paragraph(roll)}\n`).join("");
};

const CODE = (i: number) => {
	const roll = dice(i);
	const name = () => `${WORDS[roll(WORDS.length)]}${roll(1000)}`;
	const blocks: [string, () => string][] = [
		["ts", () => `export interface ${name()} {\n\treadonly id: string;\n\tlevel?: number;\n}\n\nexport async function ${name()}(url: URL, tries = ${roll(9)}): Promise<number[]> {\n\tconst response = await fetch(url);\n\tif (!response.ok) {\n\t\tthrow new Error(\`status \${response.status}\`); // try again\n\t}\n\treturn (await response.json()).map((lamp: { level: number }) => lamp.level * ${roll(50)});\n}`],
		["python", () => `from dataclasses import dataclass\n\n@dataclass\nclass ${name()}:\n    """A lamp in a room."""\n    level: int = ${roll(100)}\n\n    def dim(self, step: float = 0.5) -> None:\n        for part in range(${roll(20)}):\n            self.level -= int(step * part)\n        print(f"level is {self.level}")`],
		["rust", () => `#[derive(Debug, Clone)]\npub struct ${name()}<'a> {\n    name: &'a str,\n    level: Option<u8>,\n}\n\nimpl ${name()}<'_> {\n    pub fn dim(&mut self, by: u8) -> Result<u8, String> {\n        let level = self.level.ok_or_else(|| format!("{} is off", self.name))?;\n        Ok(level.saturating_sub(by * ${roll(9)}))\n    }\n}`],
		["css", () => `.${name()} > li:not(:last-child)::after {\n\tcolor: rgb(${roll(255)} 40 90 / 50%);\n\tmargin: calc(1rem + ${roll(9)}px) auto;\n}\n@media (min-width: 40rem) {\n\t.${name()} { display: grid; }\n}`],
		["yaml", () => `lamps:\n  - name: ${name()}\n    level: ${roll(100)} # percent\n    rooms: [hall, porch]\nretry: { times: ${roll(9)}, wait: 5s }`],
		["sh", () => `for lamp in $(lantern list --room ${name()}); do\n  lantern dim "$lamp" --level ${roll(100)} || echo "no answer from $lamp" >&2\ndone`],
	];
	return blocks.map(([language, make], part) => `\n## Example ${part + 1} of ${i}\n\n${sentence(roll)}\n\n${fence(language, make())}\n`).join("");
};

const PICTURES = (i: number) => `${PLAIN(i)}\n## What it looks like\n\n![The lamps of part ${i}](./picture-${i}.png)\n`;
const BODIES: Record<Kind, (i: number) => string> = { plain: PLAIN, text: TEXT, code: CODE, pictures: PICTURES };

export function page(kind: Kind, i: number, title = `Page ${i}`, mark = "first"): string {
	return head(i, title, mark) + BODIES[kind](i);
}

function picture(i: number): Uint8Array {
	const [from, to]: Color[] = [hsl((i * 47) % 360, 0.5, 0.35), hsl((i * 47 + 90) % 360, 0.6, 0.7)] as [Color, Color];
	return png(1200, 800, from, to, i);
}

/** The files of page i, below the folder for pages. */
export function files(kind: Kind, i: number): Made[] {
	const made: Made[] = [{ path: `${routeOf(i)}.md`, content: page(kind, i) }];
	return kind === "pictures" ? [...made, { path: `docs/${folderOf(i)}/picture-${i}.png`, content: picture(i) }] : made;
}
