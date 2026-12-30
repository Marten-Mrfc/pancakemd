#!/bin/sh
# Installs packed files of PancakeMD as a user does, and builds a site: scripts/install-test.sh pancakemd-0.1.0.tgz
set -e
site=$(mktemp -d)
cp "$@" "$site"
mkdir "$site/content"
printf '# Hello\n\n```ts\nconst a = 1;\n```\n' > "$site/content/index.md"
cd "$site"
npm init -y > /dev/null
npm install --ignore-scripts ./*.tgz
test ! -e node_modules/pancakemd/native/pancakemd.node
npx pancakemd doctor | tee doctor.txt
grep -q "as machine code" doctor.txt
npx pancakemd build
grep -q '<h1' dist/index.html
grep -q 'pc-k' dist/index.html
