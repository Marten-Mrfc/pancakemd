---
title: Only for some people
sidebarLabel: Private site
description: Put your docs behind a login, and know what "hidden" does and does not mean.
seoTitle: "Password protect a documentation site | PancakeMD"
seoDescription: "Put documentation behind a login or a password at Cloudflare, Vercel, Netlify, GitHub Pages or your own server, and check that nothing leaks."
keywords: [password, login, private, internal, access, authentication, sso, intranet, protect]
searches: [password, login]
---

A site of plain files cannot ask who somebody is. The host has to do that. Turn it on there **before** the first publish: the search index, `llms.txt` and the Markdown copies hold all of your text too, and the host protects those along with the pages.

## Which host can do it

:::decide[Who may read your docs?]
| Readers | Costs | Take |
|---|---|---|
| People I can name | Free | Cloudflare |
| People I can name | In a plan you have | Cloudflare, or GitHub Pages with Enterprise Cloud |
| Members of my team | Free | Vercel or Cloudflare |
| Members of my team | In a plan you have | GitHub Pages with Enterprise Cloud |
| Everybody with the password | Free | Your own server |
| Everybody with the password | In a plan you have | Netlify or Vercel |
:::

## Where to turn it on

::::tabs{syncKey=host}
:::tab[Cloudflare]
Open the **Access** tab of the Worker and choose **All traffic**. Readers sign in by email address, by email domain or as a member of your account. [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) has to be set up once for your account.
:::
:::tab[Vercel]
Go to **Settings**, **Deployment Protection**, **All Deployments**. Readers sign in with a Vercel account that may open the project, on every plan. A password costs extra. [More at Vercel](https://vercel.com/docs/deployment-protection)
:::
:::tab[Netlify]
Go to **Project configuration**, **General**, **Visitor access**. There is one password for everybody, on a Pro plan. [More at Netlify](https://docs.netlify.com/manage/security/secure-access-to-sites/password-protection/)
:::
:::tab[GitHub Pages]
Go to **Settings**, **Pages**, **GitHub Pages visibility**. This is only for organizations with GitHub Enterprise Cloud. On other plans the site is public, also when the repository is private. [More at GitHub](https://docs.github.com/en/enterprise-cloud@latest/pages/getting-started-with-github-pages/changing-the-visibility-of-your-github-pages-site)
:::
:::tab[Your own server]
Set a password in the settings of the server. In nginx:

```nginx
auth_basic "Docs";
auth_basic_user_file /etc/nginx/docs.htpasswd;
```

:::
::::

Plans change, so check the page of your host. These are from 31 December 2026.

## See that it works

Open `/llms-full.txt` on your site in a private window. You should see a login page, and not your text. Test that address rather than the home page, because it has everything in it.

## What does not protect anything

:::danger[Hidden is not the same as private]
Everybody with the address can read a page with `noindex`, `unlisted` or `searchEngines: false`. Those only keep it out of lists. Text in [`:::only`](../components/audience.md) is in the page for everyone, too.
:::

## Share a page before it is done

`draft: true` keeps a page out of the published site. To show it to a colleague, run `npx pancakemd dev --host` and give them the network address, or publish a second site behind a login.
