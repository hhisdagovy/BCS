#!/usr/bin/env bash
# Run once from repo root: bash scripts/install-hooks.sh
# Installs BCS pre-commit + pre-push hooks into .git/hooks/

set -euo pipefail

if [ ! -d ".git" ]; then
  echo "❌ No .git directory found — run this from the repo root."
  exit 1
fi

install_hook() {
  local src="$1"
  local dest="$2"
  if [ ! -f "$src" ]; then
    echo "❌ Could not find $src — run this from the repo root."
    exit 1
  fi
  cp "$src" "$dest"
  chmod +x "$dest"
  echo "✅ $(basename "$dest") hook installed at $dest"
}

install_hook "scripts/pre-commit" ".git/hooks/pre-commit"
install_hook "scripts/pre-push" ".git/hooks/pre-push"

chmod +x scripts/verify-grok-grade-entry.sh scripts/verify-memory-flywheel-ci.sh 2>/dev/null || true

echo ""
echo "   Hooks run automatically on commit and push to main."
echo "   Memory pattern: ship code → grade+bank → chore(memory) commit → push."
