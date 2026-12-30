export interface Chapter {
	time: number;
	title: string;
}

const CHAPTER = /^\s*((?:\d+:)?(?:\d+:)?\d+(?:\.\d+)?)\s+(\S.*?)\s*$/;
const YOUTUBE = /^(?:https?:)?\/\/(?:www\.|m\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/;
const VIMEO = /^(?:https?:)?\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+))?/;
const START = /[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?/;

export function embedOf(src: string): { site: string; player: string; preview?: string } | undefined {
	const youtube = YOUTUBE.exec(src)?.[1];
	if (youtube) {
		const [, hours = 0, minutes = 0, seconds = 0] = START.exec(src) ?? [];
		const start = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
		const player = `https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1&rel=0${start ? `&start=${start}` : ""}`;
		return { site: "YouTube", player, preview: `https://i.ytimg.com/vi/${youtube}/hqdefault.jpg` };
	}
	const vimeo = VIMEO.exec(src);
	if (vimeo) {
		return { site: "Vimeo", player: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1&dnt=1${vimeo[2] ? `&h=${vimeo[2]}` : ""}` };
	}
	return undefined;
}

/** Chapters as ["0:00 Start", "1:20 Setup"], or as one text with a comma or a new line between them. */
export function readChapters(value: unknown): { chapters: Chapter[]; wrong: string[] } {
	if (value === undefined) {
		return { chapters: [], wrong: [] };
	}
	const entries = Array.isArray(value) ? value.map(String) : String(value).split(/\n|,(?=\s*\d+:\d)/);
	const chapters: Chapter[] = [];
	const wrong: string[] = [];
	for (const entry of entries.filter((text) => text.trim())) {
		const match = CHAPTER.exec(entry);
		if (match?.[1] && match[2]) {
			chapters.push({ time: match[1].split(":").reduce((total, part) => total * 60 + Number(part), 0), title: match[2] });
		} else {
			wrong.push(entry.trim());
		}
	}
	return { chapters: chapters.sort((a, b) => a.time - b.time), wrong };
}

export function clock(seconds: number): string {
	const total = Number.isFinite(seconds) ? Math.floor(seconds) : 0;
	const two = (value: number) => String(value).padStart(2, "0");
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor(total / 60) % 60;
	return hours > 0 ? `${hours}:${two(minutes)}:${two(total % 60)}` : `${minutes}:${two(total % 60)}`;
}
