import type { ComponentProps, RenderContext } from "pancakemd";
import { component } from "pancakemd/components";
import { type Chapter, clock, embedOf, readChapters } from "./video-source";

const Icon = component("Icon");
const EMBED = { width: 16, height: 9 };

/** A silent clip plays by itself while it is in view. With `audio` it waits for the reader. YouTube and Vimeo load after a click. */
export default function VideoPlayer(props: ComponentProps, context: RenderContext) {
	const src = typeof props.src === "string" ? props.src : "";
	if (!src) {
		context.warn("<VideoPlayer> has no src", 'Write <VideoPlayer src="./clip.webm" alt="What the clip shows" />');
		return null;
	}
	const alt = String(props.alt ?? props.title ?? props.label ?? "");
	if (!alt) {
		context.warn(`the video ${src} has no alt text`, 'Add alt="What the video shows" for readers who cannot see it');
	}
	const embed = embedOf(src);
	if (!embed) {
		return <Player {...props} src={src} alt={alt} />;
	}
	const wantsPreview = props.preview !== undefined && String(props.preview) !== "false" && !props.poster;
	if (wantsPreview && !embed.preview) {
		context.warn(`${embed.site} has no fixed address for the preview of ${src}`, 'Save the picture next to the page and write poster="./preview.jpg"');
	}
	return <Embed {...embed} href={src} alt={alt} poster={wantsPreview ? embed.preview : props.poster} />;
}

interface EmbedProps {
	site: string;
	player: string;
	href: string;
	alt: string;
	poster: unknown;
}

function Embed({ site, player, href, alt, poster }: EmbedProps, { t }: RenderContext) {
	return (
		<figure class="pc-video pc-video-embed">
			<div class="pc-video-frame">
				<a class="pc-video-open" href={href} data-player={player} data-title={alt || t("video.on", { site })}>
					{poster && <img src={String(poster)} alt="" {...EMBED} loading="lazy" decoding="async" referrerpolicy="no-referrer" />}
					<span class="pc-video-big">
						<Icon name="play" />
					</span>
					<span class="pc-video-about">
						<span class="pc-video-name">{alt || t("video.on", { site })}</span>
						<span class="pc-video-site">{t("video.from", { site })}</span>
					</span>
				</a>
			</div>
		</figure>
	);
}

function Player(props: Record<string, unknown> & { src: string; alt: string }, context: RenderContext) {
	const { t } = context;
	const hasSound = props.audio === true;
	const { chapters, wrong } = readChapters(props.chapters);
	if (wrong.length > 0) {
		context.warn(`cannot read the chapter "${wrong[0]}" of ${props.src}`, 'Write chapters={["0:00 Start", "1:20 Setup"]}');
	}
	if (hasSound && !props.captions) {
		context.warn(`the video ${props.src} has sound and no captions`, 'Add captions="./video.vtt", for readers who cannot hear it');
	}
	const width = Number(props.width) || undefined;
	const height = Number(props.height) || undefined;
	return (
		<figure class="pc-video" data-sound={hasSound} style={width ? `--pc-video-width:${width}` : undefined}>
			<div class="pc-video-frame">
				<video
					src={props.src}
					poster={props.poster as string | undefined}
					width={width}
					height={height}
					aria-label={props.alt || undefined}
					controls
					playsinline
					muted={!hasSound}
					loop={props.loop === undefined ? !hasSound : String(props.loop) !== "false"}
					preload={String(props.preload ?? "metadata")}
				>
					{props.captions && <track kind="captions" src={String(props.captions)} label={t("video.captions")} default />}
					<a href={props.src}>{props.alt || t("video.open")}</a>
				</video>
				<button type="button" class="pc-video-big pc-video-start" tabindex="-1" aria-hidden="true">
					<Icon name="play" />
				</button>
				<div class="pc-video-bar" role="group" aria-label={t("video.controls")}>
					<button type="button" class="pc-video-play" aria-label={t("video.play")}>
						<Icon name="play" class="pc-video-off" />
						<Icon name="pause" class="pc-video-on" />
					</button>
					<span class="pc-video-track">
						<input class="pc-video-seek" type="range" min="0" max="1" step="any" value="0" aria-label={t("video.position")} />
						{chapters.map((chapter) => (
							<Mark {...chapter} />
						))}
					</span>
					{chapters.length > 0 && <span class="pc-video-chapter" />}
					<span class="pc-video-time" aria-hidden="true" />
					{hasSound && (
						<>
							<button type="button" class="pc-video-mute" aria-label={t("video.mute")} aria-pressed="false">
								<Icon name="volume-2" class="pc-video-off" />
								<Icon name="volume-x" class="pc-video-on" />
							</button>
							<input class="pc-video-volume" type="range" min="0" max="1" step="0.05" value="1" aria-label={t("video.volume")} />
						</>
					)}
					{props.captions && (
						<button type="button" class="pc-video-captions" aria-label={t("video.captions")} aria-pressed="true">
							<Icon name="captions" />
						</button>
					)}
					<button type="button" class="pc-video-full" aria-label={t("video.full")} aria-pressed="false">
						<Icon name="maximize" class="pc-video-off" />
						<Icon name="minimize" class="pc-video-on" />
					</button>
				</div>
			</div>
		</figure>
	);
}

function Mark({ time, title }: Chapter) {
	return (
		<button type="button" class="pc-video-mark" tabindex="-1" data-time={time} data-title={title} hidden>
			<span>
				{clock(time)} {title}
			</span>
		</button>
	);
}
