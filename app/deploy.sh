#!/usr/bin/env bash
# Deploy the alerts app shell to app.bcs.ad, the way production serves it.
#
# Run from a repo checkout on the VPS. Stages the 11 shell files into an
# immutable /opt/bcs-app/releases/<UTC timestamp>-<hash>/ folder, fills
# config.js from production's public supabase-browser.js, guards the
# staged bytes, flips /opt/bcs-app/current atomically, then verifies
# from outside. The previous release stays for rollback.
#
#   app/deploy.sh            deploy
#   app/deploy.sh --dry-run  stage and guard in a temp dir, touch nothing
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
BASE="${BCS_APP_BASE:-/opt/bcs-app}"
PUBLIC_CONFIG_URL="https://bcs.ad/src/lib/supabase-browser.js"
SHELL_FILES=(index.html app.js bcs-client.js config.js sw.js
  manifest.webmanifest crest.webp
  icons/apple-touch-icon.png icons/bcs-icon-192.png
  icons/bcs-icon-512.png icons/bcs-icon-maskable-512.png)
DRY_RUN=0
case "${1:-}" in
  "") ;;
  --dry-run) DRY_RUN=1 ;;
  *) echo "usage: app/deploy.sh [--dry-run]" >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { echo "usage: app/deploy.sh [--dry-run]" >&2; exit 2; }
for bad in data.json brief.json .env; do
  [ ! -e "$APP_DIR/$bad" ] || { echo "refusing: $bad exists in app source" >&2; exit 1; }
done

for f in "${SHELL_FILES[@]}"; do
  [ -f "$APP_DIR/$f" ] || { echo "missing shell file: $f" >&2; exit 1; }
done
grep -q '%%VITE_SUPABASE_URL%%' "$APP_DIR/config.js" &&
  grep -q '%%VITE_SUPABASE_PUBLISHABLE_KEY%%' "$APP_DIR/config.js" ||
  { echo "source config.js must carry placeholders, never filled values" >&2; exit 1; }

HASH="$(cd "$APP_DIR" && cat "${SHELL_FILES[@]}" | sha256sum | cut -c1-12)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RELEASE_NAME="${STAMP}-${HASH}"

if [ "$DRY_RUN" = 1 ]; then
  STAGE="$(mktemp -d)/${RELEASE_NAME}"
else
  STAGE="${BASE}/releases/${RELEASE_NAME}"
  [ -e "$STAGE" ] && { echo "release already exists: $STAGE" >&2; exit 1; }
fi
mkdir -p "$STAGE/icons"
for f in "${SHELL_FILES[@]}"; do cp "$APP_DIR/$f" "$STAGE/$f"; done

# Fill config from production's public file. Values are public by design
# (publishable key, RLS is the gate) and are never printed.
python3 - "$STAGE/config.js" "$PUBLIC_CONFIG_URL" <<'PY'
import re, sys, urllib.request
path, url = sys.argv[1], sys.argv[2]
public = urllib.request.urlopen(url, timeout=20).read().decode()
supa_url = re.search(r"https://[a-z0-9]+\.supabase\.co", public)
key = re.search(r"(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_.-]+)", public)
if not supa_url or not key:
    sys.exit("could not read public Supabase values; refusing to deploy")
src = open(path).read()
src = src.replace("%%VITE_SUPABASE_URL%%", supa_url.group(0))
src = src.replace("%%VITE_SUPABASE_PUBLISHABLE_KEY%%", key.group(0))
if "%%" in src:
    sys.exit("a placeholder survived the fill; refusing to deploy")
open(path, "w").write(src)
PY

# Guards on the staged bytes: no alert data, no secrets, no placeholders.
for bad in data.json brief.json .env; do
  [ ! -e "$STAGE/$bad" ] || { echo "guard: $bad in release" >&2; exit 1; }
done
if grep -rIl '%%[A-Z_]*%%' "$STAGE" >/dev/null; then
  echo "guard: placeholder survived in release" >&2; exit 1
fi
if grep -rIilE 'service[_-]?role|sb_secret_|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY' "$STAGE" >/dev/null; then
  echo "guard: secret pattern in release" >&2; exit 1
fi
node --check "$STAGE/app.js" && node --check "$STAGE/bcs-client.js" &&
  node --check "$STAGE/sw.js" && node --check "$STAGE/config.js"

if [ "$DRY_RUN" = 1 ]; then
  echo "dry run ok: staged $RELEASE_NAME at $STAGE"
  exit 0
fi

# Atomic flip. Previous release remains for rollback.
TMP_LINK="${BASE}/.current.tmp.$$"
rm -f "$TMP_LINK"
ln -s "$STAGE" "$TMP_LINK"
mv -Tf "$TMP_LINK" "${BASE}/current"
echo "current -> $RELEASE_NAME"

# Outside verification, unauthenticated.
fail=0
for f in index.html app.js bcs-client.js sw.js manifest.webmanifest crest.webp; do
  live_hash="$(curl -s "https://app.bcs.ad/$f" | sha256sum | cut -d' ' -f1)"
  stage_hash="$(sha256sum "$STAGE/$f" | cut -d' ' -f1)"
  [ "$live_hash" = "$stage_hash" ] ||
    { echo "verify: /$f hash differs from staged release" >&2; fail=1; }
done
code="$(curl -s -o /dev/null -w '%{http_code}' "https://app.bcs.ad/config.js")"
[ "$code" = 200 ] || { echo "verify: /config.js returned $code" >&2; fail=1; }
for f in data.json brief.json; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "https://app.bcs.ad/$f")"
  [ "$code" = 404 ] || { echo "verify: /$f returned $code, want 404" >&2; fail=1; }
done
curl -s https://app.bcs.ad/config.js | grep -q '%%' &&
  { echo "verify: placeholder in served config.js" >&2; fail=1; }
[ "$fail" = 0 ] && echo "verified: https://app.bcs.ad serves $RELEASE_NAME"
exit "$fail"
