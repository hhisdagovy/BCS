<!-- harness-visible:2026-07-01T06:30:00Z -->
# Signal Context Stories — Operator Runbook

Staged rollout for member-facing "Why this position opened" copy on dashboard Signal Channels.

## What the implementer shipped (code on branch)

| Stage | Repo | Delivered |
|-------|------|-----------|
| 1 | BCS | `context_json` migration, `backend/signal_story.py`, `POST /api/signals/context` |
| 2 | BCS | `ticker_biases` on `briefing_desk`, admin extract on save |
| 3 | BCS | Gemini polish via `CONTEXT_POLISH_ENABLED` + `GEMINI_API_KEY` |
| 4 | BCS | Dashboard Signal Channels story block |
| 5 | bluechip-signals | `screeners/signal_context.py` + POST hook on all six screeners |

Telegram alerts and screener gates are unchanged.

## What you must do (production)

### 1. Supabase migrations (manual)

```bash
cd BCS
supabase db push   # applies:
# - 20260701120000_bcs_signals_context_json.sql
# - 20260701120001_briefing_desk_ticker_biases.sql
```

### 2. Railway (BCS backend) env vars

| Variable | Required | Notes |
|----------|----------|-------|
| `SIGNAL_API_KEY` | Yes | Same key VPS uses for `X-Api-Key` |
| `GEMINI_API_KEY` | For polish | From Google AI Studio |
| `GEMINI_CONTEXT_MODEL` | Optional | Default `gemini-2.5-flash-lite`. Override only if your AI Studio project uses a different model id |
| `CONTEXT_POLISH_ENABLED` | Optional | `false` until ready; set `true` to enable Gemini rewrite |

Redeploy Railway after env changes.

### 3. VPS (bluechip-signals) env vars

Add to `/root/app/.env` (or your production env):

```bash
BCS_CONTEXT_URL=https://<your-railway-host>/api/signals/context
SIGNAL_API_KEY=<same as Railway>
```

Redeploy/pull branch on VPS and restart cron screeners.

### 4. Deploy order

1. Apply Supabase migrations
2. Deploy BCS (Railway + static site with dashboard/admin)
3. Deploy bluechip-signals VPS hooks
4. Publish a morning briefing with ticker bias lines (`NVDA: Bullish — note…`)
5. Optional: set `CONTEXT_POLISH_ENABLED=true` after spot-checking template drafts

Until step 3, signals work but story block stays empty.

### 5. Briefing format (voice)

Include per-ticker lines in the body:

```text
- NVDA: Bullish — Semis firm; holding Monday breakout into the week.
- SPY: Neutral — Index range-bound into macro.
```

Admin save extracts these into `ticker_biases` automatically.

### 6. Smoke test

1. Fire a test alert (or wait for live) with VPS env set
2. Confirm `bcs_signals.context_json` populated for the row
3. Open dashboard → Signal Channels → expand ticker → "Why this position opened"

Manual API test (optional):

```bash
curl -X POST "$BCS_CONTEXT_URL" \
  -H "X-Api-Key: $SIGNAL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"stock":"NVDA","strike":150,"expiry":"2026-07-04","trade_id":"test-1","context":{"ticker":"NVDA","direction":"CALL","setup":{"type":"call_momentum","label":"Call Momentum Signal"},"frame":{"frame_type":"week","weekday_label":"Wednesday"}}}'
```

Expect `200` with `story_draft` or `202` if webhook row not created yet (retry).

### 7. Disable polish quickly

Set `CONTEXT_POLISH_ENABLED=false` on Railway. Members see `story_draft` only.

## Failure modes (safe by design)

| Failure | Effect |
|---------|--------|
| Context POST fails | Telegram + signal row OK; no story on dashboard |
| Gemini fails / validator rejects | `story_member` falls back to `story_draft` |
| No morning briefing | Story uses week/day frame only; no invented catalysts |
| Webhook slower than VPS POST | `202` response; VPS can retry on next run or you re-post manually |

## Non-goals (v1)

- Telegram caption changes
- dashboard-v2 / signal-history expander
- Admin story editor