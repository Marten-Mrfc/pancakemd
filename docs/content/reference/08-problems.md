---
title: Problems
description: What each problem from `check`, `build` and `dev` means, and what to do about it.
keywords: [errors, warnings, codes]
---

Each problem has a code, such as `link/missing-page`. In a terminal that knows links, a click on the code opens its part of this page.

[`pancakemd check --fix`](./03-commands.md#repairs) repairs what has one clear answer. `pancakemd check --skip image/no-alt,heading` leaves out what you do not mind. An error stops `build`. A warning does so only with `--strict`.

## link

| Code | What it means | What to do |
|---|---|---|
| `link/missing-page` | The link leads to a page that does not exist | Correct the path. It starts at the page itself, or at the content folder after a `/` |
| `link/missing-anchor` | The page exists, but has no heading with that name | Correct the part after the `#` |
| `link/missing-file` | A picture or download does not exist | Correct the path, or add the file |
| `link/draft` | The link leads to a page with `draft: true`, which is not published | Publish that page, or remove the link |
| `link/no-text` | There is nothing between the brackets of the link | Write where it leads |
| `link/script` | The link starts with `javascript:` | Use a [component with a script](../guide/07-scripts.md) |
| `link/external` | Another website did not answer, or said that the page is gone. Only with `check --external` | Open the link yourself, then change or remove it |

## image

| Code | What it means | What to do |
|---|---|---|
| `image/no-alt` | A picture has no text for people who cannot see it | Say what it shows between the brackets |
| `image/variant` | No smaller copies could be made of a picture | Readers get the original. Save it as PNG, as JPEG in RGB or as WebP |
| `image/social` | No pictures could be made for shared links | See the reason in the message |

## heading

| Code | What it means | What to do |
|---|---|---|
| `heading/skipped-level` | A heading is more than one level below the one before it | Use one `#` more than the heading above, not two |
| `heading/duplicate-id` | Two headings have the same address | Give one of them another `{#name}` |

## page

| Code | What it means | What to do |
|---|---|---|
| `page/same-title` | Two pages in one folder have the same title | Give each a title that tells them apart |
| `page/code-changed` | The page shows code from a file that changed after the page. Only with `check --outdated` | Read the text around the code. Change it, or write `reviewed` with the day in the frontmatter |

## route

| Code | What it means | What to do |
|---|---|---|
| `route/duplicate` | Two files make a page at the same address | Rename one of them |

## redirect

| Code | What it means | What to do |
|---|---|---|
| `redirect/ignored` | An old address in `redirects` or `redirectFrom` cannot be used | See the reason in the message |

## frontmatter

| Code | What it means | What to do |
|---|---|---|
| `frontmatter/unknown` | A field does not exist | Correct its name, with the [list of fields](./02-frontmatter.md) |
| `frontmatter/type` | A field has the wrong kind of value | Write the kind that the message asks for |
| `frontmatter/quotes` | A value has characters with a meaning in YAML, such as a colon | Put the value between quotes |
| `frontmatter/invalid` | The fields cannot be read | Write one field per line, such as `title: My page` |
| `frontmatter/unclosed` | The second line with `---` is missing | Add it after the last field |

## component

| Code | What it means | What to do |
|---|---|---|
| `component/unknown` | There is no component with this name | Correct the name, or add the file to `components/` |
| `component/usage` | A component misses something, or got an option it does not know | See the message, and the page of the [component](../components/index.md) |
| `component/unclosed` | A tag such as `<Tabs>` is never closed | Add `</Tabs>` |
| `component/stray-close` | A closing tag has no opening tag | Remove it, or add the opening tag |
| `component/expression` | An option between braces is more than a plain value | Write a text, number, list or object |
| `component/too-deep` | Blocks are nested too many levels deep | Take some of them apart |
| `component/failed` | Your component threw an error on this page | The place in the message is in your component |
| `component/broken` | The file of a component could not be loaded | Repair the error in the message |
| `component/no-export` | The file of a component has no component | Add an `export default function` |
| `component/outdated-copy` | The default changed since you made this full copy. Only with `check --outdated` | Run `pancakemd eject --update` |
| `component/no-slot` | This part of the layout has no place before or after it | [Wrap the part](../guide/06-components.md) instead |
| `component/layout-part` | A part of the layout, such as `Header`, is used in a page | Use a component for content |

## directive

| Code | What it means | What to do |
|---|---|---|
| `directive/unknown` | There is no directive with this name | Correct the name, or add a component with it |
| `directive/unclosed` | A block such as `:::tip` is never closed | Add `:::` on a line of its own |
| `directive/stray-close` | A `:::` has nothing to close | Remove it. A block around another block needs more colons |

## code

| Code | What it means | What to do |
|---|---|---|
| `code/unknown-language` | No colours for this language | Correct the name after the three backticks |
| `code/unknown-option` | A [code block](../components/code-blocks.md) has no such option | Correct the name |
| `code/bad-range` | Lines are not written as `{4}` or `{4-6}` | Correct the numbers |
| `code/bad-number` | `startLine` has no number | Write `startLine=10` |
| `code/bad-pattern` | A pattern between slashes is not valid | Correct the pattern |
| `code/missing-line` | The block has fewer lines than the option names | Correct the numbers |
| `code/missing-text` | The text to mark is not in the block | Correct the text |
| `code/overlap` | Two folds have lines in common | Change one of them |
| `code/unclosed` | The code block is never closed | Add three backticks on a line of their own |
| `code/missing-file` | The file to show code from does not exist | Correct the path |
| `code/missing-region` | The file has no region with that name | Correct the name |
| `code/failed` | Code with `run` stopped with a mistake, or cannot run here. Only with `pancakemd test` | See the reason in the message |
| `code/output` | Code gives something else than the page shows. Only with `pancakemd test` | Correct the page, or run `pancakemd test --update` |
| `code/undocumented` | Your code exports a name that no page mentions. Only with `check --coverage` | Explain it, or write `@internal` in the comment above it |
| `code/types` | Types on hover do not work for this block | See the reason in the message |

## include

| Code | What it means | What to do |
|---|---|---|
| `include/missing` | The page to insert does not exist | Correct the path |
| `include/missing-section` | The page has no heading with that name | Correct the part after the `#` |
| `include/loop` | A page inserts itself, maybe through another page | Remove one of the two |
| `include/block` | An include has content between its lines | Write it with two colons: `::include{file="./example.md"}` |

## math

| Code | What it means | What to do |
|---|---|---|
| `math/broken` | A [formula](../components/math.md) cannot be read | Correct what the message names |

## footnote

| Code | What it means | What to do |
|---|---|---|
| `footnote/unused` | No text refers to the footnote | Add `[^name]` to the text, or remove the note |

## html

| Code | What it means | What to do |
|---|---|---|
| `html/unclosed-comment` | A comment hides the rest of the page | Add `-->` |

## glossary

| Code | What it means | What to do |
|---|---|---|
| `glossary/unknown` | `:term` has a word that is not in the [glossary](../components/glossary.md) | Correct the word, or add a page for it |
| `glossary/missing` | `:term` is used, but there is no glossary | Add a page per term to `content/glossary/` |
| `glossary/duplicate` | Two terms have the same name | Remove the name from one of them |

## styles

| Code | What it means | What to do |
|---|---|---|
| `styles/unknown-name` | Your CSS or script uses a token, class or attribute of the theme that does not exist, so it does nothing | Correct the name, with the [list of tokens](./04-tokens.md) |

## variable

| Code | What it means | What to do |
|---|---|---|
| `variable/unknown` | `:var` has a name that is not in the file with variables | Correct the name, or add the variable |

## variables

| Code | What it means | What to do |
|---|---|---|
| `variables/unused` | No page uses this variable | Remove it |
| `variables/broken` | The file with variables cannot be read | Repair the error in the message |

## config

| Code | What it means | What to do |
|---|---|---|
| `config/broken` | The config cannot be read | Repair the error in the message. `dev` goes on with the config from before |
| `config/unknown-option` | An option does not exist | Correct its name, with the [list of options](./01-config.md) |
| `config/wrong-type` | An option has the wrong kind of value | Write the kind that the message asks for |
| `config/wrong-value` | An option has a value that cannot be used | See the message |
| `config/missing-path` | A file or folder in the config does not exist | Correct the path |
| `config/missing-name`, `config/unknown-name` | A part of an option misses a name, or has one that does not exist | Correct the name |
| `config/package-option` | A [shared package](../guide/16-sharing.md) sets an option that only a site can set | Move it to the config of the site |
| `config/no-translation` | A language has no folder with pages | Add the folder, or remove the language |
| `config/cloudflare-domain` | `cloudflare.domain` is on, and there is no `site` | Add the address of the site |
| `config/version-path` | Two versions have the same address | Give one another `path` |
| `config/print-page` | The page with everything on it cannot be made | See the reason in the message |

## version

| Code | What it means | What to do |
|---|---|---|
| `version/missing` | The branch or tag of an older [version](../guide/14-versions.md) was not found | Correct its name, or fetch the whole git history |

## translation

Only with [`check --outdated`](./03-commands.md#what-fell-behind).

| Code | What it means | What to do |
|---|---|---|
| `translation/missing` | A language does not have this page | Translate the file into the folder of that language |
| `translation/outdated` | The original changed after the translation | Bring the translation up to date, or write `reviewed` with the day in its frontmatter |

## nav

| Code | What it means | What to do |
|---|---|---|
| `nav/missing-page` | `nav` names a page that does not exist | Correct the name |
| `nav/twice` | `nav` names a page twice | Remove one of them |
| `nav/sections` | `nav` is one list, but each folder of this site has its own sidebar | Write a list for each folder |
| `nav/unknown-section` | `nav` names a folder that does not exist | Correct the name |

## data

| Code | What it means | What to do |
|---|---|---|
| `data/broken` | A file in the `data` folder cannot be read | Repair the error in the message |
| `data/duplicate` | Two files in the `data` folder have the same name | Rename one of them |

## asset

| Code | What it means | What to do |
|---|---|---|
| `asset/large` | A file is slow to download for readers | Make it smaller |
| `asset/same-address` | A file has the same address as another one, and is not published | Rename it |

## options

These are about `::options`, which lists [fields from code or help texts](../components/fields.md).

| Code | What it means | What to do |
|---|---|---|
| `options/missing-file` | The file does not exist | Correct the path |
| `options/missing-type` | The file has no type or part with that name | Correct the part after the `#` |
| `options/no-name` | The file has several types | Name one after a `#` |
| `options/unknown-field` | A field in `only` does not exist | Correct the name |
| `options/empty` | There is nothing to list | Name another type or file |
| `options/invalid` | The file cannot be read | Repair the error in the message |

## openapi

These are about the file that [API pages](../guide/12-api.md) are made from.

| Code | What it means | What to do |
|---|---|---|
| `openapi/missing-file` | Another file it refers to cannot be read | Correct the path |
| `openapi/invalid` | The file is not valid JSON or YAML | Repair the error in the message |
| `openapi/version` | The format is too old or too new | Convert the file to OpenAPI 3 |
| `openapi/empty` | It describes no requests | Add `paths` |
| `openapi/missing-reference` | A `$ref` leads nowhere | Correct the reference |
| `openapi/reference-loop` | A `$ref` only leads back to itself | Remove the loop |
| `openapi/remote-reference` | A `$ref` leads to another website | Download that file and refer to the copy |
| `openapi/missing-scheme` | A way to sign in is used, but not described | Add it to `securitySchemes` |

## render

| Code | What it means | What to do |
|---|---|---|
| `render/failed` | A page could not be made | See the reason in the message |

## dev

| Code | What it means | What to do |
|---|---|---|
| `dev/limit` | The system cannot tell about changes in so many files, so `dev` looks for them now and then | Run the command in the message |
| `dev/drive` | This drive does not tell about every change, so `dev` looks for them now and then | Put the site on a drive of the computer itself |
| `dev/failed` | A change could not be handled | Press :kbd[r] in the terminal to start again |

## writing

Only with `check --writing`.

| Code | What it means | What to do |
|---|---|---|
| `writing/word` | The text has a word that `writing.words` in the config avoids | Write the other word, or run `pancakemd check --writing --fix` |
| `writing/twice` | A word stands there twice | Take one away |
| `writing/long-sentence` | A sentence has more than 35 words, or more than `writing.sentence` in the config | Make two sentences of it |
