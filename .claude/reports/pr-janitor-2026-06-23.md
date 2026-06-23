# PR Branch Janitor Report — 2026-06-23

## Summary

Zero open PRs. Accumulated 13 branches: 7 merged-and-protected by worktrees, 7 merged-and-safe-to-delete, and 6 stale unmerged branches with no open PRs.

---

## Open PRs

None. Status is clean.

---

## Branches Safe to Delete (Merged into Main)

These branches are fully merged into main and have no active worktrees. Ready to prune:

```
git branch -d claude/busy-bartik-ca1b59
git branch -d claude/optimistic-perlman-2da939
git branch -d feat/agents-dashboard
git branch -d feat/agents-interactivity
git branch -d feat/hygiene-pipeline-v2
git branch -d fix/hygiene-2026-06-10
git branch -d ux_agent/2026-06-20/track-record-trust
```

---

## Branches Merged but Protected by Worktrees

These are checked out in active worktrees and must not be deleted:

- `+ claude/affectionate-ardinghelli-cee331`
- `+ claude/blissful-mestorf-88f81a`
- `+ claude/brave-wu-7d2300`
- `+ claude/infallible-wescoff-1150a6`
- `+ claude/inspiring-shtern-2d5219`
- `+ claude/magical-hertz-3512a0`
- `+ claude/nervous-cartwright-aaf93b`

---

## Stale Unmerged Branches (No Open PR)

These branches are 14+ days old, not merged to main, and have no open PR. Review before deleting:

| Branch | Last Commit | Age |
|--------|-------------|-----|
| `hotfix/dup-stats-period-fn` | 2026-05-12 | 6 weeks |
| `hotfix/dup-stats-period-fn-3` | 2026-05-12 | 6 weeks |
| `fix/track-record-pnl-display` | 2026-05-19 | 5 weeks |
| `claude/fix-orchestrator` | 2026-05-26 | 4 weeks |
| `fix/hygiene-2026-05-26` | 2026-05-26 | 4 weeks |
| `codex/fix-dashboard-signal-spacing` | 2026-06-02 | 3 weeks |
| `fix/hygiene-2026-06-07` | 2026-06-07 | 2 weeks |

---

## Status Check

- Git working tree: Modified tracked file (`.claude/think-bank-context.md`), expected per session state.
- Worktree sanity: All 7 worktree branches protected (no deletion attempted).
- All stale branches have zero open PRs — none are blocking on review.
