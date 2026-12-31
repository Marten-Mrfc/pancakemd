### Install

You need [Node](https://nodejs.org), on Linux (also Alpine), macOS or Windows.

```sh
npx pancakemd new my-docs
cd my-docs
npm install
npm run dev
```

[Get started](https://pancakemd.com/guide/start/) has the next steps. The file below is for a computer that cannot reach npm. It has everything for all systems. Put it in an empty folder, and run there:

```sh
npm init -y
npm install ./pancakemd-VERSION.tgz
npx pancakemd new .
npx pancakemd dev
```

### Known limits

- Options and component names can still change before 1.0.
- It has not been tried on a real iPhone. Of the hosting providers, only GitHub Pages and Cloudflare were tried for real.
- There are no pages for GraphQL or AsyncAPI.

### Licences

PancakeMD has the MIT licence. Its engine contains the grammars that colour code in VS Code, four of which have the MPL-2.0, and Rust packages. `THIRD_PARTY.md` in the package lists everything.
