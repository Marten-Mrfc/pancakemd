# PancakeMD

A fast docs framework. A Rust engine parses Markdown, directives and component tags; TSX components render pages in Bun workers.

## Layout

- `crates/core`: parser and site engine (frontmatter, directives, JSX tags, headings, links, sidebar, highlighting, image sizes, git dates, search index, `.md`/`llms.txt`/sitemap export)
- `crates/core/src/reference`: turns OpenAPI files into Markdown pages in memory, and types into `:::fields` lists
- `crates/highlight`: colours code with VS Code's grammars. Their patterns are compiled ahead of time into `grammars.bin`; `src/compile` does that, the rest runs them
- `crates/webp`: libwebp with changes that make it faster; its README says which
- `crates/node`: napi binding that exposes the engine to Bun as `packages/pancakemd/native/pancakemd.node`
- `packages/pancakemd`: the npm package: CLI (`pancakemd dev`, `pancakemd build`, `pancakemd preview`), JSX string runtime, renderer, worker pool, dev server
- `packages/pancakemd/src/cloudflare`: what runs on Cloudflare in front of a site with `cloudflare` in its config: search for agents, MCP, feedback, parts of videos. It can use nothing of Bun or Node. `src/publish/cloudflare.ts` bundles it and writes the settings. Try it with `bunx wrangler dev` in the folder of a built site, such as `docs`, which `docs.yml` publishes this way
- `packages/pancakemd/src/compare`: marks in finished pages what changed since a commit, for `build --compare`
- `packages/pancakemd/theme`: default theme; a component is `Name.tsx` plus optional `Name.css` and `Name.client.ts`, users override each by file name; `styles/` holds the reset, tokens and base layers
- `examples/kitchen-sink`: a page per component with every option and the awkward cases; the browser tests run on it
- `packages/pancakemd/examples`: whole sites that `pancakemd new --example` copies; `scripts/examples.ts` builds them for the documentation
- `packages/pancakemd/section-files`: what `pancakemd add` copies into a site; each page or folder is a section, and `src/commands/sections.ts` says what it is
- `packages/pancakemd/page-kinds`: the outlines of `pancakemd add page`; `src/commands/add-page.ts` says what each is for. Services are in `add-service.ts`: only what PancakeMD cannot do itself, and nothing of them loads with a page
- `docs`: PancakeMD's own documentation, built with PancakeMD; update it when an option or component changes
- `tests`: unit, site and browser tests, and screenshots; `tests/README.md` says how to add a component; `tests/readme-pictures.ts` takes the pictures of the README, `tests/pictures.ts` and `tests/terminal-output.ts` those and the command output in `docs`
- `bench`: generates N pages and times build and dev mode; its README has the results
- `skills/pancakemd`: what `npx skills add` gives a coding assistant, to write PancakeMD pages; change it with the syntax. `tests/site/skill.test.ts` checks its examples
- `scripts`: native copy step and npm platform packages; `.github/workflows/release.yml` makes a GitHub release on `v*` tags, and publishes to npm only when asked

## Contracts

`CONTRACTS.md` has what every part agrees on: components, wrapping, browser code, CSS layers, tokens, motion and budgets. Read it before building a feature.

## Commands

- `bun run build:native`: compile the Rust engine and copy it into the package (required after Rust changes)
- `bun scripts/compile.ts`: put all modules in one file with bytecode in `packages/pancakemd/compiled`, with ready-made default styles and scripts. Packing does it; from the sources nothing uses it. `--remove` takes it away. It also turns the tags in components into text (`scripts/jsx-strings.ts`), which must give the same HTML as `src/jsx-runtime.ts`
- `bun scripts/compile.ts --machine-code packages/pancakemd/compiled`: the same modules as machine code for this system, about a third faster. The file for a release on GitHub has it, made in `release.yml`. `bin/pancakemd.cjs` starts it, and the bytecode is the way back (`src/machine-code.ts`). Both only work in the version of Bun that made them, so `package.json` pins one: change `packageManager` and `optionalDependencies` together
- `bun scripts/compile.ts --program packages/pancakemd/compiled`: the machine code with the parts of Bun that it needs in one file, half the size of Bun. The packages per system on npm have this one. Bun leaves out what the script does not name, so a new API of Bun that sites can use goes in `KEPT` there. It cannot run a JavaScript file, so there is no way back unless Bun is installed too
- `bun scripts/fast-engine.ts`: compile the engine as `release.yml` does for most systems: a first version counts what runs while it builds our own sites, and the compiler arranges the second one after that. Takes three minutes, and large sites build about 5% faster
- `bun scripts/grammars.ts`: compile the grammars again, after a change to them, to `code/theme.json` or to `crates/highlight/src/compile`. It also writes the colours of the editor themes, the licences, and what VS Code's own tokenizer makes of the blocks in `crates/highlight/tests`
- `cargo test -p pancakemd-core`: Rust tests
- `cargo test -p pancakemd-highlight --features compile`: tests of the pattern compiler
- `bun test`: unit and site tests
- `bun run test:browser [name]`: browser tests on the kitchen sink and `docs`, in Chromium
- `PANCAKEMD_COMPILED=1 bun run test:browser`: the browser tests on the bytecode; `PANCAKEMD_COMPILED=machine-code` on the machine code, and `PANCAKEMD_COMPILED=program` on the program, as in the published package
- `bun run test:engines [name]`: what a reader operates, in Firefox and WebKit
- `bun run shots [name]`: screenshots in `tests/.shots`
- `bun tests/upgrade-rehearsal.ts`: the whole way from 0.1.1 on npm to this code, with changed components, and on to a next version. Needs npm and internet. `platforms.yml` runs it on Windows and macOS
- `bun x tsc --noEmit -p packages/pancakemd && bun x tsc --noEmit -p tests`: type-check
- `bun bench/run.ts 1000`: benchmark on copies of the kitchen sink pages
- `bun bench/run.ts 1000 --compare main`: the same on this version and `main` by turns, with the difference and the budgets
- `bun bench/dev.ts [pages] [--against <other checkout>]`: what a writer waits for in `pancakemd dev`, from saving to the change on the screen
- `bun bench/reader.ts <build folder> [routes] [--rounds n]`: what a reader waits for on a slow phone, page by page
- `bun bench/compare/pack.ts`, then `bun bench/compare/run.ts [session ...]` and `bun bench/compare/page.ts`: PancakeMD next to seven other tools, and the Benchmarks page of the docs made from the runs in `bench/results`. Everything takes most of a day, `--help` lists the sessions. A tool is a folder in `bench/compare/tools`. The benchmarks start PancakeMD as an installed package does (`bench/program.ts`): Node, then the machine code
- `bun bench/turns.ts <site> "a=<command>" "b=<command>"`: any two commands on one site by turns, with processor time and memory, also for a second build (`--again`)
- `bun bench/profile.ts <site> "<command>"`: where the processor time of a build goes, with the engine, Bun and the kernel in one view. Linux only, needs `perf`

## How a page flows

1. Rust pre-pass turns `:::name` fences into `<pc-dir n="i">` marker lines so pulldown-cmark keeps them as HTML blocks
2. pulldown-cmark parses; capitalised tags and markers become component slots, the rest becomes HTML
3. Each fragment is HTML with `U+E000` placeholders plus a `slots` list, serialised to JSON
4. A Bun worker splits the HTML on placeholders and calls the matching TSX component for each slot
5. In a build the page writer (`crates/core/src/page_file.rs`) adds the scripts, styles and sidebar on another thread and writes the file. Code blocks stay with it: components get a short mark for them, see `Html` in `src/jsx-runtime.ts`

## Conventions

- Rust: 4 spaces, 120 char lines, guard clauses, no inline comments, `cargo clippy -- -D warnings` clean
- TypeScript: tabs, double quotes, no relative-parent imports inside `src`, flat code with early returns
- What is the same on every page goes through `once(name, () => …)` in the theme: it is made once, and a page in the render workers only has a short mark for it. Characters above U+00FF in the frame of a page make every page slower to copy, so those belong in there too
- Theme components never import each other: use `pancakemd/components`, so the user's override is found
- Names in `src/public-helpers.ts` are a promise to users: keep them and their types; other theme helpers may change
- Theme CSS has no `@layer` (the build adds it) and no `!important`, which would beat the user's styles
- In `packages/pancakemd/src`, find files with `PACKAGE` or `CODE` from `package-dir.ts`, not `import.meta`: the published code is one bundle
- Modules that `src/worker.ts` loads stay few and small, because every component edit starts a new worker
- A new name for an option, frontmatter field, component, token or class goes in `src/renames.ts`, so that `check --fix` and `upgrade` change it in the sites of users. Something that goes away goes there too, with advice
- `CHANGELOG.md` follows Keep a Changelog: add what a user notices under `[Unreleased]`, in Added, Changed, Deprecated, Removed, Fixed or Security
- `docs/content/reference/05-standards.md` names the standards PancakeMD follows; keep it true
- Performance is a feature: measure with the bench before and after any change to the hot path
