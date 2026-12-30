import { behavior, t } from "pancakemd/client";
import { clock } from "./video-source";

const SEEK_SECONDS = 5;
const IN_VIEW = 0.5;

/** Uses .pc-video with a video and the .pc-video-* controls, or with a.pc-video-open[data-player] for a video on another site. */
export default behavior(".pc-video", (root, { signal, reducedMotion }) => {
	const link = root.querySelector<HTMLAnchorElement>(".pc-video-open");
	if (link) {
		link.addEventListener("click", (event) => openEmbed(link, event), { signal });
		return;
	}
	const video = root.querySelector("video");
	const frame = root.querySelector<HTMLElement>(".pc-video-frame");
	const seek = root.querySelector<HTMLInputElement>(".pc-video-seek");
	if (!video || !frame || !seek) {
		return;
	}
	const find = <E extends HTMLElement>(name: string) => root.querySelector<E>(`.pc-video-${name}`);
	const play = find("play");
	const time = find("time");
	const mute = find("mute");
	const volume = find<HTMLInputElement>("volume");
	const captions = find("captions");
	const full = find("full");
	const chapter = find("chapter");
	const marks = [...root.querySelectorAll<HTMLElement>(".pc-video-mark")];
	const hasSound = root.dataset.sound !== undefined;
	const on = <T extends EventTarget>(target: T | null | undefined, types: string, run: (event: Event) => void) => {
		for (const type of types.split(" ")) {
			target?.addEventListener(type, run, { signal });
		}
	};
	let isStoppedByReader = false;
	let ticking = 0;

	const drawTime = () => {
		const { currentTime, duration } = video;
		const length = duration || 0;
		const current = marks.findLast((mark) => Number(mark.dataset.time) <= currentTime + 0.05)?.dataset.title;
		seek.max = String(length || 1);
		seek.value = String(currentTime);
		seek.style.setProperty("--pc-video-done", `${length ? (100 * currentTime) / length : 0}%`);
		seek.setAttribute("aria-valuetext", `${t("video.time", { time: clock(currentTime), length: clock(length) })}${current ? `, ${current}` : ""}`);
		if (time) {
			time.textContent = `${clock(currentTime)} / ${clock(length)}`;
		}
		if (chapter) {
			chapter.textContent = current ?? "";
		}
	};
	const tick = () => {
		drawTime();
		ticking = requestAnimationFrame(tick);
	};
	const drawState = () => {
		const isPlaying = !video.paused;
		cancelAnimationFrame(ticking);
		root.toggleAttribute("data-playing", isPlaying);
		play?.setAttribute("aria-label", t(isPlaying ? "video.pause" : "video.play"));
		if (isPlaying) {
			root.setAttribute("data-started", "");
			tick();
		}
	};
	const drawLength = () => {
		for (const mark of marks) {
			const at = Number(mark.dataset.time) / video.duration;
			mark.hidden = !(at >= 0 && at < 1);
			mark.style.setProperty("--at", `${at * 100}%`);
		}
		drawTime();
	};
	const drawVolume = () => {
		const isSilent = video.muted || video.volume === 0;
		mute?.setAttribute("aria-pressed", String(isSilent));
		if (volume) {
			volume.value = String(isSilent ? 0 : video.volume);
			volume.style.setProperty("--pc-video-done", `${Number(volume.value) * 100}%`);
		}
	};
	const toggle = () => {
		isStoppedByReader = !video.paused;
		if (video.paused) {
			video.play().catch(() => {});
		} else {
			video.pause();
		}
	};
	const jump = (to: number) => {
		video.currentTime = Math.min(video.duration || 0, Math.max(0, to));
		drawTime();
	};
	const toggleMute = () => {
		video.muted = !video.muted;
		if (!video.muted && video.volume === 0) {
			video.volume = 1;
		}
	};
	const [track] = video.textTracks;
	/** WebKit does not switch on the track that is marked as default. */
	if (track && captions) {
		track.mode = "showing";
	}
	const toggleCaptions = () => {
		if (track && captions) {
			track.mode = track.mode === "showing" ? "hidden" : "showing";
			captions.setAttribute("aria-pressed", String(track.mode === "showing"));
		}
	};
	const toggleFull = () => {
		if (document.fullscreenElement) {
			void document.exitFullscreen();
			return;
		}
		if (frame.requestFullscreen) {
			frame.requestFullscreen().catch(() => {});
			return;
		}
		(video as HTMLVideoElement & { webkitEnterFullscreen?: () => void }).webkitEnterFullscreen?.();
	};
	const keys: Record<string, () => void> = {
		" ": toggle,
		k: toggle,
		f: toggleFull,
		m: () => hasSound && toggleMute(),
		c: toggleCaptions,
		ArrowRight: () => jump(video.currentTime + Math.min(SEEK_SECONDS, video.duration / 10)),
		ArrowLeft: () => jump(video.currentTime - Math.min(SEEK_SECONDS, video.duration / 10)),
		PageUp: () => jump(video.currentTime + video.duration / 10),
		PageDown: () => jump(video.currentTime - video.duration / 10),
		Home: () => jump(0),
		End: () => jump(video.duration),
	};

	video.controls = false;
	root.setAttribute("data-ready", "");
	on(video, "play pause ended", drawState);
	on(video, "timeupdate seeked", () => video.paused && drawTime());
	on(video, "loadedmetadata durationchange", drawLength);
	on(video, "volumechange", drawVolume);
	on(video, "error", () => {
		video.controls = true;
		root.removeAttribute("data-ready");
	});
	on(video, "click", toggle);
	on(play, "click", toggle);
	on(find("start"), "click", toggle);
	on(mute, "click", toggleMute);
	on(captions, "click", toggleCaptions);
	on(full, "click", toggleFull);
	on(document, "fullscreenchange", () => full?.setAttribute("aria-pressed", String(document.fullscreenElement === frame)));
	on(seek, "input", () => jump(seek.valueAsNumber));
	on(volume, "input", () => {
		video.volume = volume?.valueAsNumber ?? 1;
		video.muted = false;
	});
	for (const mark of marks) {
		on(mark, "click", () => jump(Number(mark.dataset.time)));
	}
	root.addEventListener("keydown", (event) => {
		const isButton = event.target instanceof HTMLButtonElement;
		const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
		const run = keys[key];
		if (!run || event.ctrlKey || event.metaKey || event.altKey || event.target === volume || (isButton && key === " ")) {
			return;
		}
		event.preventDefault();
		run();
	}, { signal });

	drawState();
	drawVolume();
	drawLength();

	const wait = () => root.setAttribute("data-waiting", "");
	const observer = new IntersectionObserver(
		(entries) => {
			const isInView = entries.some((entry) => entry.intersectionRatio >= IN_VIEW);
			if (!isInView) {
				document.fullscreenElement === frame || video.pause();
			} else if (!hasSound && !isStoppedByReader) {
				reducedMotion() ? wait() : video.play().catch(wait);
			}
		},
		{ threshold: [0, IN_VIEW] },
	);
	observer.observe(video);
	return () => {
		observer.disconnect();
		cancelAnimationFrame(ticking);
	};
});

function openEmbed(link: HTMLAnchorElement, event: MouseEvent): void {
	if (event.ctrlKey || event.metaKey || event.shiftKey) {
		return;
	}
	event.preventDefault();
	const player = document.createElement("iframe");
	player.src = link.dataset.player ?? link.href;
	player.title = link.dataset.title ?? "Video";
	player.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media";
	player.allowFullscreen = true;
	player.referrerPolicy = "strict-origin-when-cross-origin";
	link.replaceWith(player);
	player.focus();
}
