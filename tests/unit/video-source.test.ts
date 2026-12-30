import { expect, test } from "bun:test";
import { clock, embedOf, readChapters } from "../../packages/pancakemd/theme/video-source";

test("recognises YouTube and Vimeo addresses", () => {
	const player = (src: string) => embedOf(src)?.player;
	const base = "https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?autoplay=1&rel=0";
	expect(player("https://www.youtube.com/watch?v=aqz-KE-bpKQ")).toBe(base);
	expect(player("https://www.youtube.com/watch?list=x&v=aqz-KE-bpKQ&t=1m30s")).toBe(`${base}&start=90`);
	expect(player("https://youtu.be/aqz-KE-bpKQ?t=42")).toBe(`${base}&start=42`);
	expect(player("https://www.youtube.com/shorts/aqz-KE-bpKQ")).toBe(base);
	expect(player("https://vimeo.com/1084537/abc")).toBe("https://player.vimeo.com/video/1084537?autoplay=1&dnt=1&h=abc");
	expect(embedOf("https://youtu.be/aqz-KE-bpKQ")?.preview).toBe("https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg");
	expect(embedOf("https://vimeo.com/1084537")?.preview).toBeUndefined();
	expect(player("/images/youtube.com.webm")).toBeUndefined();
	expect(player("https://example.com/clip.mp4")).toBeUndefined();
});

test("reads chapters from a list or one text", () => {
	const expected = [{ time: 0, title: "Start" }, { time: 80, title: "Setup, part 2" }, { time: 3661, title: "End" }];
	expect(readChapters(["1:20 Setup, part 2", "0:00 Start", "1:01:01 End"]).chapters).toEqual(expected);
	expect(readChapters("0:00 Start, 1:20 Setup, part 2, 1:01:01 End").chapters).toEqual(expected);
	expect(readChapters(["Start"])).toEqual({ chapters: [], wrong: ["Start"] });
	expect(readChapters(undefined).chapters).toEqual([]);
});

test("formats time", () => {
	expect([0, 9.9, 75, 3600, Number.NaN].map(clock)).toEqual(["0:00", "0:09", "1:15", "1:00:00", "0:00"]);
});
