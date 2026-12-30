---
title: Images and files
description: Adding images with a caption, a size or a dark version, and linking to files that readers can download.
keywords: [pictures, width, size, download]
---

Store an image in `content`, close to the page, and use its path:

```md
![The settings window](./settings.png)
```

The text between the brackets describes the image for people who cannot see it.

## Caption, size and dark theme

A text in quotes becomes the caption. Options go in braces, right after the image.

:::demo
![The panel with four lamps](../images/panel.png "All lamps on one screen"){width=420 frame dark=../images/panel-dark.png}
:::

| Option | What it does |
|---|---|
| `width=420` | Width in pixels, or part of the column with `width=50%` |
| `frame` | A thin line around the image, for a screenshot with a white background |
| `dark=./file.png` | Another image in the dark theme |
| `caption="text"` | The same as the text in quotes |

## Large images

An image that is larger than its column opens when the reader clicks it or presses Enter on it. The wheel, two fingers, or `+` and `-` zoom in, a drag moves around, and Escape closes it. Buttons do the same for readers who cannot drag or turn a wheel. A caption stays below the image until the reader zooms in. Images in a link keep their link.

Put `data-zoom="false"` around an image that should stay as it is:

```md
<div data-zoom="false">

![The settings window](./settings.png)

</div>
```

## What happens during a build

- The width and height are added to the page, so text does not jump when the image arrives.
- PNG, JPEG and WebP files get smaller WebP versions. The browser picks the size that fits. A photo in the colours of print (CMYK) stays as it is, unless you add the package `sharp` to your site with `npm install sharp`.
- A photo stands upright, also when the camera only wrote down how it was held.
- Images further down the page load when the reader gets near them.
- The name of a converted image changes with its content, so browsers keep it without asking again. The build tells Netlify, Vercel and Cloudflare to allow that.

Converted images are kept in `node_modules/.cache/pancakemd`, so the next build only converts new and changed ones. A build server starts without that folder, unless you [let it keep it](./08-publishing.md#put-it-online). The dev server skips this step and shows the original file.

To turn conversion off, set `images: false` in the [config](../reference/01-config.md).

## Other files

Link to a download with its path:

```md
[Example config](./lantern.toml)
```

The build copies files that a page, a component or the config uses, and lists the ones it left out. Put a file in `content/public/` to publish it anyway.
