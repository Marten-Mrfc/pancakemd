---
title: Updating PancakeMD
sidebarLabel: Updating
description: Get a new version with one command, see what changed for your site, and go back if you have to.
seoTitle: "Update PancakeMD to the newest version"
seoDescription: "Update a PancakeMD site with one command that renames options, merges changes into your copies and shows what is new."
keywords: [upgrade, update, version, release, breaking change, dependabot, renovate, rollback, downgrade]
searches: [update, new version]
---

```sh
npx pancakemd@latest upgrade
```

Run it in the folder of your docs, from any older version. It installs the new one, changes your files where a name changed, and shows what is new since the version you had.

## What it does

<Steps>

1. It stops when you have changes that are not in git yet, so that you can always go back. `--force` goes on anyway.
2. It installs the new version, with the npm, pnpm, Yarn or Bun of your project.
3. It prints what was removed or changed since your old version, and how much is new.
4. It renames what PancakeMD renamed, in your pages, config and styles.
5. It merges changes in the default theme into your [full copies](./components.md#start-from-a-full-copy) of components.
6. It checks the site, and shows only problems that the old version did not have.

</Steps>

Then look at the site with `npx pancakemd dev`, and commit.

## When a copy has a conflict

If you and the new version changed the same line of a component, both stay in the file with the marks of git:

```tsx title="components/Footer.tsx"
<<<<<<<
	<footer class="pc-footer wide">
=======
	<footer class="pc-footer" data-pc-footer>
>>>>>>>
```

Keep what you want, take out the three lines with marks, and you are done. A copy of a component that comes from an [`extends`](./sharing.md) package is not merged. `npx pancakemd eject --diff` shows what is different there.

The best way around conflicts is to have fewer copies. A [`.css` file](./styles.md#one-component) or a [`.before` or `.after` file](./components.md#add-to-a-part-of-the-page) never needs merging.

## Other ways to update

| You want | Run |
|---|---|
| A certain version | `npx pancakemd@latest upgrade --to 0.3.0` |
| To finish an update by Dependabot, Renovate or `npm update` | `npx pancakemd upgrade --from 0.2.0`, with the version you had |
| Only the changes in your copies | `npx pancakemd eject --update` |
| To know whether there is something new | `npx pancakemd doctor` |
| To hear about old copies without an update | `npx pancakemd check --outdated` |

## Go back

Undo the changes in git, and install again:

```sh
git restore .
npm install
```

## What to expect from a new version

PancakeMD follows [semantic versioning](https://semver.org). Until 1.0, a version such as 0.3.0 can rename an option, and `upgrade` does that renaming for you. A version such as 0.2.1 only repairs things.

These names are safe to build on: the options in the [config](../reference/01-config.md) and [frontmatter](../reference/02-frontmatter.md), the [style tokens](../reference/04-tokens.md), and the helpers from `pancakemd/components`. Classes and files inside the theme are not. If your CSS or scripts use one that is gone, [`check`](./checking.md) says so.

All changes are in the [changelog](https://github.com/Marten-Mrfc/pancakemd/blob/main/CHANGELOG.md).
