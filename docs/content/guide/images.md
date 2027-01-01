---
title: Images and files
description: Add a picture with a caption, a size or a dark version, and link to files that readers can download.
seoTitle: "Images in Markdown: size, caption, dark mode | PancakeMD"
seoDescription: "Add pictures to a Markdown page with a caption, a width and a version for dark mode. The build makes smaller WebP copies by itself."
keywords: [pictures, width, size, download, webp, zoom, lightbox]
searches: [add image, dark image]
---

Put an image in `content/`, close to the page, and use its path:

```md
![The settings window](./settings.png)
```

Or [paste it in the page](./writing.md#change-a-text-in-the-browser) while `pancakemd dev` runs, and both are done for you.

The text between the brackets describes the image for people who cannot see it. [What makes a good description](./accessibility.md#what-you-have-to-do) is in the guide on accessibility.

## Caption, size and dark theme

A text in quotes becomes the caption. Options go in braces, right after the image.

:::demo
![The panel with four lamps](../images/panel.png "All lamps on one screen"){width=420 frame dark=../images/panel-dark.png}
:::

Switch this site to the dark theme: the picture changes too.

| Option | What it does |
|---|---|
| `width=420` | Width in pixels, or part of the column with `width=50%` |
| `frame` | A thin line around the image, for a screenshot with a white background |
| `dark=./file.png` | Another image in the dark theme |
| `caption="text"` | The same as the text in quotes |

## Large images

An image that is larger than its column opens on a click or with :kbd[Enter]. Readers zoom with the wheel, two fingers, :kbd[+] and :kbd[-] or the buttons, and close it with :kbd[Escape]. An image in a link keeps its link.

Put `data-zoom="false"` around an image that should stay as it is:

```md
<div data-zoom="false">

![The settings window](./settings.png)

</div>
```

## What the build does for you

- **No jumping text.** The width and height are in the page before the image arrives.
- **Smaller files.** PNG, JPEG and WebP files get WebP versions in several sizes, and the browser takes the one that fits.
- **Loading when needed.** Images further down wait until the reader gets near them.
- **Upright photos**, also when the camera only wrote down how it was held.
- **Long caching.** The name of a converted image changes with its content, so browsers never ask for it twice. Netlify, Vercel and Cloudflare are told so.

The dev server skips all this and shows the original.

:::details[Keep converted images between builds]
They are in `node_modules/.cache/pancakemd`, so the next build only converts what is new. A build server starts without that folder, unless you [let it keep it](./publishing.md#github-pages).
:::

:::details[Photos in the colours of print]
A JPEG in CMYK stays as it is, unless you add the package `sharp` to your site with `npm install sharp`.
:::

To turn conversion off, set `images: false` in the [config](../reference/01-config.md#features).

## Other files

Link to a download with its path:

```md
[Example config](./lantern.toml)
```

The build copies each file that a page, a component or the config uses, and lists the ones it left out. Put a file in `content/public/` to publish it anyway, at the root of the site: `content/public/CNAME` becomes `/CNAME`.

## More than a picture

:::cards{cols=2}
- [Hotspots](../components/hotspots.md) — Numbered pins on a screenshot
- [Compare](../components/compare.md) — A slider between two versions
- [Video](../components/video.md) — Files of your own, YouTube and Vimeo
- [Diagrams](../components/diagrams.md) — Drawn from text, so you can change them
:::
