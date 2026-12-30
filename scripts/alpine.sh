#!/bin/sh
# Runs a command in Alpine Linux with Rust and Node, in this repository: scripts/alpine.sh "cargo build --release"
set -e
cd "$(dirname "$0")/.."
docker run --rm -v "$PWD:/repo" -w /repo -e CI rust:1-alpine sh -c "
apk add --no-cache musl-dev gcc g++ make git nodejs npm bash libstdc++ libgcc > /dev/null
git config --global --add safe.directory '*'
$1"
