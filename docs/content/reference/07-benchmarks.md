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

| Tool | First build | Processor time | Files | Size |
| --- | --- | --- | --- | --- |
| **PancakeMD** | 0.19 s | 0.48 s | 3,183 | 94.5 MB |
| Hugo 0.172, bare pages | 0.66 s | 2.05 s | 1,009 | 16.7 MB |
| Zensical 0.1.8 | 9.85 s | 17.1 s | 1,014 | 355 MB |
| Docusaurus 3.10 | 13.1 s | 33.8 s | 2,015 | 46.3 MB |
| Starlight 0.43 | 15.3 s | 17.3 s | 2,046 | 209 MB |
| VitePress 1.6, no sidebar | 20.8 s | 27.4 s | 3,026 | 66.4 MB |
| Material for MkDocs 9.8 | 25.9 s | 25.7 s | 1,048 | 350 MB |
| Hugo 0.172 with Hextra | 33.7 s | 129.7 s | 1,027 | 1.8 GB |
| VitePress 1.6 | 56.1 s | 78.1 s | 3,026 | 454 MB |

The size depends mostly on the sidebar: a tool that writes the whole list of 1,000 pages into every page makes much larger files. "VitePress, no sidebar" shows what that list costs.

How far the runs lie apart:

| Tool | Median | Lowest to highest | Runs | Times PancakeMD |
| --- | --- | --- | --- | --- |
| **PancakeMD** | 0.19 s | 0.17 s to 0.23 s | 9 | 1 |
| PancakeMD, measured again | 0.22 s | 0.16 s to 0.27 s | 10 | 1.17 (0.94 to 1.35) |
| Hugo 0.172, bare pages | 0.66 s | 0.53 s to 0.81 s | 10 | 3.50 (2.98 to 4.15) |
| Zensical 0.1.8 | 9.85 s | 7.97 s to 11.7 s | 10 | 52 (45 to 57) |
| Docusaurus 3.10 | 13.1 s | 12.3 s to 16.4 s | 5 | 69 (63 to 87) |
| Starlight 0.43 | 15.3 s | 14.3 s to 15.8 s | 3 | 81 (72 to 88) |
| VitePress 1.6, no sidebar | 20.8 s | 19.4 s to 24.7 s | 5 | 110 (101 to 131) |
| Material for MkDocs 9.8 | 25.9 s | 23.8 s to 31.3 s | 5 | 137 (123 to 167) |
| Hugo 0.172 with Hextra | 33.7 s | 25.7 s to 41.0 s | 5 | 179 (136 to 217) |
| VitePress 1.6 | 56.1 s | 50.1 s to 65.6 s | 5 | 297 (260 to 347) |

"Times PancakeMD" says how many times as long a tool takes. Between brackets is the range in which that number falls with 95% certainty. "PancakeMD, measured again" is the same version a second time in every round, so its distance from 1 is chance. A difference of that size between two tools says nothing.

### Other numbers of pages

| Tool | 1 page | 10 | 100 | 1,000 | 10,000 |
| --- | --- | --- | --- | --- | --- |
| **PancakeMD** | 57 ms | 61 ms | 73 ms | 0.19 s | 1.44 s |
| Hugo 0.172, bare pages | 99 ms | 99 ms | 0.15 s | 0.66 s | 7.68 s |
| Hugo 0.172 with Hextra | 0.18 s | 0.19 s | 0.69 s | 33.7 s | – |
| Zensical 0.1.8 | 0.29 s | 0.33 s | 0.85 s | 9.85 s | out of memory |
| Material for MkDocs 9.8 | 0.36 s | 0.44 s | 0.96 s | 25.9 s | over 10 min |
| Starlight 0.43 | 1.99 s | 2.02 s | 2.78 s | 15.3 s | over 10 min |
| VitePress 1.6 | 2.58 s | 3.01 s | 4.73 s | 56.1 s | over 10 min |
| VitePress 1.6, no sidebar | 2.86 s | 2.82 s | 4.62 s | 20.8 s | 391.0 s |
| Docusaurus 3.10 | 3.17 s | 2.91 s | 4.30 s | 13.1 s | 401.2 s |

10,000 pages ran once, so take those times as rough. A build that is not done after 10 minutes is stopped, and VitePress got 8 GB of memory instead of the 2 GB that Node gives, because it ran out of that. Hugo with Hextra is left out there, because it would write more than 100 GB of sidebars.

### Real documentation and other kinds of pages

The first column is the documentation of npm 12.2.3, 87 files that nobody wrote for a benchmark. The others are 200 pages each, with mostly long text, code blocks or pictures.

| Tool | npm's docs | Text | Code | Pictures |
| --- | --- | --- | --- | --- |
| **PancakeMD** | 0.12 s | 0.10 s | 96 ms | 2.95 s |
| Hugo 0.172, bare pages | 0.24 s | 0.15 s | 0.39 s | – |
| Hugo 0.172 with Hextra | 1.02 s | 1.77 s | 2.37 s | – |
| Material for MkDocs 9.8 | 1.63 s | 2.00 s | 3.19 s | 2.13 s |
| Zensical 0.1.8 | 2.05 s | 2.78 s | 2.13 s | 1.50 s |
| Starlight 0.43 | 4.06 s | 3.31 s | 6.69 s | 7.73 s |
| Docusaurus 3.10 | 7.10 s | 6.41 s | 6.34 s | 6.12 s |
| VitePress 1.6 | 7.14 s | 6.24 s | 18.0 s | 8.21 s |
| VitePress 1.6, no sidebar | 7.29 s | 5.26 s | 16.0 s | 7.00 s |
| PancakeMD, pictures only copied | – | – | – | 93 ms |

The tools do not do the same with a picture. This is what a reader gets of one PNG of 1200 by 800 and 52 kB:

| Tool | Pictures it makes |
| --- | --- |
| PancakeMD | WebP in four widths, 2.5 to 7.4 kB, and the PNG for old browsers. The browser takes the one that fits |
| Starlight | One WebP of about 7 kB |
| Zensical, Material for MkDocs, Docusaurus, VitePress | The same PNG |

"Pictures only copied" is PancakeMD with `images: false`, which does the same work as the last row. These pictures are drawn by a script and become much smaller than photos do. Hugo wants pictures in another arrangement of folders, so it is left out there.

### Fewer cores

A server that builds your site often has only one or two cores.

| Tool | 1 core | 2 cores | 4 cores |
| --- | --- | --- | --- |
| **PancakeMD** | 0.32 s | 0.24 s | 0.18 s |
| Hugo 0.172, bare pages | 1.98 s | 1.15 s | 0.67 s |
| Zensical 0.1.8 | 16.2 s | 14.3 s | 10.3 s |
| Starlight 0.43 | 22.9 s | 18.6 s | 15.1 s |
| Material for MkDocs 9.8 | 26.0 s | 24.7 s | 23.2 s |
| Docusaurus 3.10 | 33.3 s | 19.6 s | 16.9 s |
| VitePress 1.6, no sidebar | 33.6 s | 24.1 s | 20.8 s |

## Build it again

The second build of the same 1,000 pages, with the cache that each tool keeps by itself.

| Tool | Nothing changed | One text changed |
| --- | --- | --- |
| **PancakeMD** | 0.12 s | 0.12 s |
| Hugo 0.172, bare pages | 0.71 s | 0.74 s |
| Zensical 0.1.8 | 1.77 s | 1.91 s |
| Docusaurus 3.10 | 8.33 s | 8.24 s |
| Starlight 0.43 | 11.1 s | 11.7 s |
| VitePress 1.6, no sidebar | 20.9 s | 21.4 s |
| Material for MkDocs 9.8 | 25.9 s | 25.6 s |
| Hugo 0.172 with Hextra | 30.1 s | 31.5 s |
| VitePress 1.6 | 59.8 s | 61.5 s |

These are other changes, for the tools that use something of the build before. "Site title" changes the configuration file.

| Tool | A title | Page added | Page removed | 10% of the texts | Site title |
| --- | --- | --- | --- | --- | --- |
| **PancakeMD** | 0.26 s | 0.26 s | 0.29 s | 0.16 s | 0.30 s |
| Hugo 0.172, bare pages | 0.79 s | 0.80 s | 0.78 s | 0.79 s | 0.79 s |
| Zensical 0.1.8 | 5.51 s | 5.86 s | 5.87 s | 2.59 s | 9.95 s |
| Docusaurus 3.10 | 8.79 s | 9.25 s | 9.14 s | 9.48 s | 14.4 s |
| Starlight 0.43 | 12.0 s | 11.4 s | 11.6 s | 12.3 s | 11.8 s |

## Write

A text is changed in dev mode, on a site of 1,000 pages. "Save to screen" ends when the new text is visible in Chrome, and "Start to screen" runs from the command to the first page.

| Tool | Save to screen | Start to screen |
| --- | --- | --- |
| **PancakeMD** | 16 ms | 0.20 s |
| VitePress 1.6, no sidebar | 34 ms | 6.14 s |
| VitePress 1.6 | 84 ms | 6.11 s |
| Hugo 0.172 with Hextra | 0.49 s | 39.1 s |
| Hugo 0.172, bare pages | 0.50 s | 0.84 s |
| Docusaurus 3.10 | 0.61 s | 8.62 s |
| Zensical 0.1.8 | 1.19 s | 2.22 s |
| Starlight 0.43 | 1.64 s | 9.47 s |
| Material for MkDocs 9.8 | 27.4 s | 26.9 s |

| Tool | Median | Lowest to highest | Runs | Times PancakeMD |
| --- | --- | --- | --- | --- |
| PancakeMD, measured again | 16 ms | 11 ms to 32 ms | 30 | 0.98 (0.91 to 1.06) |
| **PancakeMD** | 16 ms | 12 ms to 28 ms | 30 | 1 |
| VitePress 1.6, no sidebar | 34 ms | 30 ms to 49 ms | 15 | 2.05 (1.93 to 2.61) |
| VitePress 1.6 | 84 ms | 64 ms to 0.12 s | 15 | 5.11 (4.86 to 6.20) |
| Hugo 0.172 with Hextra | 0.49 s | 0.30 s to 0.77 s | 15 | 30 (28 to 32) |
| Hugo 0.172, bare pages | 0.50 s | 0.25 s to 0.55 s | 30 | 30 (29 to 32) |
| Docusaurus 3.10 | 0.61 s | 0.51 s to 0.83 s | 15 | 37 (34 to 43) |
| Zensical 0.1.8 | 1.19 s | 0.95 s to 1.41 s | 30 | 73 (68 to 81) |
| Starlight 0.43 | 1.64 s | 1.44 s to 1.83 s | 15 | 100 (94 to 105) |
| Material for MkDocs 9.8 | 27.4 s | 22.8 s to 29.3 s | 15 | 1675 (1499 to 1763) |

## Install

A new project over a home connection of 200 Mbit/s with 50 ms delay. MkDocs and Zensical are installed with uv, and the others with npm.

| Tool | Nothing here yet | And a built site | After a clone | Lock file repaired | Downloaded before | On disk |
| --- | --- | --- | --- | --- | --- | --- |
| Hugo 0.172 with Hextra | 1.42 s | 1.75 s | 1.22 s | – | 1.19 s | 65.7 MB |
| Hugo 0.172, bare pages | 1.51 s | 1.62 s | 1.34 s | – | 1.10 s | 65.7 MB |
| Zensical 0.1.8 | 2.18 s | 2.90 s | – | – | 0.52 s | 106 MB |
| Material for MkDocs 9.8 | 2.42 s | 3.21 s | – | – | 0.59 s | 150 MB |
| **PancakeMD** | 3.09 s | 3.16 s | 4.97 s | 2.70 s | 1.03 s | 124 MB |
| VitePress 1.6 | 8.98 s | 11.9 s | 1.86 s | – | 1.49 s | 101 MB |
| VitePress 1.6, no sidebar | 9.21 s | 12.2 s | 1.95 s | – | 1.59 s | 101 MB |
| Starlight 0.43 | 20.4 s | 22.4 s | 5.52 s | – | 3.80 s | 204 MB |
| Docusaurus 3.10 | 46.6 s | 49.8 s | 10.6 s | – | 8.01 s | 274 MB |

- **Nothing here yet**: no lock file, and nothing downloaded before
- **And a built site**: the same, plus a first build of 10 pages
- **After a clone**: with a lock file of npm 10, as on a build server
- **Lock file repaired**: npm 10 does not write in a lock file for which C library a package is, so it downloads two versions of each program after a clone. `pancakemd dev` and `pancakemd doctor --fix` repair that. Other tools have the same problem, but no repair
- **Downloaded before**: the packages are still in the cache of the package manager

Hugo needs one package here. Its theme and the Go compiler, which fetches that theme, are not counted, so in practice Hextra takes longer to install than this table shows.

The first install with other package managers:

| Tool | npm | pnpm | Yarn | Bun |
| --- | --- | --- | --- | --- |
| **PancakeMD** | 3.13 s | 2.64 s | 4.59 s | 2.59 s |
| VitePress 1.6 | 9.62 s | 1.48 s | 4.31 s | 1.36 s |
| Starlight 0.43 | 20.8 s | 3.57 s | 7.60 s | 3.05 s |
| Docusaurus 3.10 | 49.4 s | 6.12 s | 17.1 s | 5.66 s |

## Memory

All processes of a tool together, on 1,000 pages. Dev mode is measured once at the start and once after a series of saves of at most 100, or as many as fit in 45 seconds.

| Tool | Most during a build | Dev mode, started | After saves | Saves |
| --- | --- | --- | --- | --- |
| Material for MkDocs 9.8 | 52.7 MB | 58.5 MB | 65.6 MB | 2 |
| **PancakeMD** | 181 MB | 122 MB | 124 MB | 88 |
| Hugo 0.172, bare pages | 328 MB | 345 MB | 336 MB | 46 |
| Hugo 0.172 with Hextra | 482 MB | 569 MB | 444 MB | 45 |
| Zensical 0.1.8 | 595 MB | 483 MB | 1.3 GB | 24 |
| VitePress 1.6, no sidebar | 1.2 GB | 381 MB | 433 MB | 85 |
| Starlight 0.43 | 1.3 GB | 951 MB | 1.5 GB | 21 |
| VitePress 1.6 | 1.7 GB | 377 MB | 429 MB | 78 |
| Docusaurus 3.10 | 1.9 GB | 1.0 GB | 1.5 GB | 37 |

## Read

One of the 1,000 built pages in Chrome on a simulated slow phone: a processor that is 6 times slower, 1.6 Mbit/s and 150 ms delay. "Does not respond" is the time in which a tap has to wait.

| Tool | First text | Largest part | Does not respond | Download | Requests |
| --- | --- | --- | --- | --- | --- |
| **PancakeMD** | 0.39 s | 0.54 s | 2 ms | 32 kB | 4 |
| Starlight 0.43 | 0.60 s | 0.86 s | 91 ms | 65 kB | 11 |
| Hugo 0.172 with Hextra | 0.62 s | 1.07 s | 0.19 s | 75 kB | 8 |
| Material for MkDocs 9.8 | 0.75 s | 1.68 s | 1.22 s | 134 kB | 6 |
| Zensical 0.1.8 | 0.76 s | 1.33 s | 0.78 s | 166 kB | 6 |
| Docusaurus 3.10 | 0.78 s | 0.78 s | 0.53 s | 350 kB | 36 |
| VitePress 1.6, no sidebar | 1.08 s | 1.08 s | 0.29 s | 167 kB | 9 |
| VitePress 1.6 | 1.48 s | 1.48 s | 0.94 s | 177 kB | 8 |

For the next table the window is as wide as that of a laptop, because on a phone every tool hides its links in another menu. The processor and the line are as slow as above. "Next page" runs from a click on a link, which the mouse reached 0.2 seconds earlier, until the text of that page is there. "First search result" runs from a click on the search button until the first result is there. A tool that has no such link or no search has a dash.

| Tool | Next page | First search result |
| --- | --- | --- |
| Docusaurus 3.10 | 0.26 s | – |
| **PancakeMD** | 0.46 s | 0.44 s |
| VitePress 1.6 | 0.59 s | 2.26 s |
| Hugo 0.172 with Hextra | 0.92 s | 3.96 s |
| Zensical 0.1.8 | 1.01 s | 0.98 s |
| Starlight 0.43 | 1.03 s | 2.22 s |
| Material for MkDocs 9.8 | 1.21 s | 1.41 s |
| VitePress 1.6, no sidebar | – | 1.90 s |

Fonts from Google could not be loaded here. A site that asks for them is slower for your readers than in this table.

## What each tool makes

The tools do not make the same site, so a faster one can also be doing less.

| Tool | What its build makes |
| --- | --- |
| Docusaurus 3.10 | Sidebar, an app that takes over in the browser; no search |
| Hugo 0.172, bare pages | Only the page itself: no search, sidebar or styles |
| Hugo 0.172 with Hextra | Search, sidebar |
| Material for MkDocs 9.8 | Search, sidebar |
| **PancakeMD** | Search, sidebar, a Markdown copy of every page, `llms.txt` |
| Starlight 0.43 | Search, sidebar |
| VitePress 1.6 | Search, sidebar, an app that takes over in the browser |
| VitePress 1.6, no sidebar | Search, an app that takes over in the browser |
| Zensical 0.1.8 | Search, sidebar |

All of them have parts that PancakeMD lacks. Docusaurus and VitePress run React and Vue on your pages, for example, and most have many more plugins and users.

## How it is measured

- **The same pages.** A script writes them, and each tool gets the ones with the same words.
- **The normal way to set up.** Each tool starts from its own documentation or starter, with search and a sidebar where it has them. Docusaurus runs in its faster mode. The [settings](https://github.com/Marten-Mrfc/pancakemd/tree/main/bench/compare/tools) are in the repository.
- **In turns.** Every round runs all tools, and each round starts with another one, so a slow moment of the computer does not hit one tool only.
- **Checked.** After each build, the script looks in every page for its newest text. A build that misses one counts as failed.
- **Checked in another way.** We ran the first build of four tools by hand, without the script, and got the same order and about the same times. Installs from the real npm gave the same order, but other times: a first install of VitePress took 8 s there and 9 s here, and one with a lock file 3 s there and 2 s here. So compare installs with each other, and not with your own.
- **Every run is kept.** Four sessions had a fault in the test itself, and ran again as a whole for all tools. From the ones here, the only runs left out are those during which the cloud computer emptied its file cache. They are marked in the results, and count after all when fewer than three others remain.
- **As users get it.** All packages come from a registry on the same computer. The PancakeMD in it is packed from the source in the way of a release.

| What | Value |
| --- | --- |
| Date | 30 December 2026 |
| Computer | Cloud computer with 4 cores of an Intel(R) Xeon(R) Processor @ 2.30GHz, 16 GB |
| System | Linux 6.18.44-fc-v5796, Node 22.24.0, npm 10.9.9 |
| Measured values | 1,758, of which 42 were disturbed |

Each session ran at one version of PancakeMD. The slow tools take part in half of ten rounds.

| Session | What | Rounds | PancakeMD |
| --- | --- | --- | --- |
| `everyday` | First build, builds again, dev mode and saves | 10 | `c147f26` |
| `install` | Installs with npm or uv over a home connection of 200 Mbit/s and 50 ms | 3 | `b51d68d` |
| `managers` | The same first install with other package managers | 3 | `b51d68d` |
| `changes` | Builds again after other changes, for the tools that use the build before it | 5 | `c147f26` |
| `reading` | A built page on a slow phone: processor 6 times slower, 1.6 Mbit/s and 150 ms delay | 5 | `b51d68d` |
| `real` | First build of the documentation of npm 12.2.3, the same 87 files in every tool | 10 | `c147f26` |
| `kind-text` | First build of 200 pages with mostly text | 5 | `c147f26` |
| `kind-code` | First build of 200 pages with mostly code | 5 | `c147f26` |
| `kind-pictures` | First build of 200 pages with mostly pictures | 3 | `b51d68d` |
| `cores` | First build with fewer cores | 3 | `c147f26` |
| `size-1` | First build of 1 pages | 10 | `c147f26` |
| `size-10` | First build of 10 pages | 10 | `c147f26` |
| `size-100` | First build of 100 pages | 10 | `c147f26` |
| `memory` | Memory of all processes together. Watching it makes a build slower, so no times come from here | 3 | `b51d68d` |
| `size-10000` | First build of 10000 pages | 1 | `b51d68d` |

Failed runs:

- In "size-10000": mkdocs-material, round 1: not done after 10 minutes
- In "size-10000": starlight, round 1: not done after 10 minutes
- In "size-10000": vitepress, round 1: not done after 10 minutes
- In "size-10000": zensical, round 1: heap out of memory. Linux stopped it when it used 13.7 of 16 GB, in two tries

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
