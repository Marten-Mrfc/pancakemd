# Changelog

All notable changes to PancakeMD are written here. The format is [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Before 1.0, a new minor version can change options and component names.

## [Unreleased]

## [0.2.0] - 2027-01-02

This version looks after a site that grows: it updates itself and your copies of components, moves pages with every link to them, runs the code in your docs, and takes in sites of thirteen more tools. One command adds a page, a blog, a roadmap or a language. To update, run `npx pancakemd@latest upgrade`.

### Added

- `npx pancakemd@latest upgrade` installs the newest version with your own package manager and brings the site along: it takes changes in the default components into your full copies, changes names that PancakeMD changed, tells what is new, and shows the problems that the old version did not report. After Dependabot or Renovate, `pancakemd upgrade --from 0.1.1` does the rest
- `pancakemd eject --update` takes what changed in the defaults into your full copies and keeps your own changes. Where both changed the same lines, it leaves the marks that git uses
- `pancakemd check` finds tokens, classes and attributes of the theme in your styles and scripts that do not exist, such as `--pc-acent`. CSS itself says nothing about those
- `pancakemd check --outdated` also finds full copies of components whose default changed, and `pancakemd doctor` tells about those and about a newer version
- `pancakemd test` runs the code in your docs. Put `run` behind the language of a code block, and `:::output` below it is compared with what the code gives. `--update` writes the new output in your pages. It knows terminal sessions with `$`, twelve languages and your own commands through `code.run`
- `pancakemd move guide/setup.md guide/install.md` gives a page or a whole folder another place. It repairs every link, picture and code file that points there or stands in it, takes the translations along, changes the names in the config, and leads the old address to the new one
- `pancakemd check --coverage` finds what your code exports and no page mentions. Name the code with `covers: "../src/index.ts"` in the config. It reads TypeScript, JavaScript, Python, Rust, Go, Ruby, Java and C#, and other languages with a pattern
- `pancakemd build --compare main` makes a preview for a reviewer. It marks each word, block and line of code that changed since that branch, tag or commit, shows what is gone, and lists the pages that are new, changed, moved or removed. On GitHub the list also stands on the page of the workflow run
- Readers who come back to a page see which parts changed since they read it, and go from one to the next. Their browser remembers this, and nothing is sent. `components/PageMeta.client.ts` with `export default null` turns it off
- Search the docs from the address bar: a site with an address says with OpenSearch how to search it, so Chrome can offer it in its list of site searches. And `https://docs.example.com/?search=install` opens the search box with that word, also as a link in a mail or an app
- `pancakemd check --writing` reads your texts: it finds sentences of more than 35 words, words that stand there twice, and words that you avoid. Name those with `writing: { words: { utilize: "use" } }` in the config, and `--fix` replaces them, but never in code or links
- `:::playground` around code blocks in HTML, CSS and JavaScript: readers change the code and see at once what it does. A script without a page shows what it logs. The code runs apart from your site
- Change a text on the page itself in `pancakemd dev`: choose **Write on the page** in the menu in the corner, or hold Alt and click. You edit the Markdown of that paragraph, heading, item, row or code block, and it is saved in your file
- A link to a page that is not there leads to a button in `pancakemd dev` that makes the page, with the text of the link as its title
- Paste or drop a picture in the text that you change on the page. `pancakemd dev` keeps it in `images` and writes it in your Markdown
- `check --coverage` also finds examples that import a name which your package does not export any more, or use it as `lamps.open()`, and says what it may be called now. It reads TypeScript, JavaScript and Python
- `pancakemd search "put it online"` shows in the terminal what readers find when they search your site, with the file of each page
- `pancakemd check --search` looks for the title of every page, and for what you write in its frontmatter under `searches`, and reports the pages that are not among the first three results
- `pancakemd check` reads your examples of JSON and YAML, and finds the missing comma or quote that a reader would copy. Blocks with `...` or a placeholder in them are left alone
- `pancakemd check --all` runs every check that needs no other website, so you do not have to know them by name
- Variables can take their value from your code: `version: { from: ../package.json#version }` in `variables.yml`, or `from` with a pattern in `match` for any other file
- `pancakemd migrate` also takes sites of Mintlify, GitBook, Nextra, Fumadocs, mdBook, docsify, Hugo, Jekyll, Quarto, MyST, Jupyter Book, Sphinx and DocFX. Components, snippets, sidebar, redirects, logo and colours come along, and old addresses keep working
- `pancakemd check --old-site https://docs.example.com` reads the sitemap of your site as it was, and finds the addresses that would lead nowhere on the new one
- `redirectHtml: true` leads `/guide/install.html` to `/guide/install/` on every page, for a site that had such addresses before
- Pages of GitBook show their steppers, cards, columns, buttons, files, shared texts, the titles of code blocks and videos, also without `migrate`
- The icons `github`, `gitlab`, `slack` and `youtube`, for links in the header and the footer
- `:color[--pc-accent]` shows the colour of a token, in the theme that the reader has on
- `cloudflare` in the config makes a site ready for `npx wrangler deploy`, without a settings file. The site gets a search for AI agents at `/.well-known/search`, an MCP server at `/mcp`, videos that play in Safari, and lasting redirects to its pages. With `feedback: true` it also keeps the answers to "Was this page helpful?"
- `pancakemd check --outdated` finds pages that show code which changed after them (it looks only at the part that the page shows, such as `types.ts#Lamp`), translations that are behind their original, and pages that a language does not have. `reviewed: 2026-12-31` in the frontmatter says that a page is still right
- A [skill for coding assistants](https://pancakemd.com/guide/ai/#an-assistant-that-writes-your-docs), which teaches them to write PancakeMD pages: `npx skills add Marten-Mrfc/pancakemd`
- The menus, buttons and messages in Chinese (simplified), Italian, Japanese and Brazilian Portuguese
- `pancakemd new` writes a `.gitignore`
- The guide says how to [keep a site for some people only](https://pancakemd.com/guide/private-site/), and how to have [comments below a page](https://pancakemd.com/guide/feedback/#comments-below-a-page)
- `/.well-known/agent-skills/index.json`, where agents look for the skill that explains your docs
- `pancakemd add` shows what you can add to your site, with a preview of each choice. Move with the arrow keys or type a few letters, and go back with Escape
- `pancakemd add blog` makes a [section](https://pancakemd.com/guide/sections/) that is ready to fill. There are nine: `blog`, `changelog`, `api`, `tutorial`, `faq`, `troubleshooting`, `glossary`, `roadmap` and `errors`. `changelog` shows the `CHANGELOG.md` of your project when there is one
- `pancakemd add page` asks what kind of page you want, where it goes and what it is called, and starts it with an outline. In a script: `pancakemd add page guide/backup --kind how-to`
- `pancakemd add language nl` lists the language in your config and starts its folder with your home page
- `pancakemd add cloudflare` and `pancakemd add github-pages` set up a host. The workflow for GitHub also builds each pull request, and stops it on a broken link
- `analytics` counts visits, searches without a result and missing pages with Plausible, Umami or PostHog, [without cookies and without loading their script](https://pancakemd.com/guide/analytics/). `pancakemd add plausible` fills it in
- `comments` shows a discussion on GitHub below your posts, and loads it when a reader gets there. `pancakemd add comments` looks up the codes that giscus needs
- `:::roadmap` shows [what is planned, in progress and done](https://pancakemd.com/components/roadmap/) in columns, with a bar for plans that have steps
- `:::errors` makes a [list of error codes](https://pancakemd.com/components/errors/). Readers paste the message they got and see the solution, and your app can link to each code
- Scripts can listen to `pancakemd:event` to hear about searches and answers to "Was this page helpful?"
- A theme that sites share through `extends` can have a folder `sections`, with pages of your own for `pancakemd add`

### Changed

- `pancakemd new my-docs` in a terminal offers to install PancakeMD and start the site, so one command goes from nothing to a page in your browser. In scripts and on build servers it only writes the files, as before
- `pancakemd` in a folder without pages offers to make a site there
- Commands and options with the name that another tool gives them, such as `pancakemd serve`, `baseUrl` and `sidebar`, get an answer that says what it is called here
- `nav` as one list works on every site, and makes one sidebar for all pages. On a site with only folders it used to have no effect
- The code of a problem in the terminal opens what to do about that one problem, and not the list of its kind
- The documentation is written new. Each component says when to use it and what to use instead, and there are pages about writing good docs, updating, private sites and code that is tested
- A site in Chinese, Italian, Japanese or Portuguese now has its menus and buttons in that language instead of English
- `reviewed` in the frontmatter has a meaning now. A site that already used it for its own date gets that date checked by `pancakemd check --outdated`

### Fixed

- Enter and the arrow keys right after opening the search box could do nothing, most of all on a slow connection
- `"content": "docs"` in the config no longer makes links to headings fail in a folder of another tool, which worked without the config
- Problems in the terminal cut off addresses of thousands of characters
- `check --only components` also reports about a folder `content/components/`, next to the one with your own components
- The example in the documentation for a link to GitHub used an icon that did not exist
- A redirect from an address that ends in `.html` works on every host, also when the page has the same name
- `pancakemd migrate` closes code blocks that were indented inside a component
- Attributes of a directive, such as `{href=…}`, stay in a folder of another tool that also has tags like `{{< note >}}`
- `pancakemd migrate` keeps a component in a table or a heading on its line, takes over the type of a `<Note>`, and turns `<Snippet text="…">` into a command
- On a site at Cloudflare that counts visits, Chrome again opens the next page without loading a new document
- The picture for shared links can no longer be cut off in a site with more than one language, when two languages have the same picture

## [0.1.1] - 2026-12-30

### Fixed

- Cards of glossary terms and previews of links open at their link in Safari before 26.4, instead of somewhere else on the page
- Copying works in Safari on a site without HTTPS

## [0.1.0] - 2026-12-30

The first version of PancakeMD, a fast docs framework. It turns a folder of Markdown into a documentation site. It was in the repository for a while before this release: what is below Changed, Removed, Fixed and Security compares it with the first days there.

### Added

- Asides, tabs, steps, cards, code groups and other components, in Markdown or as tags
- Code with line marks, diffs, a log viewer, and TypeScript types on hover
- Search that runs in the browser
- API pages from OpenAPI files
- Versions, languages and a blog
- `llms.txt`, a Markdown copy of every page, a sitemap, feeds and an MCP server
- `pancakemd eject` to change any component, and `pancakemd migrate` to move from another tool
- `::search-field[…]` puts search in the page as a large field, for the front page of a help center
- PancakeMD takes folders that were not written for it: in a repository the README is the first page, links to code lead to the code host and pictures outside `docs/` come along. Links, embeds, callouts and comments of Obsidian work, and so do links of GitHub wikis, includes of mdBook, emoji codes, TOML frontmatter, pages whose first heading is a `##`, and files in UTF-16 or an old Windows encoding. See [Files you already have](https://pancakemd.com/guide/any-folder/).
- Folders of mdBook, GitBook, MkDocs, docsify, Quarto and partly Hugo work without changing a file: their order files, blocks and names in frontmatter are read. Components of Docusaurus, Starlight, Nextra and Mintlify look like PancakeMD's own.
- Jupyter notebooks (`.ipynb`) are pages, with their code, results and pictures. `:::output` shows a result below code in your own Markdown
- Folders of VitePress and links from the root of another site, such as `/guide/setup` or `/wiki/Setup`, work
- In a folder that was not made for PancakeMD, a changelog or README whose largest headings are its parts gets the name of the file or project as its title
- Exports of Notion work as they are, with their callouts, properties and databases
- Texts in Arabic, Hebrew and Persian run from right to left by themselves, and files such as `README.ja.md` have the name of the language in their title
- Code and text that MkDocs and VitePress take from other files (`--8<--`, `<<< @/file`, `<!--@include: -->`), and the buttons, icons, keys, attributes and grids of cards of Material for MkDocs, work in their folders. So do the callouts of Just the Docs
- In folders of Hugo, Jekyll and Zola the common shortcodes and tags work: links, figures, code, notes, tabs, details and videos. Folders such as `en/` and `ja/` have the names of their languages in the sidebar
- Folders of Quarto, R Markdown, Jupyter Book, Sphinx with MyST, and DocFX work: their blocks, cells, links by name, code from files, titles and order files. Pages can end in `.markdown`, `.qmd`, `.Rmd` and `.livemd`. Sites of Mintlify keep their order, and those of Docusaurus their title
- The order of the pages comes from the settings of Docusaurus, VitePress and Starlight, which are read and not run. Text that MDX pages import from another page, more components and icons of Mintlify, collections and posts of Jekyll, and books of Swift's DocC work
- Notes of Logseq are pages: their lists become headings, text and lists. Reference pages of Hugging Face, the Rust reference and Nextra read well too
- Marked lines and names of code on the sites of Prisma and Angular, numbered folders of SolidStart, and notes and links of Elixir's ExDoc work. Pages are also found in `src/content/`, `website/docs/` and in the one folder that has nearly all of them. `{{ site.name }}` has its value from the settings of Jekyll or Eleventy
- `file=` in a code block finds a part between `// <name>` and `// </name>`
- Links to a heading find it when another tool wrote its address differently, such as `#test-concurrent` for `#testconcurrent`
- `::include` takes a `section`, to show one part of another page
- A `CHANGELOG.md` in the Keep a Changelog format becomes a list of releases with dates, tags, links and feeds, as a page or through `::include`
- A [standards page](https://pancakemd.com/reference/standards/) says what PancakeMD follows, fully, partly or not
- Bare email addresses become links, as bare web addresses already did
- `content/public/.well-known/` is published, for `security.txt` and the like
- Search engines read a blog post as `BlogPosting`, with its authors
- For readers: buttons to zoom and move an open image, a sidebar that also gets wider with a click, dashes and stripes in charts, errors at the field in the request window, and a way to turn off the `/` key
- `:::demo` shows an example together with the Markdown that makes it, so you write it once
- Cards, details, file trees, tools and code have the same kind of frame. Cards in `cols` are separate cards; without it they are rows of one sheet, or columns on a wide page. A picture before a link in the list becomes the top of its card
- Authors of posts without a picture have their initials, and the line about a post is easier to read
- Lists of fields look the same as on API pages. `::options` knows types such as `(typeof SIZES)[number]` and `Pick<…>`
- Blogs show how long a post takes to read, take a summary with `<!-- truncate -->`, split a long list into pages, and get an archive, pages of all tags and authors, and Atom and JSON feeds next to RSS
- `unlisted: true` publishes a page without listing it
- `pancakemd new <folder> --example <name>` starts with a whole example site: `library`, `api`, `helpcenter` or `handbook`. The documentation shows each one.
- Go, PHP, Ruby and Java in the request samples of API pages
- Code groups can have a list instead of tabs, with `{picker}`
- `pancakemd dev`, `pancakemd preview` and Vercel answer `Accept: text/markdown` with the Markdown of a page
- `pancakemd check --fix` repairs what has one clear answer: misspelled links, headings, components, languages, fields and options, moved files, values that need quotes, and skipped heading levels
- `pancakemd check --only guide,blog/new.md` reports about some files and folders only
- `check` finds links without text and pages with the same title in one folder, points at the exact link in a line, and ends with an overview when there are many kinds of problems
- Keys in `pancakemd dev`: open, check, fix, restart, clear and quit. `preview` has open and quit
- `pancakemd new` without a name asks where the site goes and what it starts with, and can install and start it
- `pancakemd doctor --fix` repairs `.gitignore`, `tsconfig.json` and an incomplete git history, and `doctor` tells when git would keep `node_modules` or the output folder
- `pancakemd preview` offers to make a build when there is none
- AI agents in Chrome can search, read and open pages through WebMCP. `components/WebMcp.client.ts` adds your own tools, and `webmcp: false` turns them off
- `browserAi: true` lets readers ask questions and get the key points of a page from the AI that is built into Chrome, on their own computer
- `searchEngines: false` keeps a site out of search engines
- `aiCrawlers` takes an object, to decide for training, search and assistants apart, and for each crawler by name
- `ard.json` and a skill tell AI agents how to use the docs. `agentCatalog: false` leaves them out
- `pancakemd indexnow` tells Bing and other search engines which pages changed, with `indexNow: true`
- Files that a command names are links: a click opens them in VS Code, Zed or another editor, at the right line. `PANCAKEMD_EDITOR` chooses the editor
- `--help` of a command starts with examples, and `pancakemd --help` groups the commands by what you do with them
- `build --timings`, `--profile` and `--sizes` draw a bar beside each number, and `check --external` shows how far it is
- In Windows Terminal, VS Code, Zed and other modern terminals: a wavy line below the exact mistake, progress in the tab and the taskbar, the name of the site and its number of mistakes in the tab, and a message when something long is done
- The code of a problem in the terminal links to a new page that explains every problem, and commands in `--help` link to the documentation
- `p` in `pancakemd dev --host` shows a QR code that opens the site on your phone, and `y` copies the address
- `pancakemd completion` makes Tab complete commands, options and components in PowerShell, bash, zsh and fish
- Code blocks in the language `ansi` show what a program printed in its own colours, readable in the light and the dark theme
- The four example sites of `pancakemd new --example` show much more, such as a Dutch translation, a component of its own, a blog, a glossary, hotspots, a tour through code and options read from TypeScript
- The documentation has a page with everything PancakeMD can do, working
- `pancakemd dev` says when a page has no mistakes left
- `pancakemd build` shows what it is doing when it takes longer than a moment
- `pancakemd eject --css` and `--script` without a name list the components with styles or a browser script
- The landing page lifts off the docs like a sheet when a reader opens them, and comes back down when they return

### Changed

- In a folder that was not made for PancakeMD, the first heading of a page is its title, and a different `title` in the frontmatter is for search engines
- A page beside a folder with the same name, such as `install.md` and `install/`, leads that group in the sidebar
- In a repository whose README is about pages outside `docs/`, all folders become pages, not only `docs/`
- A site without a first page opens at `home.md`, `introduction.md` or the like when it has one
- A frontmatter value that needs quotes, such as `title: Git: the basics`, is read and gives a warning instead of an error
- Readers of the published site no longer see a dashed line around the content of an unknown component; `pancakemd dev` still shows it
- Markdown in a code block wraps its long lines. `wrap=false` turns that off
- The search window suggests the sections in the order of the header, and the sidebar reaches the footer on short pages
- `pancakemd dev` sends a browser only what changed on its page. Edits of components, styles, the config, the header and the footer show without a reload. On a site of 10,000 pages an edit of a text, a style or a component is on the screen in under 20 ms instead of 65 to 170, a new or renamed page in the sidebar in 65 ms instead of 140 to 170, and a change in the config in 0.05 s instead of 1. It takes half the memory
- `pancakemd dev` takes in files that change together, such as in a rename or a `git checkout`, as one change. It no longer shows a page as missing for a moment when an editor replaces the file
- `pancakemd dev` starts about three times as fast on a small site and twice as fast on one of 10,000 pages
- In `pancakemd dev` the browser keeps styles and scripts until they change, so another page opens about a tenth sooner
- `pancakemd dev` sends only the blocks of a page that changed. On a page with 400 sections an edit shows in about 80 ms instead of half a second, and on one full of code and formulas in about 40 ms instead of 120
- After an edit, `pancakemd dev` no longer makes the search index and all Markdown copies again before it can show a picture. On 10,000 pages that held up everything for half a second, and opening search now takes 0.14 s
- `pancakemd dev` stays fast with a large blog and a large API file. With 3,000 posts a changed sentence in one of them is ready in 6 ms instead of 34, and a saved OpenAPI file of 13 MB in 0.15 s instead of 0.26. Builds make the pages of such a file sooner too
- Pages with a lot of code react faster. The styles of a few components made the browser work out every code block again after any change on the page, which took 40 ms with 40 code blocks and now takes 4
- Pages show their text after one download: styles are in the page (`inlineStyles`), small logos too, and scripts no longer wait for each other. The next page and the selected search result open at once in Chrome.
- `pancakemd preview` compresses files and sends the cache rules of a good host
- `layout: home` has a larger title and headings, and headings stay in view beside their text. A first `sh` block with one command stands beside the buttons. A component of your own with the class `pc-wide` takes the whole width.
- API pages have a new layout: the reference beside a card with the request, in a language that readers pick from a list, and a card with every answer
- **Test request** on each endpoint opens a window to fill in and send the request, or copy it as a curl command. It is on by default now; `api: { console: false }` turns it off.
- The Markdown copies keep what a page shows with its looks: who a block is for, right answers, versions, dates, authors and glossary terms
- Pages and copies name `llms.txt`, and copies of old versions say which version they are
- Large blogs and API descriptions build faster and use less memory, and so do pictures for shared links with `socialImages: true`
- Code is coloured by PancakeMD's own highlighter, with the newest grammars of VS Code and the same colours as there. It is ready at once, where the old one first had to prepare its patterns: a site of 70 pages builds in about half the time, and the first pages of `pancakemd dev` come sooner. Go templates, HEEx, jq, ReScript, Slim and a dozen more languages are new
- Dates and authors from git are kept between builds, and only new commits are read. In a repository with 20,000 commits that takes a third of a second off every build and every start of `pancakemd dev`, and more where git is slower
- The search index and the Markdown copies of pages are made about 15% faster, with a third less work
- Pages are read 15 to 30% faster, most of all pages with much code that repeats, tables of properties, logs or links that lead nowhere
- `pancakemd build` leaves pages, pictures and other files that would come out the same where they are, so a second build of a large site takes less than half the time. The output is the same as that of a first build; `--clean` makes everything again
- Every page has a description for search engines, also API pages and the lists of a blog. `seoDescription` sets another one than the text under the title.
- The first picture of a page loads sooner when it has a `dark` version or stands in a comparison. Pictures get two more sizes, so phones download less.
- Pictures of cards and blog posts come in the size they show, with their shape known in advance
- Fewer parts move while a page loads: the button that wraps long lines, titles of sortable tables, and showcases
- Pages are rendered and written with less work, most of all pages with much code, long texts or lists of fields. The other pages no longer wait for one with TypeScript types, and the page that prints all pages is ready in less than half the time
- Every command starts faster and a build takes about half the time, because the package comes with machine code for each system and with ready-made default styles and scripts. Intel Macs get compiled JavaScript, which is a little slower. `PANCAKEMD_MACHINE_CODE=0` turns the machine code off
- The icons that PancakeMD makes from an SVG logo or `icon.svg` are drawn by its own engine
- Pictures become smaller WebP files about three times as fast, in PancakeMD's own engine. The documentation, with 18 pictures, builds in half the time on a server without a cache. The files are about 4% larger.
- A site with browser scripts of its own keeps the ready-made ones for the rest, so it builds and starts faster
- PancakeMD's own parts went through all criteria of WCAG 2.2, levels A and AA, and the documentation says what is left for you. A table without a title above its first column has row names for screen readers, and the build warns about a video with sound and no `captions`.
- `build` tells how many render workers it used only with `--timings`
- The command line has a new look: the pancake of our logo, results in two columns, a problem with its advice below the line it is about, the folder that a command works on, and long texts that break between words in a narrow terminal
- `pancakemd check` is much shorter: of each kind of problem three are shown with their source, and the others on one line each, below their file
- `pancakemd eject` lists the components in columns
- Installing takes much less: PancakeMD and the parts of Bun that it needs are now one program per system, of about half the size. Every command works as before, and so do the APIs of Bun and Node in your components, except `bun:test` and `node:repl`. To run PancakeMD as JavaScript with `PANCAKEMD_MACHINE_CODE=0`, install Bun yourself
- `sharp` is no longer installed with PancakeMD. The engine now also makes icons from PNG, JPEG and WebP files, and pictures for shared links with other scripts, emoji and drawings. Only photos in the colours of print and damaged files need `npm install sharp`, and a warning names them
- Before the AI in Chrome needs its model, the page says how large the download is, how to remove it and what to use instead. It shows how far the download is, which goes on when the window is closed
- A new error screen in `pancakemd dev`: the message comes first, the code is coloured with a wavy line under the word where it went wrong, several errors are shown one at a time, and "Copy error" takes all of it along. A note says when the error is fixed, and when the dev server has stopped
- The next page opens faster, mostly on a slow phone: Chrome no longer works out the styles and layout of the old page again before it leaves. On a phone it also fetches the pages behind links in the text once they are on the screen, except in long lists and for readers who save data
- A new page for unknown addresses: a large 404, the search field, and the closest pages with their addresses
- Pictures are made smaller in about a third less time for screenshots, and a sixth for photos. The files stay the same
- In Chrome, the next page comes in without loading a new document, so no empty frame shows between two pages. Your scripts from `components/*.client.ts` keep working; one for the whole site can listen to `pancakemd:update` on `document` to hear of the next page. Pages with a script from elsewhere, such as one that counts visits, still load whole, and so does everything after `export default null` in `components/pages.client.ts`

### Removed

- The highlighter giallo, and with it the EUPL-1.2 licence in the engine's packages

### Fixed

- The `link` of a glossary term works from every page, also when it is written from the glossary page, and `pancakemd check` reports a wrong one
- A page that is not translated yet no longer names a feed that does not exist
- After opening another page, the facts for search engines in the page are those of the new page
- Text such as `<script name>` no longer hides the rest of the page
- Embedded pages with a fixed width, and `<pre>` in HTML, stay inside the screen of a phone
- Two pages such as `2-10-changes.md` and `3-10-changes.md` have addresses of their own. The first number was taken for the order
- "Copy page" and "View as Markdown" work on pages made from a `README.md` or `_index.md`. Their address did not exist
- Files with `#`, `?` or `%` in their name have an address that works in the sidebar, such as `/C-sharp/` for `C#.md`
- A tag that is never closed, with a component inside it, no longer stops the build
- A build of thousands of pages with thousands of pictures or other files no longer spends most of its time on finding out which files are used: 57 to 7 seconds for one with 8,000 of each
- A code block that starts in the line of a list item, such as `` - ```js ``, keeps `:::` and other marks inside it as they are
- Photos from a phone stand upright. Their smaller versions lay on their side when the camera only wrote down how it was held
- `pancakemd preview` on Windows shows pages instead of sending the browser from one address to the next, and a build there can replace an output folder that is a link
- Braces behind an underscore in a formula, such as `\prod_{i=1}`, are no longer taken for attributes in a folder that was not made for PancakeMD
- Folders such as `9.x` and `10.x` keep their numbers in the address
- `pancakemd dev` works when the system cannot follow more files, on Windows drives in WSL and on network drives: it then looks for changes by itself. `--poll` does that anywhere else, such as in a container
- `pancakemd dev` shows edits of the text while a component has an error, starts the first component of its kind that you add to an open page, and marks the right heading after an edit
- An edit just after a page opened in `pancakemd dev` shows without a reload
- `pancakemd dev` keeps using the same memory in a long session, also when the config changes often
- `pancakemd dev` shows new names of authors and tags on their own pages at once, and a folder that moves also leaves the languages in which only a part of it is translated
- On touch screens the button that enlarges a diagram stands below the drawing instead of over it
- HTML with a closing tag too many or too few no longer breaks the page around it
- Anchors of headings in Persian and Indian languages are the same as on GitHub when a word has a joiner
- In a folder that was not made for PancakeMD, links to a heading on the same page work when a capital or an accent differs
- In languages that run from the right, arrows point the other way, key combinations keep their order, and tables and code titles line up
- On touch screens the copy button of a code block stands in the middle of its head
- A wide table written in HTML scrolls inside the page instead of sticking out
- SVG pictures keep their place while they load, so the text below does not jump
- A component from a linked folder shares one copy of PancakeMD with the site, also when that folder has a copy of its own
- A picture with a `dark` version works as the picture of a landing page and in a showcase
- `links`, `footer` and `announcement` in the config follow `base`: `/guide/` leads to `/docs/guide/` on a site under `/docs/`
- A table whose second line starts with a colon, such as `:-: | --:`, is a table again
- The picture of an author follows `base`
- Inline code shows `--` and `<!--` as typed, also with a font that has ligatures
- Markup that the W3C validator rejected: small logos, list items with a block in them, diagrams and the request window
- A component that formats the date of today without `Date` no longer keeps the date of the last build
- On screens of 320 pixels and narrower, or with very large text, a short site name stays on one line in the header
- Previews of links open every time in Firefox, not only the first time on a page
- `:::hotspots` works with a screenshot that has another picture for the dark theme
- The preview of a link, and the explanation of a word, open beside it in a part of the page that is drawn larger with `zoom`
- The preview of a link closes when the mouse goes on to a link that has nothing to show
- In a narrow terminal, source lines, lists of places and the bars of `build --sizes` stay on the screen
- A click on a changed page in the output of `pancakemd dev` opens that page, also in a content folder
- Readers who choose the light theme on a dark system no longer see a black screen for a moment while the next page loads
- With a lock file of npm 10, a build server downloaded everything for both kinds of Linux. `pancakemd dev` adds what npm 10 leaves out of `package-lock.json`, and so does `pancakemd doctor --fix`
- The screen no longer goes dark or empty for a moment between two pages

### Security

- Text in Markdown or in an API file can no longer put HTML from elsewhere on the page in its own place, with characters such as `&#2;`
- In a folder that was not made for PancakeMD, files that are links to somewhere outside the repository are not published, and `file=` never shows files of git itself
- A long HTML answer to a test request opens as a file to save, not as a page of your site
- A message that the dev server does not understand no longer stops it

[unreleased]: https://github.com/Marten-Mrfc/pancakemd/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Marten-Mrfc/pancakemd/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/Marten-Mrfc/pancakemd/releases/tag/v0.1.1
[0.1.0]: https://www.npmjs.com/package/pancakemd/v/0.1.0
