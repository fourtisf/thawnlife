#!/usr/bin/env bash
# Publishes the prototype (docs/Thawline.html) as index.html of play.<domain>,
# the PixiJS web build (apps/game/dist) under /app/ when it exists, and the legal and support
# pages (infra/www/legal) under /legal/ once LEGAL_* is set in .env (see docs/COMPLIANCE.md).
#   sudo infra/scripts/publish-play.sh            (default target /var/www/thawline)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TARGET="${1:-/var/www/thawline}"
if [[ -f "$ROOT/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT/.env"
  set +a
fi

mkdir -p "$TARGET/play"
install -m 0644 "$ROOT/docs/Thawline.html" "$TARGET/play/index.html.new"
mv -f "$TARGET/play/index.html.new" "$TARGET/play/index.html"
echo "prototype → $TARGET/play/index.html ($(wc -c < "$TARGET/play/index.html") bytes)"

if [[ -f "$ROOT/apps/game/dist/index.html" ]]; then
  mkdir -p "$TARGET/app"
  rsync -a --delete "$ROOT/apps/game/dist/" "$TARGET/app/"
  echo "web build → $TARGET/app/"
fi

# Legal and support pages: the store listings and the game link to them, so they must be complete.
html() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g' -e 's/"/\&quot;/g'; }
sedv() { printf '%s' "$1" | sed -e 's/[\/&|]/\\&/g'; }
if [[ -n "${LEGAL_EMAIL:-}" ]]; then
  : "${LEGAL_COMPANY:?set LEGAL_COMPANY in .env}" "${LEGAL_ADDRESS:?set LEGAL_ADDRESS in .env}"
  : "${LEGAL_DATA_REGION:?set LEGAL_DATA_REGION in .env}"
  UPDATED="${LEGAL_UPDATED:-$(git -C "$ROOT" log -1 --format=%cs -- infra/www/legal 2>/dev/null || true)}"
  UPDATED="${UPDATED:-$(date -u +%F)}"
  mkdir -p "$TARGET/legal"
  for f in "$ROOT"/infra/www/legal/*; do
    sed -e "s|{{COMPANY}}|$(sedv "$(html "$LEGAL_COMPANY")")|g" \
      -e "s|{{ADDRESS}}|$(sedv "$(html "$LEGAL_ADDRESS")")|g" \
      -e "s|{{EMAIL}}|$(sedv "$(html "$LEGAL_EMAIL")")|g" \
      -e "s|{{DATA_REGION}}|$(sedv "$(html "$LEGAL_DATA_REGION")")|g" \
      -e "s|{{UPDATED}}|$(sedv "$UPDATED")|g" \
      "$f" > "$TARGET/legal/$(basename "$f").new"
  done
  if grep -l '{{' "$TARGET"/legal/*.new; then
    echo "unfilled placeholders in the files above: legal pages not published" >&2
    rm -f "$TARGET"/legal/*.new
    exit 1
  fi
  for n in "$TARGET"/legal/*.new; do mv -f "$n" "${n%.new}"; done
  echo "legal pages → $TARGET/legal/ (updated $UPDATED)"
else
  echo "legal pages skipped: set LEGAL_EMAIL, LEGAL_COMPANY, LEGAL_ADDRESS and LEGAL_DATA_REGION in .env"
fi
