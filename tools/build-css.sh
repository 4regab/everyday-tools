#!/bin/sh
# Rebuild assets/styles.css. Needs the Tailwind standalone program at .bin/tailwindcss
# (download "tailwindcss-linux-x64" v3.4.17 from the Tailwind GitHub releases).
cd "$(dirname "$0")/.." && ./.bin/tailwindcss -c tailwind.config.js -i assets/input.css -o assets/styles.css --minify
