# Tests

| Command, from the repository root | What it does |
|---|---|
| `bun test` | Unit tests, and tests that build or serve a small temporary site |
| `bun run test:browser` | Builds the kitchen sink and `docs/` and tests them in Chromium |
| `bun run test:engines` | The tests of what a reader operates, in Firefox and WebKit; `bunx playwright install firefox webkit` in this folder gets the two browsers. GitHub runs them once a week, in a workflow of their own |
| `bun run test:browser tabs` | Only the browser test files with `tabs` in the name; `pages` is the kitchen sink, `docs` is PancakeMD's own site |
| `bun run test:browser -g /blocks/tabs/` | Every check of one page |
| `bun run shots tabs` | Pictures of matching pages in `tests/.shots`: 320, 768 and 1280 px, light and dark |
| `bun run shots --docs` | The same for `docs/` |
| `bun tests/soak.ts [steps] [seed]` | Random edits in one long session of `pancakemd dev`, each compared with a server that starts then and with a new tab. Run it after a change to `src/dev` or `src/client`, with a few seeds |
| `bun tests/pictures.ts [name ...]` | Takes the pictures in `docs/content/images` again, after `docs` and the examples are built: the example sites, and the features in the guide |
| `bun tests/terminal-output.ts` | Runs the commands whose output the documentation shows, and writes `docs/content/_terminal` again. Run it after a change to what a command prints |

Build the engine first with `bun run build:native`.

## Adding a component

1. Add a page to `examples/kitchen-sink/content/<area>/`: normal use, then `## Options`, then `## Awkward cases`. Nothing has to be registered. The page is checked for a correct structure, no sideways scrolling at three widths, an accessibility scan in both themes, a visible focus on every Tab stop with nothing over it, the text spacing of WCAG, layout shift, readable text without JavaScript, and no browser errors.
2. If the reader can operate it, add `tests/browser/<component>.e2e.ts` with mouse, keyboard and reduced motion. Import `test` from `../support/test`, so browser errors fail the test.
3. For the logic, add `tests/unit/<name>.test.ts`. For options and output, use the `testSite()` helper in `tests/site/`:

```ts
const project = testSite({ "content/index.md": ":::note\nBody.\n:::\n" });
await project.build();
expect(project.out("index.html")).toContain("Body.");
```

An accessibility scan finds only part of the problems. Walk through the page with the keyboard yourself as well. On Linux, `tests/listen.sh` prints what the screen reader Orca says after each key; the top of the file says how to use it. A message for screen readers goes through `announce()`. `browser/wcag.e2e.ts` holds what the scan cannot see, with the number of the WCAG criterion in the name of each test.

## Known problems

`known-problems.ts` lists checks that fail today, each with where it will be fixed. They are reported but do not fail the run. When you fix one, the run says so; delete its line. Do not add a line to get a new feature in.

If a machine already has Chromium for the Playwright version in `tests/package.json`, nothing needs to be downloaded. Otherwise run `bunx playwright install chromium` in `tests/`.

## What a page loads

A page loads the script and styles of a component only when its HTML has the component. `packages/pancakemd/src/page-files.ts` finds the text to look for: the first `.pc-…` in `Name.css`, and the selector of `behavior()` in `Name.client.ts`. Styles under 1 kB stay in the shared stylesheet. So start every rule from the component's own class. `tests/site/page-files.test.ts` fails when a rule could be missed.
