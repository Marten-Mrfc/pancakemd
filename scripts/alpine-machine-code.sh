set -e
npm install --prefix /bun --ignore-scripts --no-save "@oven/bun-linux-$(uname -m | sed s/x86_64/x64/)-musl@$(node -p "require('./package.json').packageManager.split('@')[1]")" > /dev/null
bun=$(ls /bun/node_modules/@oven/bun-linux-*-musl/bin/bun)
$bun scripts/compile.ts --machine-code "artifacts/$NAME"
$bun scripts/compile.ts --program "artifacts/$NAME"
