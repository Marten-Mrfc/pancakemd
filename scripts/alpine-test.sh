set -e
cargo build --release -p pancakemd-node
mkdir -p packages/pancakemd/native /site/content
cp target/release/libpancakemd_node.so packages/pancakemd/native/pancakemd.node
cd packages/pancakemd
npm pack --ignore-scripts --pack-destination /tmp
cd /site
npm init -y
npm install --ignore-scripts /tmp/pancakemd-*.tgz
npx pancakemd doctor || true
echo '# Alpine' > content/index.md
npx pancakemd doctor
npx pancakemd build
grep -q Alpine dist/index.html
