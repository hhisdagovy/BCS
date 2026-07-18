#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/repo/scripts" "$TMP/repo/.claude/codex" "$TMP/repo/.claude/grok" "$TMP/repo/.claude/hooks"
cp "$ROOT/scripts/pre-commit" "$ROOT/scripts/pre-push" "$ROOT/scripts/install-hooks.sh" \
  "$ROOT/scripts/verify-memory-flywheel-ci.sh" "$ROOT/scripts/verify-think-bank-sources.mjs" \
  "$ROOT/scripts/verify-think-bank-health.mjs" \
  "$ROOT/scripts/think-bank-ensure-links.mjs" \
  "$TMP/repo/scripts/"
# pre-commit section 6/8 runs assemble + health when think-bank JSONL is staged
cp "$ROOT/.claude/hooks/think-bank-assemble.mjs" "$TMP/repo/.claude/hooks/"
cat > "$TMP/repo/scripts/verify-grok-grade-entry.sh" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF
chmod +x "$TMP/repo/scripts/"*

cd "$TMP/repo"
git init -q
git config user.email test@example.com
git config user.name "Memory Test"
printf 'base\n' > app.js
git add app.js
git commit -qm base
git branch -M main
git init -q --bare "$TMP/remote.git"
git remote add origin "$TMP/remote.git"
git push -q origin main
git update-ref refs/remotes/origin/main HEAD

git switch -qc feature
printf 'change\n' >> app.js
printf 'grade\n' > .claude/codex/codex-self-grades.md
git add app.js .claude/codex/codex-self-grades.md
if bash scripts/pre-commit >/dev/null 2>&1; then
  echo "expected Codex grade without a node to fail pre-commit" >&2
  exit 1
fi

printf '{"id":"process","name":"Process"}\n' > .claude/think-bank.categories.jsonl
# Hub must exist so ensure-links can attach isolated new nodes during pre-commit.
printf '{"id":"persist-self-grades","name":"Persist Self Grades","category":"process","learned":"Grade on disk every turn."}\n' > .claude/think-bank.nodes.jsonl
printf '{"id":"test","name":"Test","category":"process","learned":"Test lesson"}\n' >> .claude/think-bank.nodes.jsonl
git add .claude/think-bank.categories.jsonl .claude/think-bank.nodes.jsonl
bash scripts/pre-commit >/dev/null
# ensure-links should have staged a hub edge for the unlinked test node
if ! git diff --cached --name-only | grep -qxF '.claude/think-bank.edges.jsonl'; then
  echo "expected pre-commit ensure-links to stage hub edges" >&2
  exit 1
fi
git commit -qm "feature with memory"

printf '{"id":"broken","name":"Broken","category":"undefined","learned":"Invalid lesson"}\n' >> .claude/think-bank.nodes.jsonl
git add .claude/think-bank.nodes.jsonl
if bash scripts/pre-commit >/dev/null 2>&1; then
  echo "expected undefined Think Bank category to fail pre-commit" >&2
  exit 1
fi
git restore --staged .claude/think-bank.nodes.jsonl
git restore .claude/think-bank.nodes.jsonl

zero=0000000000000000000000000000000000000000
printf 'refs/heads/feature %s refs/heads/feature %s\n' "$(git rev-parse HEAD)" "$zero" \
  | bash scripts/pre-push >/dev/null

git switch -qc uncovered main
printf 'uncovered\n' >> app.js
git add app.js
git commit -qm "uncovered feature"
if printf 'refs/heads/uncovered %s refs/heads/uncovered %s\n' "$(git rev-parse HEAD)" "$zero" \
  | bash scripts/pre-push >/dev/null 2>&1; then
  echo "expected uncovered feature branch to fail pre-push" >&2
  exit 1
fi

bash scripts/install-hooks.sh >/dev/null
cmp -s scripts/pre-commit "$(git rev-parse --git-path hooks)/pre-commit"
cmp -s scripts/pre-push "$(git rev-parse --git-path hooks)/pre-push"

echo "memory flywheel hook tests passed"
