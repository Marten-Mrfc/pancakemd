# Contributing

PancakeMD is young, so say what you want to change in an [issue](https://github.com/Marten-Mrfc/pancakemd/issues) before you write much code. Security problems go through [SECURITY.md](SECURITY.md) instead.

## Build and test

You need [Bun](https://bun.sh) and [Rust](https://rustup.rs).

```sh
bun install
bun run build:native
cargo test -p pancakemd-core
bun test
bun run test:browser
```

Run `bun run build:native` again after a change in `crates`. [tests/README.md](tests/README.md) says how to add a component with its demo page and tests, and [CONTRACTS.md](CONTRACTS.md) says what every component agrees on, and [AGENTS.md](AGENTS.md) has the layout of the repository and how the code is written.

Run PancakeMD's own documentation with `bun run --cwd docs dev`.

## With a change

- Add what a user notices to `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md)
- Update the page in `docs/` when an option or a component changes
- Run `cargo clippy -- -D warnings` and type-check with `bun x tsc --noEmit -p packages/pancakemd`
- Measure with `bun bench/run.ts 1000 --compare main` when you touch how pages are built

Contributions are under the [MIT licence](LICENSE) of the project.

## Releasing

1. Set the version in `packages/pancakemd/package.json`, run `bun install`, and move what is under `[Unreleased]` in `CHANGELOG.md` to a heading `## [version] - date`.
2. Run `.github/workflows/release.yml` by hand to try it. It builds the engine for Linux (also musl), macOS and Windows, runs the tests, and installs the packed file on each of the three systems. Nothing is published.
3. Push the tag, `v` and the version. The workflow does the same again and makes the release on GitHub, with one file that has the engine for every system in it. Publishing an empty release with that tag on the GitHub website does the same: the workflow adds the file and the notes to it.

npm is a separate choice: run the workflow by hand on the tag, with "Also publish to npm" on. There each engine is a package of its own, `@pancakemd/<system>`, so that an install fetches only one. There is no token: npm trusts `release.yml` in this repository. To try publishing, run it on `main` with a version such as `0.0.2` filled in.

That trust belongs to one package, and npm only gives it to a package that exists. After adding a system to `scripts/targets.ts`, run the workflow without publishing, download its `npm` artifact and run `bun scripts/publish.ts <folder> --trust` once on your own computer. npm drops the trust when the workflow has not published within two days. When the repository or the workflow file gets another name, change it in `scripts/publish.ts` and `package.json`, and replace the trusted publisher in the settings of each package on npm.

A local `packages/pancakemd/native/pancakemd.node`, from `bun run build:native`, goes before the engine of a release.
