---
title: Commands
description: What each `pancakemd` command does, with its options.
seoTitle: "All commands | PancakeMD"
seoDescription: "What pancakemd new, dev, build, preview, check, fix, migrate and the other commands do, with their options."
keywords: [CLI, terminal]
---

| Command | What it does |
|---|---|
| [`dev`](#dev) | Serves the site and updates it while you write |
| [`build`](#build) | Writes the finished site to `dist/` |
| [`preview`](#preview) | Serves that folder, to look at it before you publish |
| [`check`](#check) | Finds mistakes without building, and repairs them |
| [`new`](#new) | Starts a site |
| [`migrate`](#migrate) | Makes a site from Docusaurus, VitePress, Starlight or MkDocs |
| [`eject`](#eject) | Starts a change to a default component |
| [`mcp`](#mcp) | Lets a coding assistant search and read your docs |
| [`indexnow`](#indexnow) | Tells search engines which pages changed |
| [`doctor`](#doctor) | Finds out why something does not work |
| [`completion`](#completion) | Makes :kbd[Tab] complete commands in your shell |

Put `npx` in front, as in `npx pancakemd dev`. Without a command, `pancakemd` runs `dev`. `dev`, `build`, `preview`, `check` and `doctor` take a folder, for example `pancakemd build docs`. Add `--help` to any command for its options and examples, and `--debug` for full error details.

## Dev

```ansi file="../_terminal/dev.ansi" title="npx pancakemd dev"
```

| Option | What it does |
|---|---|
| `-p`, `--port <n>` | Port to use. Without it, the next free one is taken |
| `--host [address]` | Lets other devices connect, such as your phone. Also needed when the site is opened under a name other than `localhost`, such as that of a tunnel |
| `-o`, `--open` | Opens the browser |
| `--poll` | Looks for changed files every moment instead of waiting for the system to tell |

`dev` already polls by itself on network drives, on Windows drives in WSL, and when the system cannot follow more files. A folder that a container shares with Windows may need `--poll`.

### Keys

While `dev` runs in a terminal, one key is enough:

| Key | What it does |
|---|---|
| :kbd[o] | Opens the site in your browser |
| :kbd[y] | Copies the address :since[0.1.0] |
| :kbd[p] | Shows a QR code that opens the site on your phone. Start with `--host` for it :since[0.1.0] |
| :kbd[k] | Runs [`check`](#check) on every page |
| :kbd[f] | Runs `check --fix` |
| :kbd[r] | Reads the config and all files again |
| :kbd[c] | Clears the screen |
| :kbd[h] | Shows the keys |
| :kbd[q] | Stops |

`preview` knows :kbd[o], :kbd[y], :kbd[p], :kbd[h] and :kbd[q].

## Build

```ansi file="../_terminal/build.ansi" title="npx pancakemd build"
```

| Option | What it does |
|---|---|
| `--strict` | Fails when there are warnings, so a broken page does not go online |
| `--site <url>`, `--base <path>` | The [public address](../guide/08-publishing.md#set-the-address), for this build only |
| `--out <folder>` | Another output folder. `build` empties it first, so it must be empty or hold an earlier build |
| `--clean` | Makes every file again. Without it, files that would come out the same stay in the output folder |
| `--sizes` | Shows how much readers download for the ten heaviest pages |
| `--max-size <kB>` | Fails when a page is heavier than this, with its styles, scripts and images |
| `--timings` | Shows how long each part took |
| `--profile` | Shows which components and pages take the most time |
| `-w`, `--workers <n>` | Number of workers that render pages |

:::details[What --sizes shows]
```ansi file="../_terminal/sizes.ansi" title="npx pancakemd build --sizes"
```
:::

## Preview

```sh
npx pancakemd preview
```

It serves what `build` made, compressed and cached as a good host does. When there is no build yet, it offers to make one. `--port`, `--host`, `--open` and `--out` work as above.

## Check

```ansi file="../_terminal/check.ansi" title="npx pancakemd check"
```

It reports broken links, missing files, unknown components, skipped heading levels, images without alternative text, links without text, pages with the same title in one folder and variables that no page uses. [Problems](./08-problems.md) explains each one. The command fails when it finds something. In GitHub Actions, each problem also shows beside its line in the pull request.

| Option | What it does |
|---|---|
| `-f`, `--fix` | Repairs what has one clear answer, and reports the rest. See [below](#repairs) |
| `--only <paths>` | Reports only about these files and folders: `--only guide,blog/new.md`. Paths start in the current folder or in the content folder |
| `--external` | Also asks other websites whether links to them still work. Good links are remembered for a day |
| `--outdated` | Also reports pages that fell behind. See [below](#what-fell-behind) |
| `--skip <codes>` | Leaves out problems by the code printed with them, or by the part before the `/`: `--skip image/no-alt,heading` |
| `--json` | Prints the problems as JSON |

Some websites refuse programs. Such a link counts as "could not be checked", not as broken.

### Repairs

```ansi file="../_terminal/fix.ansi#L1-L10" title="npx pancakemd check --fix"
```

A problem with "can be repaired" beside its place has one clear answer. `--fix` changes it in your files and lists each change:

- links to a page, file or heading that is misspelled or has moved to another folder
- misspelled components, directives, languages and options of code blocks, frontmatter fields and config options
- values in frontmatter that need quotes
- headings that skip a level, together with the headings beside and below them

When two names are equally close, or only a number differs, PancakeMD does not guess and leaves the problem to you. It never changes files outside your site. Commit your work first, so that you can look at the changes with `git diff`.

### What fell behind

```sh
npx pancakemd check --outdated
```

This compares the dates in git, and also reports:

- pages that show code or types from a file that changed after the page, through `file=` or `::options`. The code on the page is new by itself, but the text around it may not be
- translations whose original changed after them
- pages that a language does not have yet

When you have read such a page and nothing has to change, write the day in its frontmatter: `reviewed: 2026-12-31`. The page then counts as edited on that day, and a translation no longer says that its original has changed.

The dates need the whole history, so use `fetch-depth: 0` in GitHub Actions. Changes that you did not commit yet count as made today.

## New

```sh
npx pancakemd new my-docs
```

Makes `package.json`, `content/index.md` and a `.gitignore`. It never changes a file that exists. Without a name, `pancakemd new` asks where the site goes and what it starts with, and can install and start it.

`--example library`, `api`, `helpcenter` or `handbook` copies a [whole example site](../examples/index.md) instead. It stops when one of its files is already there.

## Migrate

```sh
npx pancakemd migrate ./old-docs ./new-docs
```

Makes a new site and leaves the old folder as it is. Without a second folder, it uses the name of the old one with `-pancakemd` behind it. [Moving from another tool](../guide/09-moving.md) tells what is converted.

## Eject

```sh
npx pancakemd eject Footer
```

Makes `components/Footer.tsx`, which shows the default and has room for your additions. `pancakemd eject Footer.before` makes a file for something above the footer instead. Without a name, it lists the components; `--css` and `--script` keep those with styles or a browser script. [Changing components](../guide/06-components.md) explains when to use which option.

| Option | What it does |
|---|---|
| `--css` | Makes a style file with the names of the classes |
| `--script` | Makes a browser script that runs the default one |
| `--full` | Copies the whole component. It no longer follows updates |
| `--diff` | Shows what changed in the defaults since you copied them |
| `--site <folder>` | Uses another site folder |

## MCP

```sh
npx pancakemd mcp https://docs.example.com
```

A coding assistant starts this command to search and read a site built with PancakeMD. It uses the search index and the Markdown copies of the published site, so the site needs no server. It cannot change anything.

With a folder instead of an address, it reads the pages on your computer. It then also finds what you have not published yet, without drafts:

```sh
npx pancakemd mcp ./docs
```

It follows the [Model Context Protocol](https://modelcontextprotocol.io) over standard input and output, and works with assistants that use the older versions of it too.

## IndexNow

```sh
npx pancakemd indexnow
```

Tells Bing, Yandex, Naver and Seznam which pages of the published site changed. It needs `indexNow: true` and `site` in the [config](./01-config.md#search-engines-and-ai), the build in `dist/`, and a site that is published already. A page without a date counts as changed.

| Option | What it does |
|---|---|
| `--days <n>` | Pages that changed in this many days. The default is 7 |
| `--all` | All pages, for the first time |
| `--site <url>`, `--base <path>` | The same as for `build` |

## Doctor

```sh
npx pancakemd doctor
```

It looks at the installation, the config, the port and git, and tells what to do about each problem. Add what it prints when you report a bug.

`doctor --fix` repairs what it can: `.gitignore`, `tsconfig.json`, a git history that is not complete and a `package-lock.json` of npm 10 that makes build servers download twice :since[0.1.0].

## Completion

:since[0.1.0]

```sh
npx pancakemd completion powershell
```

It prints what makes :kbd[Tab] complete commands, options, components and examples in your shell. That works when `pancakemd` itself is a command on your computer, so install it with `npm install -g pancakemd`. Then add the script to the settings of your shell and open a new terminal:

| Shell | Command |
|---|---|
| PowerShell | `pancakemd completion powershell \| Add-Content $PROFILE` |
| bash | `pancakemd completion bash >> ~/.bashrc` |
| zsh | `pancakemd completion zsh >> ~/.zshrc` |
| fish | `pancakemd completion fish > ~/.config/fish/completions/pancakemd.fish` |

## In your terminal

PancakeMD uses colours when a terminal shows its output. In a file, a pipe or the log of a build service it writes plain text. A modern terminal gets more :since[0.1.0], and PancakeMD leaves out what yours does not know:

| What you see | Where |
|---|---|
| A wavy line below the exact mistake | Windows Terminal, VS Code, Zed and most others |
| Progress of a long build or `check --external` in the tab and the taskbar. It is red while `dev` cannot show the site | Windows Terminal, VS Code, Ghostty, kitty, iTerm2, WezTerm |
| The name of the site in the tab during `dev`, with the number of pages that have a mistake | Windows Terminal, VS Code, Zed and most others |
| A message when something that took over ten seconds is done | VS Code, Ghostty, kitty, iTerm2, WezTerm, and Windows Terminal from 1.26 with `compatibility.allowOSC777` switched on |

### Links

Hold :kbd[Ctrl], or :kbd[⌘] on a Mac, and click:

- a file, to open it at the right line in your editor
- the code of a problem, to read [what it means](./08-problems.md)
- a command in `--help`, to open its part of this page

In a terminal outside your editor, PancakeMD takes the first editor it finds: VS Code, VSCodium, Cursor, Windsurf or Zed. The button that opens a file from an error in the browser uses it too.

### Settings

These are environment variables, for example in the settings of your shell:

| Variable | What it does |
|---|---|
| `PANCAKEMD_EDITOR=zed` | The editor that opens files |
| `NO_COLOR=1`, `FORCE_COLOR=1` | Plain text everywhere, or colours everywhere |
| `FORCE_HYPERLINK=1`, `FORCE_HYPERLINK=0` | Links also when PancakeMD does not know your terminal, or never |
| `PANCAKEMD_MACHINE_CODE=0` | Runs PancakeMD as JavaScript. This needs [Bun](https://bun.sh) on your computer |

:::details[What runs when you type a command]
PancakeMD comes as a program for your system, compiled ahead of time, so commands start at once. It has the parts of Bun in it that PancakeMD and your components need, so you do not have to install Bun. Your components still run as JavaScript.

With Bun on your computer as well, a build runs as JavaScript by itself when your components use packages from npm on 200 pages or more, because that is then a little faster. If something works differently in the compiled program, set `PANCAKEMD_MACHINE_CODE=0` and please report it.
:::
