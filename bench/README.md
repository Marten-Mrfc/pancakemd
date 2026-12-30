# Measurements

The scripts in this folder measure PancakeMD, and a few other tools on the same pages. Every table names the command that made it, so you can run it again. [AGENTS.md](../AGENTS.md#commands) lists the other scripts.

Measured on 4 cores with `bun bench/run.ts 1000 --rounds 5` on 30 December 2026. The pages are copies of the [kitchen sink](../examples/kitchen-sink), which has a page for each component.

| Measure | Result |
|---|---|
| Build of 1,056 pages, from nothing | 0.37 s |
| Dev server ready | 0.09 s |
| Save a page, and the new HTML is there | 6 ms |
| Save a component, and the new HTML is there | 26 ms |
| Save a page on a site of 10,000 pages, and the change is on the screen (`bun bench/dev.ts 10000`) | 16 ms |
| JavaScript on a page with only text, gzipped | 6.8 kB |
| CSS on a page with only text, gzipped | 10.2 kB |

## Next to other tools

[compare/](compare) installs PancakeMD, Docusaurus, Starlight, VitePress, Hugo, MkDocs and Zensical, and gives them the same pages. The [Benchmarks page](https://pancakemd.com/reference/benchmarks/) shows what comes out, how it is measured and what it does not tell you. Every single run is in [results/](results).

```sh
bun run build:native
bun bench/compare/pack.ts      # packs this checkout as a release
bun bench/compare/run.ts       # everything takes most of a day, --help lists the sessions
bun bench/compare/page.ts      # makes the page from the newest results
```

To add a tool, make a folder in [compare/tools](compare/tools) with a `tool.json` and the files of a new site.
