---
title: Build a small site
description: From an empty folder to finished docs in about 15 minutes, one visible result at a time.
seoTitle: "Tutorial: build a documentation site in 15 minutes | PancakeMD"
seoDescription: "A tutorial that builds a complete documentation site in Markdown: a front page, a guide with tabs and steps, your own colour, a check for broken links and a build."
keywords: [tutorial, lesson, learn, beginner, walkthrough]
---

You are going to make the docs of Lantern, a made-up program that switches lamps. At the end you have a front page, a guide with a sidebar, a colour of your own, and a folder that is ready to go online.

![The finished site: a front page with a title, two buttons and three cards](../images/tutorial-home.png){frame dark=../images/tutorial-home-dark.png}

You need [Node](https://nodejs.org) and an editor. Copy each block into the file that is named above it. Every step ends with something you can see.

::::::steps

## Make the site

```npm
npx pancakemd new lantern-docs
cd lantern-docs
npm install
npm run dev
```

Does the first command offer to install and start the site? Press Enter, and leave out the other three.

Open [localhost:4321](http://localhost:4321) and leave the command running. You see one page, with the title "Lantern docs".

## Write a page

Make a folder `guide` inside `content`, with this file in it:

```md title="content/guide/01-install.md"
---
title: Install
description: Put Lantern on the computer that stays on.
---

Lantern needs 50 MB of disk space and nothing else.

## Check that it works

Run :cmd[lantern --version]. You see a number, such as `2.4.0`.
```

As soon as you save, the home page gets a **Next** button to your page. Click it. Your page is there, with a sidebar beside it.

Look at the address. It says `/guide/install/`, without the `01`. The number only sets the order.

## Add a second page

````md title="content/guide/02-first-lamp.md"
---
title: Your first lamp
description: Find a lamp, give it a name and switch it on.
---

Did you [install Lantern](./01-install.md)? Then plug in a lamp.

<Steps>

1. Look for lamps with :cmd[lantern scan].
2. Give the new one a name: :cmd[lantern name 1 porch].
3. Switch it on:

   ```sh
   lantern on porch
   ```

</Steps>

:::tip[It stays dark?]
Hold the button of the lamp for five seconds, and scan again.
:::
````

The sidebar now has two pages, and each one ends with a link to the other. You wrote none of that.

Click one of the commands in the page. It is on your clipboard.

## Show one of several ways

Lantern installs differently on each system. Tabs let readers see only theirs. Replace the first page with this:

````md title="content/guide/01-install.md"
---
title: Install
description: Put Lantern on the computer that stays on.
---

Lantern needs 50 MB of disk space and nothing else.

<Tabs syncKey="os">
<Tab label="macOS">

```sh
brew install lantern
```

</Tab>
<Tab label="Windows">

```sh
winget install lantern
```

</Tab>
<Tab label="Linux">

```sh
curl -fsSL https://lantern.example/install.sh | sh
```

</Tab>
</Tabs>

## Check that it works

Run :cmd[lantern --version]. You see a number, such as `2.4.0`.
````

The tab of your own system is open already. PancakeMD does that for tabs with the names of systems.

## Make a front page

The home page still has the text it came with. Replace it:

```md title="content/index.md"
---
title: Light that follows your day
description: Lantern switches your lamps on and off for you.
layout: home
---

[Install Lantern](./guide/01-install.md) [Your first lamp](./guide/02-first-lamp.md)

## What it does

:::cards
- :icon[sunset] **Follows the sun** — Lamps go on when it gets dark where you live.
- :icon[house] **Stays at home** — It works without an account and without internet.
- :icon[terminal] **Takes commands** — Everything you can click, you can also type.
:::
```

`layout: home` turns the title into a large one and the first links into buttons. The rest is still Markdown.

## Choose a colour

Make a folder `components` next to `content`, with one file:

```css title="components/brand.css"
:root {
	--pc-accent: #b4541a;
}
```

Links, buttons and the current page turn orange-brown. Press the button at the right of the header for the dark theme. The colour is lighter there, so that you can still read it.

## Let it find a mistake

Everyone breaks a link one day. Do it on purpose: change `./01-install.md` into `./01-instal.md` in `02-first-lamp.md`. Then open a second terminal in the same folder:

```sh
npx pancakemd check
```

It names the file and the line, and asks whether you meant `./01-install.md`. Let it repair the link:

```sh
npx pancakemd check --fix
```

Your file is correct again.

## Build it

```npm
npm run build
npm run preview
```

The folder `dist/` has the whole site now, with search, a dark theme and a Markdown copy of each page for AI assistants. `preview` shows it the way your readers will get it. Press :kbd[Mod+K] and type `lmap`, with the mistake. It finds your lamp.

::::::

## What you made

:::files
- lantern-docs/
  - components/
    - brand.css Your colour
  - content/
    - guide/
      - 01-install.md
      - 02-first-lamp.md
    - index.md The front page
  - package.json
:::

Three pages and one line of style. No settings, and no list of pages to keep up to date.

## Next

:::cards{cols=2}
- [Put it online](./publishing.md) — With GitHub Pages, Netlify, Vercel or Cloudflare
- [Pages and navigation](./navigation.md) — Order, groups and names in the sidebar
- [Components](../components/index.md) — The blocks you did not use yet
- [Write docs that people read](./good-docs.md) — What goes on a page, and in which order
:::
