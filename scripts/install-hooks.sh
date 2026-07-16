#!/usr/bin/env bash
# Run once from repo root: bash scripts/install-hooks.sh
# Installs BCS pre-commit + pre-push hooks into .git/hooks/

set -euo pipefail

if ! git rev-parse --show-toplevel >/dev/null 2>&1; then
  echo "❌ No Git worktree found — run this from the repo root."
  exit 1
fi

HOOKS_DIR="$(git rev-parse --git-path hooks)"
mkdir -p "$HOOKS_DIR"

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

install_hook "scripts/pre-commit" "$HOOKS_DIR/pre-commit"
install_hook "scripts/pre-push" "$HOOKS_DIR/pre-push"

chmod +x scripts/verify-grok-grade-entry.sh scripts/verify-memory-flywheel-ci.sh 2>/dev/null || true

echo ""
echo "   Hooks run automatically on commit and every branch push."
echo "   Memory pattern: ship code → grade+bank → chore(memory) commit → push."
