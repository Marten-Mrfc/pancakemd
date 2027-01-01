---
title: Versions
description: Publish the docs of older releases from a git tag or branch.
seoTitle: "Versioned docs from Git tags | PancakeMD"
seoDescription: "Publish the documentation of older releases from a Git tag or branch. There are no copies of old pages to keep in your repository."
keywords: [versioning, releases, git tag, branch, archive, next]
---

Your content folder is the current version. Older ones come from a git tag or branch, so you never copy a page:

```ts title="pancakemd.config.ts"
export default defineConfig({
	versions: [
		{ label: "2.0" },
		{ label: "1.0", ref: "v1.0.3" },
	],
});
```

| Version | Content | Address |
|---|---|---|
| 2.0 | `content/` | `/guide/install/` |
| 1.0 | `content/` as it was at the tag `v1.0.3` | `/1.0/guide/install/` |

The header gets a list of versions. It opens the same page in the other version, or the home page when that page does not exist there.

![An old page with a line that links to the current version, and the list of versions open](../images/feature-versions.png){frame dark=../images/feature-versions-dark.png}

Old versions have today's theme and components. Only their text, images and [values](./reuse.md#values) come from git.

## Do you need versions?

Most projects do not. Every version you publish is one more place where a reader can land on old advice. If one page differs, say so on that page: :since[2.4] is `:since[2.4]`. Add versions when people really have to stay on the old one.

## What readers see

- An old version says so above every page, with a link to the same page in the current version.
- Each version has its own sidebar and search, so results never mix.
- Search engines are sent to the current page when there is one.

## Common cases

::::tabs
:::tab[Docs for the next release]
A version above the current one is not released yet, and its pages say that. Here `main` has what users have now, and `next` what is coming:

```ts
versions: [
	{ label: "3.0", ref: "next" },
	{ label: "2.0" },
	{ label: "1.0", ref: "v1.0.3" },
]
```

:::
:::tab[Correct an old version]
A tag never changes. Use a branch for a version you still correct:

```ts
{ label: "1.0", ref: "docs-1.x" }
```

Commit to that branch and build again.

:::
:::tab[From before PancakeMD]
Link to the old site:

```ts
{ label: "0.9", href: "https://v0.example.com/" }
```

:::
::::

## Publish with GitHub Actions

`actions/checkout` fetches only the newest commit. Ask for all of them, or the build cannot find your tags:

```yaml
- uses: actions/checkout@v6
  with:
    fetch-depth: 0
```

## Options for a version

A text such as `"v1.0"` is short for `{ label: "1.0", ref: "v1.0" }`.

::options{from="../../../packages/pancakemd/src/types.ts#VersionConfig"}

Versions and [languages](./languages.md) work together: Dutch pages of 1.0 are at `/1.0/nl/`, when that version had them.
