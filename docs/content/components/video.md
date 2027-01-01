---
title: Video
description: Short clips and films from your project, and videos on YouTube or Vimeo.
seoTitle: "Videos in Markdown | PancakeMD"
seoDescription: "Play a video file, YouTube or Vimeo in a Markdown page, with captions and chapters. YouTube and Vimeo load only after a click."
keywords: [video, clip, gif, screencast, youtube, vimeo, captions, subtitles, embed]
---

:::demo
<VideoPlayer src="../images/dimmer.webm" alt="A lamp getting brighter and darker again" />
:::

A clip has no sound, plays while it is in view and starts again at the end. It waits for a click when the reader's device asks for less motion.

## When to use it

Use a clip of a few seconds for something that moves, such as dragging or an animation. It is smaller and sharper than a GIF. Write the steps in the text too: nobody can search in a video, copy from it or read it at their own speed.

For something that stands still, take a [screenshot](../guide/images.md). For a terminal, use a [replay](./replay.md).

## With sound

:::demo
<VideoPlayer
	src="../images/dimmer-sound.webm"
	alt="A lamp getting brighter and darker, with a soft tone"
	captions="../images/dimmer-sound.vtt"
	chapters={["0:00 First round", "0:03 Second round"]}
	audio
/>
:::

## From another site

An address on YouTube or Vimeo works as `src`. Nothing is loaded from there until the reader clicks. Until then the card shows the title, or the picture you give with `poster`. With `preview` a YouTube video shows its own picture, which each reader's browser loads from YouTube when the video comes near the screen.

:::demo
<VideoPlayer src="https://www.youtube.com/watch?v=aqz-KE-bpKQ" alt="Big Buck Bunny" />
:::

## Options

| Option | What it does |
|---|---|
| `src` | A file next to the page, or an address |
| `alt` | What the video shows, for readers who cannot see it |
| `audio` | The video has sound: it waits for the reader and shows a volume control |
| `poster` | An image to show before the video starts |
| `preview` | Shows the picture of a YouTube video, which the reader's browser loads from YouTube |
| `captions` | A `.vtt` file with what is said and heard. The build warns when a video with sound has none |
| `chapters` | A time and a name for each chapter |
| `width`, `height` | The size in pixels, so that text does not jump when the video arrives |
| `loop` | On for clips, off with `audio`. Turn it off with `loop={false}` |

## For every reader

- The player works with the keyboard, and captions can be turned on and off.
- A film with sound needs `captions`. Say in the text what a silent clip shows.
- Nothing from YouTube or Vimeo is loaded before a click, so those sites do not see your readers until then. `preview` is the exception.

## Change its looks

The looks are in `VideoPlayer.css`. `npx pancakemd eject VideoPlayer` starts a stylesheet of your own.
