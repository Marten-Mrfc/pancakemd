---
title: Commands
description: What each command does, with its options and real output.
seoTitle: "All commands | PancakeMD"
seoDescription: "What pancakemd new, dev, build, preview, check, fix, migrate and the other commands do, with their options."
keywords: [CLI, terminal, flags, arguments, options, shortcuts, environment variables]
---

```sh
npx pancakemd <command> [folder]
```

| Command | What it does |
|---|---|
| **Every day** | |
| [`dev`](#dev) | Serves the site and updates it while you write |
| [`build`](#build) | Writes the finished site to `dist/` |
| [`preview`](#preview) | Serves that folder, to look at it before you publish |
| [`check`](#check) | Finds mistakes without building, and repairs them |
| [`test`](#test) | Runs the code in your docs, and compares what it prints with the page |
| [`search`](#search) | Shows what readers find when they search your site |
| [`move`](#move) | Gives a page or folder another place, and repairs every link to it |
| **Start and update** | |
| [`new`](#new) | Starts a site |
| [`migrate`](#migrate) | Makes a site from Docusaurus, MkDocs, Mintlify, GitBook and 13 other tools |
| [`upgrade`](#upgrade) | Updates PancakeMD and your files |
| **Go further** | |
| [`eject`](#eject) | Starts a change to a default component |
| [`mcp`](#mcp) | Lets a coding assistant search and read your docs |
| [`indexnow`](#indexnow) | Tells search engines which pages changed |
| [`doctor`](#doctor) | Finds out why something does not work |
| [`completion`](#completion) | Makes :kbd[Tab] complete commands in your shell |

Without a command, `pancakemd` runs `dev`. Without a folder, it uses the current one. These work with every command:

:::fields{prefix=every}
- `--help`, `-h`: Shows the options and examples of the command.
- `--version`, `-v`: Shows the version.
- `--debug`: Prints full details about an error.
:::

## Dev

```ansi file="../_terminal/dev.ansi" title="npx pancakemd dev"
```

::options{from="../_terminal/help-dev.txt#options" prefix=dev}

`--host` is also needed when you open the site under another name than `localhost`, such as that of a tunnel. `dev` already polls by itself on network drives, on Windows drives in WSL, and when the system cannot follow more files. A folder that a container shares with Windows may need `--poll`.

### Keys

While `dev` runs in a terminal, one key is enough:

| Key | What it does |
|---|---|
| :kbd[o] | Opens the site in your browser |
| :kbd[y] | Copies the address |
| :kbd[p] | Shows a QR code that opens the site on your phone. Start with `--host` for it |
| :kbd[k] | Runs [`check`](#check) on every page |
| :kbd[f] | Runs `check --fix` |
| :kbd[t] | Runs [`test`](#test) |
| :kbd[r] | Reads the config and all files again |
| :kbd[c] | Clears the screen |
| :kbd[h] | Shows the keys |
| :kbd[q] | Stops |

`preview` knows :kbd[o], :kbd[y], :kbd[p], :kbd[h] and :kbd[q].

## Build

```ansi file="../_terminal/build.ansi" title="npx pancakemd build"
```

::options{from="../_terminal/help-build.txt#options" prefix=build}

The output folder is emptied first, so `--out` takes one that is empty or holds an earlier build. `--site` and `--base` set the [public address](../guide/publishing.md#set-the-address) for one build.

`--compare` is for [showing a change](../guide/publishing.md#show-what-a-change-does-to-the-site) to somebody who reviews it.

:::details[What --sizes shows]
```ansi file="../_terminal/sizes.ansi" title="npx pancakemd build --sizes"
```
:::

## Preview

```sh
npx pancakemd preview
```

It serves what `build` made, compressed and cached as a good host does. When there is no build yet, it offers to make one.

::options{from="../_terminal/help-preview.txt#options" prefix=preview}

## Check

```ansi file="../_terminal/check.ansi" title="npx pancakemd check"
```

It reports broken links, missing files, unknown components, skipped heading levels, images without alternative text, links without text, pages with the same title in one folder and variables that no page uses. It also reads your examples of JSON and YAML, and finds the missing comma that a reader would copy. [Problems](./08-problems.md) explains each one. The command fails when it finds something. In GitHub Actions, each problem also shows beside its line in the pull request.

::options{from="../_terminal/help-check.txt#options" prefix=check}

`--all` is the one to run before a release. It does not ask other websites, so `--external` stays apart, and so does `--old-site`, which needs an address.

`--only` takes paths from the current folder or from the content folder, with commas between them. `--skip` takes codes, or the part before the `/`.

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

- pages that show code or types from a file that changed after the page, through `file=` or `::options`. The code on the page is new by itself, but the text around it may not be. With `#` and a region, lines or a type, only a change in that part counts
- translations whose original changed after them
- pages that a language does not have yet

When you have read such a page and nothing has to change, write the day in its frontmatter: `reviewed: 2026-12-31`. The page then counts as edited on that day, and a translation no longer says that its original has changed.

The dates need the whole history, so use `fetch-depth: 0` in GitHub Actions. Changes that you did not commit yet count as made today.

### Words and sentences

`--writing` also reports the words that [`writing`](./01-config.md#checks-of-your-texts-writing) in the config avoids, words that stand there twice, and long sentences. With `--fix` it replaces the words. [One tone in all pages](../guide/checking.md#one-tone-in-all-pages) has an example.

### Names without a page

`--coverage` compares the files in [`covers`](./01-config.md#checks-of-your-texts-covers) with your pages, and reports each name that no page mentions. [What no page explains yet](../guide/checking.md#what-no-page-explains-yet) has an example.

### Searches

`--search` looks for the title of every page, and for the words in its [`searches`](./02-frontmatter.md#who-can-find-it), with the search of the site itself. It reports each page that is not among the first three results. [See what readers find](../guide/search.md#see-what-readers-find) has an example.

### Lost addresses

`--old-site` takes the address of your site as it is online now, or a file with its sitemap or one address on each line. It reports each address that would lead nowhere after you publish. Redirects in the config, in pages and in `public/_redirects` count, and addresses of old versions are left out. [Find addresses that would break](../guide/moving.md#find-addresses-that-would-break) has an example.

## Move

```sh
npx pancakemd move guide/setup.md guide/install.md
```

It gives a page or a whole folder another place, and repairs every link, picture and `file=` that leads there or stands in the page. Translations move along, names in your config change, and the old address leads to the new one.

::options{from="../_terminal/help-move.txt#options" prefix=move}

## Search

```sh
npx pancakemd search "put it online"
```

It shows what readers get for these words, with the heading, the address and the file of each page. It reads your files as they are now, so you don't have to build first.

::options{from="../_terminal/help-search.txt#options" prefix=search}

## Test

```ansi file="../_terminal/test.ansi" title="npx pancakemd test"
```

It runs the code blocks with `run` behind their language, and compares what they print with `:::output` on the page. It fails when something differs. [Code that stays right](../components/tested-code.md#examples-that-run) explains how to write them.

::options{from="../_terminal/help-test.txt#options" prefix=test}

## New

```sh
npx pancakemd new my-docs
```

Makes `package.json`, `content/index.md` and a `.gitignore`. It never changes a file that exists. In a terminal it then offers to install PancakeMD and start the site. In a script or on a build server it asks nothing.

Without a name, `pancakemd new` also asks where the site goes and what it starts with. `npx pancakemd` in a folder without pages offers to make a site there.

`--example library`, `api`, `helpcenter` or `handbook` copies a [whole example site](../examples/index.md) instead. It stops when one of its files is already there.

## Add

```sh
npx pancakemd add
```

Lets you [choose what to add](../guide/sections.md), with a preview of each choice. Outside a terminal it prints the list. With a name it adds that one:

| Command | Adds |
|---|---|
| `add page guide/backup` | A page. In a terminal it asks for the kind, unless `--kind` says it |
| `add blog faq` | One or more sections: `blog`, `changelog`, `api`, `tutorial`, `faq`, `troubleshooting`, `glossary`, `roadmap` and `errors` |
| `add language nl de` | One or more languages |
| `add cloudflare`, `add github-pages` | A host |
| `add plausible docs.example.com` | A visitor counter with its id. Also `umami` and `posthog` |
| `add comments acme/lantern` | Comments in the discussions of a repository |

A page that exists never changes. When one of the sections is already there, it adds none of them.

::options{from="../_terminal/help-add.txt#options" prefix=add}

## Migrate

```sh
npx pancakemd migrate ./old-docs ./new-docs
```

Makes a new site and leaves the old folder as it is. Without a second folder, it uses the name of the old one with `-pancakemd` behind it. [Moving from another tool](../guide/moving.md) tells what is converted.

## Upgrade

```sh
npx pancakemd@latest upgrade
```

It installs the newest version, repairs your files where something changed, and shows what is new. [Updating PancakeMD](../guide/updating.md) explains each step, and how to go back.

::options{from="../_terminal/help-upgrade.txt#options" prefix=upgrade}

## Eject

```sh
npx pancakemd eject Footer
```

Makes `components/Footer.tsx`, which shows the default and has room for your additions. `pancakemd eject Footer.before` makes a file for something above the footer instead. Without a name, it lists the components; `--css` and `--script` keep those with styles or a browser script. [Changing components](../guide/components.md) explains when to use which option.

::options{from="../_terminal/help-eject.txt#options" prefix=eject}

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

::options{from="../_terminal/help-indexnow.txt#options" prefix=indexnow}

## Doctor

```sh
npx pancakemd doctor
```

It looks at the installation, the config, the port and git, and tells what to do about each problem. Add what it prints when you report a bug.

`doctor --fix` repairs what it can: `.gitignore`, `tsconfig.json`, a git history that is not complete and a `package-lock.json` of npm 10 that makes build servers download twice.

## Completion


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

PancakeMD uses colours when a terminal shows its output. In a file, a pipe or the log of a build service it writes plain text. A modern terminal gets more, and PancakeMD leaves out what yours does not know:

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
