#!/usr/bin/env bash
# Create the next numbered version (day1, day2, ...) and point `latest` at it.
# Older day folders are never removed.
set -euo pipefail
cd "$(dirname "$0")"

n=1
while [ -d "day$n" ]; do n=$((n + 1)); done

mkdir -p "day$n"
cp -a latest/index.html latest/src latest/assets latest/README.md \
      latest/package.json latest/package-lock.json "day$n/"
ln -s ../node_modules "day$n/node_modules"
date -u +%Y-%m-%dT%H:%M:%SZ > "day$n/VERSION"

ln -sfn "day$n" latest
echo "created day$n ($(cat "day$n/VERSION")) -> latest"