#!/usr/bin/env bash
# Run once from repo root: bash scripts/install-hooks.sh
# Installs the BCS pre-commit hook into .git/hooks/

set -euo pipefail

HOOK_SRC="scripts/pre-commit"
HOOK_DEST=".git/hooks/pre-commit"

if [ ! -f "$HOOK_SRC" ]; then
  echo "❌ Could not find $HOOK_SRC — run this from the repo root."
  exit 1
fi

if [ ! -d ".git" ]; then
  echo "❌ No .git directory found — run this from the repo root."
  exit 1
fi

cp "$HOOK_SRC" "$HOOK_DEST"
chmod +x "$HOOK_DEST"

echo "✅ Pre-commit hook installed at $HOOK_DEST"
echo "   It will run automatically on every git commit."
