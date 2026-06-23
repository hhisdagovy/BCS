# /operator-review — Weekly "How can we improve 1%?" pass on the Operator Model

Runs once a week (scheduled: **Saturday 00:00**). A tight, single-purpose pass that
studies only the operator-learning surface and makes **one** compounding 1% improvement
to how well I understand you. It does **not** touch product code, design, or features —
that is what `/hygiene`, `/refine`, and `/ship` are for. This command's only job is to
make the model of you sharper than it was last Saturday.

See `.claude/operator-profile.md` for the full model and `CLAUDE.md` for the flywheel.

---

## Scope — only these files

- `.claude/operator-profile.md` — the canonical model + Live Model block + Operator Log
- `.claude/think-bank.json` — the `operator` category nodes (`source: "operator-signal"`)
- `.claude/self-grades.md` — the week's grades (where corrections are recorded)
- Recent activity ("filings") — commits and PRs from the **past 7 days**

If a candidate improvement would change product code, it is **out of scope** here —
note it for `/refine` or `/ship` and move on.

---

## Steps

1. **Read the current model.** `operator-profile.md`, the `operator-*` think-bank nodes,
   and the standing Live Model predictions. State in one line which tendencies are in
   play (read-receipt).

2. **Study the week's filings.** The actual record of how I worked and where you steered:
   ```bash
   git log --since="7 days ago" --pretty=format:'%ad %s' --date=short
   ```
   Plus the past-7-day self-grade entries, and open/merged PRs via the GitHub MCP
   (`mcp__github__list_pull_requests`). Look for: repeated corrections, a hypothesis that
   held all week, a prediction that got refuted, a new tendency not yet on record.

3. **Mine for missed signals.**
   ```bash
   node scripts/operator-mine.mjs --since $(date -d '7 days ago' +%F)
   ```

4. **Ask "How can we improve 1%?"** Pick the **single** highest-leverage change. 1% means
   compounding-small, not a rewrite. Exactly one of:
   - **Promote** a `hypothesis → confirmed → rule` (cite the week's evidence that earned it).
   - **Sharpen** an existing node (tighten the wording; bump `updated`) — never duplicate.
   - **Decay** a stale node (lower `confidence`) that the week's evidence no longer supports.
   - **Add** one newly-revealed tendency (only if genuinely durable, not a one-off).
   - **Tighten** a Live Model prediction so the next session acts on it more precisely.

5. **Apply it.** Edit `think-bank.json` and/or the `operator-profile.md` Live Model block,
   append a dated line to the Operator Log, then:
   ```bash
   bash .claude/hooks/think-bank.sh build
   bash .claude/hooks/think-bank.sh push     # only if .env creds exist; skip cleanly if not
   ```

6. **Write the report** to `.claude/reports/operator-YYYY-MM-DD-weekly.md`:
   what the week showed, the one 1% change made, and the prediction hit-rate
   (how many Live Model lines held vs. were refuted this week).

7. **Self-grade** on all five axes, anticipation included. Append to `self-grades.md`.

---

## Branch & PR posture

Mutating, so it never works on `main`. Run on an isolated branch
`operator_review/<YYYY-MM-DD>` cut from `main`; commit the model changes + report +
grade together; push; open (or update) a PR with `mcp__github__create_pull_request`.
Never auto-merge — a human merges. The operator model is not a gated-sensitive surface
(no security/auth/Algo/migration/secrets), so the PR can merge on the normal flow.

---

## Scheduling (one-time setup, done by the owner)

Per BCS convention the schedule lives in a **Claude Code scheduled session**, not an
in-repo cron or GitHub Action (same mechanism as `/legal-review` and the daily hygiene
scan). To wire it:

1. Claude Code → Scheduled sessions → New schedule.
2. Repo: `hhisdagovy/bcs`. Cadence: **weekly, Saturday, 00:00** (your timezone).
3. Prompt: `/operator-review`.

That session invokes this command; the command does the rest. To run it by hand any
time, just invoke `/operator-review`.
