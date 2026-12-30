# Security

## Report a problem

Do not open a public issue for a security problem. Use **Report a vulnerability** on the [Security tab](https://github.com/Marten-Mrfc/pancakemd/security) of the repository, which only the maintainers can read. Say what you did, what happened and which version you used.

## Which versions get fixes

Only the newest release. Before 1.0 there are no fixes for older minor versions.

## What counts

- The dev and preview servers answering someone they should not, or serving a file outside the site
- A build writing or deleting files outside its output folder
- Text from an OpenAPI file that runs as a script or a component on a page
- A published site that runs a script its author did not put there

HTML and components in your own pages, glossary and code comments are trusted on purpose: whoever can write them can run scripts on your site.
