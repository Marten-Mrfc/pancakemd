---
title: Benchmarks
description: PancakeMD next to seven other documentation tools, from a fresh install to the page on a slow phone, with every run published.
seoTitle: "Docusaurus, VitePress, Starlight, Hugo: speed compared"
seoDescription: "How fast documentation tools build, install, update and load: PancakeMD, Docusaurus, VitePress, Starlight, Hugo, MkDocs and Zensical, with every run published."
keywords: [benchmark, speed, performance, comparison, docusaurus, vitepress, starlight, hugo, mkdocs, zensical, build time, install]
---

Every table on this page is made by a script from [the runs themselves](https://github.com/Marten-Mrfc/pancakemd/tree/main/bench/results), also where another tool wins. The figures are medians, and lower is better.

We make PancakeMD, so do not take our word for it: [repeat the runs](#repeat-it), and tell us when [a tool is set up wrong](https://github.com/Marten-Mrfc/pancakemd/issues/new?template=benchmark.yml).

PancakeMD is not the fastest at everything:

- Hugo, Zensical and MkDocs [install](#install) faster, and so does VitePress when a project has a lock file or uses pnpm, Yarn or Bun
- Zensical and MkDocs build [pages with pictures](#real-documentation-and-other-kinds-of-pages) faster, because they copy the pictures as they are
- Docusaurus opens the [next page](#read) faster

## Build a site

All tools build the same 1,000 Markdown pages, with nothing left from an earlier build. Processor time counts the work of all cores together.

{{first}}

The size depends mostly on the sidebar: a tool that writes the whole list of 1,000 pages into every page makes much larger files. "VitePress, no sidebar" shows what that list costs.

How far the runs lie apart:

{{first-spread}}

"Times PancakeMD" says how many times as long a tool takes. Between brackets is the range in which that number falls with 95% certainty. "PancakeMD, measured again" is the same version a second time in every round, so its distance from 1 is chance. A difference of that size between two tools says nothing.

### Other numbers of pages

{{sizes}}

10,000 pages ran once, so take those times as rough. A build that is not done after 10 minutes is stopped, and VitePress got 8 GB of memory instead of the 2 GB that Node gives, because it ran out of that. Hugo with Hextra is left out there, because it would write more than 100 GB of sidebars.

### Real documentation and other kinds of pages

The first column is the documentation of npm 12.2.3, 87 files that nobody wrote for a benchmark. The others are 200 pages each, with mostly long text, code blocks or pictures.

{{kinds}}

The tools do not do the same with a picture. This is what a reader gets of one PNG of 1200 by 800 and 52 kB:

| Tool | Pictures it makes |
| --- | --- |
| PancakeMD | WebP in four widths, 2.5 to 7.4 kB, and the PNG for old browsers. The browser takes the one that fits |
| Starlight | One WebP of about 7 kB |
| Zensical, Material for MkDocs, Docusaurus, VitePress | The same PNG |

"Pictures only copied" is PancakeMD with `images: false`, which does the same work as the last row. These pictures are drawn by a script and become much smaller than photos do. Hugo wants pictures in another arrangement of folders, so it is left out there.

### Fewer cores

A server that builds your site often has only one or two cores.

{{cores}}

## Build it again

The second build of the same 1,000 pages, with the cache that each tool keeps by itself.

{{again}}

These are other changes, for the tools that use something of the build before. "Site title" changes the configuration file.

{{changes}}

## Write

A text is changed in dev mode, on a site of 1,000 pages. "Save to screen" ends when the new text is visible in Chrome, and "Start to screen" runs from the command to the first page.

{{writing}}

{{writing-spread}}

## Install

A new project over a home connection of 200 Mbit/s with 50 ms delay. MkDocs and Zensical are installed with uv, and the others with npm.

{{install}}

- **Nothing here yet**: no lock file, and nothing downloaded before
- **And a built site**: the same, plus a first build of 10 pages
- **After a clone**: with a lock file of npm 10, as on a build server
- **Lock file repaired**: npm 10 does not write in a lock file for which C library a package is, so it downloads two versions of each program after a clone. `pancakemd dev` and `pancakemd doctor --fix` repair that. Other tools have the same problem, but no repair
- **Downloaded before**: the packages are still in the cache of the package manager

Hugo needs one package here. Its theme and the Go compiler, which fetches that theme, are not counted, so in practice Hextra takes longer to install than this table shows.

The first install with other package managers:

{{managers}}

## Memory

All processes of a tool together, on 1,000 pages. Dev mode is measured once at the start and once after a series of saves of at most 100, or as many as fit in 45 seconds.

{{memory}}

## Read

One of the 1,000 built pages in Chrome on a simulated slow phone: a processor that is 6 times slower, 1.6 Mbit/s and 150 ms delay. "Does not respond" is the time in which a tap has to wait.

{{reading}}

For the next table the window is as wide as that of a laptop, because on a phone every tool hides its links in another menu. The processor and the line are as slow as above. "Next page" runs from a click on a link, which the mouse reached 0.2 seconds earlier, until the text of that page is there. "First search result" runs from a click on the search button until the first result is there. A tool that has no such link or no search has a dash.

{{moving}}

Fonts from Google could not be loaded here. A site that asks for them is slower for your readers than in this table.

## What each tool makes

The tools do not make the same site, so a faster one can also be doing less.

{{makes}}

All of them have parts that PancakeMD lacks. Docusaurus and VitePress run React and Vue on your pages, for example, and most have many more plugins and users.

## How it is measured

- **The same pages.** A script writes them, and each tool gets the ones with the same words.
- **The normal way to set up.** Each tool starts from its own documentation or starter, with search and a sidebar where it has them. Docusaurus runs in its faster mode. The [settings](https://github.com/Marten-Mrfc/pancakemd/tree/main/bench/compare/tools) are in the repository.
- **In turns.** Every round runs all tools, and each round starts with another one, so a slow moment of the computer does not hit one tool only.
- **Checked.** After each build, the script looks in every page for its newest text. A build that misses one counts as failed.
- **Checked in another way.** We ran the first build of four tools by hand, without the script, and got the same order and about the same times. Installs from the real npm gave the same order, but other times: a first install of VitePress took 8 s there and 9 s here, and one with a lock file 3 s there and 2 s here. So compare installs with each other, and not with your own.
- **Every run is kept.** Four sessions had a fault in the test itself, and ran again as a whole for all tools. From the ones here, the only runs left out are those during which the cloud computer emptied its file cache. They are marked in the results, and count after all when fewer than three others remain.
- **As users get it.** All packages come from a registry on the same computer. The PancakeMD in it is packed from the source in the way of a release.

{{about}}

Each session ran at one version of PancakeMD. The slow tools take part in half of ten rounds.

{{measured}}

Failed runs:

{{failures}}

## What this does not tell you

- It is one computer in the cloud with Linux. macOS, Windows and computers with more cores can give another order.
- Most pages are made by a script, and your components, plugins and pictures can matter more than the tool.
- Not every tool takes part in every table, for the reasons given there.
- Not every table is of the same version. We made installs, pictures and reading faster on the day of the runs, and measured those again. The table above says which. The newest version built the 1,000 pages just as fast.
- A build of a few seconds is fast enough for many sites. Speed is one reason to choose a tool, not the only one.

## Repeat it

You need Linux, Node, Bun, uv, Rust and Chromium.

```sh
bun run build:native
bun bench/compare/pack.ts
bun bench/compare/run.ts
bun bench/compare/page.ts
```

All of it takes about 7 hours. Name a session or a few tools to run less:

```sh
bun bench/compare/run.ts everyday --tools pancakemd,vitepress --rounds 3
```

`--help` lists the sessions.
