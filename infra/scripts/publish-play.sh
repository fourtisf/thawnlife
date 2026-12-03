#!/usr/bin/env bash
# Publishes the prototype (docs/Thawline.html) as index.html of play.<domain>,
# and the PixiJS web build (apps/game/dist) under /app/ when it exists.
#   sudo infra/scripts/publish-play.sh            (default target /var/www/thawline)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TARGET="${1:-/var/www/thawline}"

mkdir -p "$TARGET/play"
install -m 0644 "$ROOT/docs/Thawline.html" "$TARGET/play/index.html.new"
mv -f "$TARGET/play/index.html.new" "$TARGET/play/index.html"
echo "prototype → $TARGET/play/index.html ($(wc -c < "$TARGET/play/index.html") bytes)"

if [[ -f "$ROOT/apps/game/dist/index.html" ]]; then
  mkdir -p "$TARGET/app"
  rsync -a --delete "$ROOT/apps/game/dist/" "$TARGET/app/"
  echo "web build → $TARGET/app/"
fi
