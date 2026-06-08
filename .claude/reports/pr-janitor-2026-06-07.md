# BCS Repo Janitor — 2026-06-07

Read-only digest. Nothing below was executed. These are suggestions for you to run by hand.

## Open PRs

None. `gh pr list --state open` returned 0 PRs for hhisdagovy/BCS. Nothing awaiting review.

## Branches safe to delete (merged into main)

These 5 are fully merged into `main` and are not checked out in any worktree. Safe to remove:

```
git branch -d claude/confident-brahmagupta-b1377f
git branch -d claude/laughing-snyder-eb2e41
git branch -d claude/relaxed-cartwright-5cb782
git branch -d codex/restore-dashboard-modern
git branch -d fix/hygiene-2026-06-04
```

Skipped (do not delete): branches marked `+` are checked out in active worktrees
(`affectionate-ardinghelli`, `blissful-mestorf`, `brave-wu`, `inspiring-shtern`,
`magical-hertz`, `nervous-cartwright`), `fix/accordion-overflow-regression` is the
current branch, and `main`.

## Stale unmerged branches (review before deleting)

These match fix/* or hotfix/* patterns, have no open PR, and are older than 14 days.
Git does not show them as merged into `main` — confirm the work landed (squash-merge
hides it) before deleting with `git branch -D <name>`:

| Branch | Last commit |
|---|---|
| hotfix/dup-stats-period-fn | 2026-05-13 (4 weeks) |
| hotfix/dup-stats-period-fn-3 | 2026-05-13 (4 weeks) |
| fix/track-record-pnl-display | 2026-05-21 (2.5 weeks) |

Borderline (12 days, just under the 14-day cutoff — watch next week):
`fix/hygiene-2026-05-26`.

## Notes

There are also ~30 older `claude/*` and `codex/*` branches from past sessions that git
does not report as merged (likely squash-merged, so the merge is invisible to
`git branch --merged`). They are out of this routine's conservative auto-scope. If you
want a periodic deep-clean of those, say so and I can widen the janitor's net.

**Needs-attention check:** triggered — 8 branches flagged (5 merged-deletable + 3 stale)
exceeds the 5-branch threshold. Notification sent. `git status` was clean throughout;
no repo state was changed.
