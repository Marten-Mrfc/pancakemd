# Third-party work in the highlighter

`grammars.bin` holds TextMate grammars from the npm package [tm-grammars](https://github.com/shikijs/textmate-grammars-themes), compiled to instructions. The grammars of Ada, gnuplot, nginx, Org and V are PancakeMD's own. The colours in `crates/core/src/code/themes.json` come from the editor themes in [tm-themes](https://github.com/shikijs/textmate-grammars-themes), which lists the source and licence of each one.

`src/tokens.rs` takes the same steps as [vscode-textmate](https://github.com/microsoft/vscode-textmate), which has the MIT licence: Copyright (c) Microsoft Corporation.

This file is written by `bun scripts/grammars.ts`.

## Licence of tm-grammars
