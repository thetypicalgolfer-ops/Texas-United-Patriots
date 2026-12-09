#!/usr/bin/env bash
# Rebuild /tup.css, the site's one stylesheet (replaced the in-browser cdn.tailwindcss.com script, 2026-12-09, for speed).
# Run it after adding Tailwind classes that no page used before. Tools live outside the repo in ~/.cache/tup-tailwind.
set -euo pipefail
cd "$(dirname "$0")/.."
T="$HOME/.cache/tup-tailwind"
if [ ! -x "$T/node_modules/.bin/tailwindcss" ]; then
  mkdir -p "$T" && (cd "$T" && npm init -y >/dev/null && npm install --silent tailwindcss@3.4.19 @tailwindcss/forms@0.5 @tailwindcss/container-queries@0.1)
fi
NODE_PATH="$T/node_modules" "$T/node_modules/.bin/tailwindcss" -c _drafts/tailwind.config.js -i _drafts/tailwind.in.css -o tup.css --minify
