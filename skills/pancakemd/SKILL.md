---
name: pancakemd
description: Write and change documentation made with PancakeMD, a docs framework for Markdown. Use it in a project that has `pancakemd` in its package.json or a `pancakemd.config` file, or when somebody wants a documentation site from a folder of Markdown.
license: MIT
---

# Writing with PancakeMD

PancakeMD turns a folder of Markdown into a documentation site. Most of what you write is plain Markdown. This is what differs, and what goes wrong most often.

## How to work

1. Read `pancakemd.config.ts` or `pancakemd.config.json` if there is one, and two or three pages near the one you change. Follow their tone and the components they use.
2. Write.
3. Run `npx pancakemd check`. It names the file and line of every broken link, wrong option and unclosed block, and `npx pancakemd check --fix` repairs what has one clear answer. Go on until there are no problems. `npx pancakemd check --writing` also finds sentences that are too long and words that this site avoids.
4. Put `run` behind the language of an example that can run, such as ` ```js run `, with what it prints in `:::output` below it. `npx pancakemd test` runs these and tells where the page is wrong.

`npx pancakemd search "put it online"` shows what readers find for some words, with the file of each page. Use it to find the page to change, and to see whether a new page comes up. Words that readers use and the page does not go in `keywords` in its frontmatter.

`npx pancakemd dev` shows the site at http://localhost:4321, and `npx pancakemd build` writes it to `dist/`. Never change files in `dist/`.

To give a page another name or folder, run `npx pancakemd move guide/setup.md guide/install.md`. It repairs every link and keeps the old address working.

There is no site yet? `npx pancakemd new my-docs` makes one. `npx pancakemd add blog` adds a section to it, also `changelog`, `api`, `tutorial`, `faq`, `troubleshooting`, `glossary`, `roadmap` and `errors`. `npx pancakemd add page guide/backup --kind how-to` starts a page with an outline; the other kinds are `tutorial`, `reference`, `explanation`, `troubleshooting`, `post` and `blank`. `npx pancakemd add language nl` adds a language. In a project with a `docs` folder, `npx pancakemd dev` works at once.

## Pages

- Every `.md` or `.mdx` file in `content/` is a page. `content/guide/01-install.md` is published at `/guide/install/`: the number only sets the order.
- A folder is a group in the sidebar, and its `index.md` is the page of that group. The sidebar makes itself, unless the config has `nav`. Then a new page has to be added there.
- A file that starts with `_` is not a page. Use it for text that several pages include.
- Files in `content/public/` go to the root of the site as they are.

Start a page with frontmatter. The title is shown above the page, so do not repeat it as a `#` heading, and start at `##`:

```md
---
title: Install
description: Get the program on your computer.
---

## Requirements

You need Node 22 or newer.
```

`description` is one sentence. It shows below the title, in search results and in `llms.txt`.

Put a value with a colon in quotes, as in YAML: `title: "Docker: first steps"`.

## Links and pictures

- Link to the file and not to the address: `[Install](./01-install.md#requirements)`. `check` finds a link that is broken.
- Pictures stand next to the page or in a folder: `![What the picture shows](../images/panel.png)`. Always write the text for people who cannot see it. `{dark=../images/panel-dark.png}` after it gives the dark theme its own picture.

## Blocks

A block starts with three colons and a name, and ends with three colons. `[ ]` holds its title and `{ }` its options:

```md
:::warning[Before you upgrade]
Make a copy of the database.
:::
```

**The outer block needs more colons than the block inside it.** This is the most common mistake:

```md
::::details[More about ports]
:::tip
Any free port works.
:::
::::
```

A few blocks are tags, without an import. Leave an empty line after the opening tag and before the closing one when there is more than one line inside:

```md
<Tabs syncKey="os">
<Tab label="macOS">Drag the app to Applications.</Tab>
<Tab label="Windows">Run the installer.</Tab>
</Tabs>

<Steps>

1. Download the archive.
2. Start it with :cmd[./app start].

   ```sh
   ./app start --port 8080
   ```

</Steps>
```

Values in a tag are text or a plain value such as `{400}` or `{["a", "b"]}`. There is no `import`, no `export` and no code between braces.

## Which one to use

Use plain text and lists first. A component is for what they cannot do.

| For | Write |
|---|---|
| A remark | `:::note`, `:::info`, `:::tip`, `:::success`, `:::warning`, `:::danger`. GitHub's `> [!NOTE]` works too |
| Text that few readers need | `:::details[Title]` |
| One of several variants, such as a system | `<Tabs>`, with `syncKey` to switch all groups together |
| A procedure in order | `<Steps>` around a numbered list |
| The same code in several languages | `:::code-group` around the code blocks |
| Code in HTML, CSS or JavaScript to try out | `:::playground[Name]` around the code blocks |
| Code that is in the repository | A code block with `file="../../examples/cart.ts#discount"`, so that it stays right |
| An example that prints something | `js run` behind the backticks, and what it prints in `:::output` below it. `npx pancakemd test` compares them |
| A name or address of the reader in commands | `:::try[Your server]` with a list of the texts to replace |
| Options, parameters or fields | `:::fields`, or `::options{from="../src/config.ts#Config"}` to read them from the code |
| Links to other pages | `:::cards` around a list of links |
| A comparison | A table. With `:::table{compare}` around it, `yes`, `no` and `partly` become marks |
| Numbers | `:::chart` around a table, with `{type=line}` for values over time |
| Folders and files | `:::files` around a nested list |
| Keys and commands in a sentence | `:kbd[Ctrl+K]` and `:cmd[git pull]` |
| A drawing | A `mermaid` code block. It needs `npm install -D @mermanjs/node` |
| Text that several pages have | `::include{file="./_shared/setup.md"}` |

Examples of the ones with a form of their own:

````md
:::fields
- `to` string, required: Address to send the message to.
- `priority` string, default `normal`: One of `low`, `normal` and `high`.
:::

:::cards
- [Requirements](#requirements) — What you need before you start.
:::

:::code-group
```sh title="npm"
npm install lantern
```

```sh title="bun"
bun add lantern
```
:::

:::files
- my-docs/
  - content/
    - index.md The home page
  - package.json
:::

:::chart[Requests per day]
| Day | Requests |
|---|---|
| Monday | 1,204 |
| Tuesday | 2,890 |
:::
````

There are more, such as quizzes, code tours, hotspots on a picture and a changelog. Read https://pancakemd.com/components/index.md before you invent something with HTML.

## Code blocks

Options stand after the language. Lines count from 1:

````md
```ts title="src/cart.ts" {2} ins={3}
const cart = open();
const total = cart.total();
cart.close();
```
````

| Option | What it does |
|---|---|
| `title="cart.ts"` | Name above the code |
| `{2,4-6}` | Marks lines |
| `{"Step 1":3-5}` | Marks lines, with a label |
| `ins={4}` `del={3}` | Shows lines as added or removed |
| `file="../src/cart.ts#L1-L9"` | Takes the code from a file, so that it stays right |

Prefer `file=` over copying code from the project. A part with a name goes between `// #region name` and `// #endregion`, and then `file="../src/cart.ts#name"` shows it.

In a block with commands and their output, put `$ ` before the commands. The copy button then takes only those.

## Look and layout

- Change colours in a CSS file in `components/`, such as `components/brand.css`: `:root { --pc-accent: #0a7d5c; }`.
- `npx pancakemd eject` lists the parts of the page. `npx pancakemd eject Footer` starts a file that changes one of them. Do not copy or change files in `node_modules`.
- Your own component is `components/PriceTable.tsx`. It works on every page as `<PriceTable />`. It becomes HTML during the build, so React hooks do not work.

## Look things up

Every page of the PancakeMD documentation is also Markdown. Read the page you need instead of guessing the name of an option:

- https://pancakemd.com/llms.txt lists all pages
- https://pancakemd.com/reference/config.md has the options of the config
- https://pancakemd.com/reference/frontmatter.md has the fields of a page
- https://pancakemd.com/reference/problems.md explains what `check` reports

`npx -y pancakemd mcp https://pancakemd.com` is an MCP server that searches these pages.
