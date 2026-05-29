# Economic Data Monitor — Rules Engine Spec

Status: approved v1 (2026-05-29). This is the interpretation brain behind the
guide-page Economic Data Monitor. Every ticker guide inherits it through a
per-ticker profile. Built in stages — see the staging table at the bottom.

The goal: turn raw macro prints into a clear, actionable read for the ticker.
A member should never have to already know that "CPI rising is bad for stocks."
The page says it for them.

---

## Language

We use **Bullish / Neutral / Bearish** (for the ticker), not hawkish/dovish.
Hawkish/dovish describes Fed policy. Bullish/bearish describes what the ticker is
likely to do — which is the point of the page.

- Hot, accelerating inflation  → **Bearish** 🔴 (headwind)
- At/near target, cooling       → **Bullish** 🟢 (tailwind)
- In-between                    → **Neutral** ⚪ (macro isn't the driver)

---

## Live inputs

| Metric | Source | Have value? |
|--------|--------|-------------|
| CPI (Y/Y) | BLS `CUUR0000SA0` | yes |
| Core CPI (Y/Y) | BLS `CUUR0000SA0L1E` | yes |
| PPI (Y/Y) | BLS `WPSFD4` | yes |
| Fed funds target range | FRED `DFEDTARL` / `DFEDTARU` | yes (level only) |
| Jobs / NFP | FRED release `50` | calendar date only (no value yet) |

Direction (`delta`) for the inflation trio is the change in Y/Y vs the prior
month — already computed in the data layer.

---

## Step 1 — classify each inflation metric (level × direction)

Level vs the Fed's stated **2% target**:

- **Cool:** `< 2.5%`   (basically at target)
- **In-line:** `2.5–3.0%`  (gray zone)
- **Hot:** `> 3.0%`   (clearly above)

Direction (Δ in Y/Y vs prior month):

- **Accelerating:** `Δ > +0.1pp`
- **Flat:** `−0.1pp … +0.1pp`  (noise)
- **Cooling:** `Δ < −0.1pp`

| | Cool (`<2.5%`) | In-line (`2.5–3.0%`) | Hot (`>3.0%`) |
|---|---|---|---|
| **Accelerating** | mild concern | bearish | **strongly bearish** |
| **Flat** | bullish | neutral | bearish |
| **Cooling** | **strongly bullish** | bullish-leaning | mixed (hot but improving) |

All thresholds are tunable constants. v1 numbers are anchored to the Fed's 2%
target and how the Fed weights core over headline — defensible defaults, not a
backtested model. Refine with evidence once the page is live.

---

## Step 2 — label + ticker meaning (SPY example)

| Reading | Label shown | What it means for SPY |
|---|---|---|
| Strongly bearish | 🔴 **Bearish — headwind** | Rate cuts pushed out, multiples compress, growth leadership sells off |
| Neutral | ⚪ **Neutral** | Macro isn't the driver — trade technicals |
| Strongly bullish | 🟢 **Bullish — tailwind** | Cuts back on the table, growth/duration bid |

---

## Step 3 — overall macro-bias rollup

Score each inflation metric −1 (bullish) / 0 (neutral) / +1 (bearish),
**weighted**:

- Core CPI ×3  (what the Fed actually targets)
- Headline CPI ×2
- PPI ×1  (leading but noisy)

Sum → one stance at the top of the page: **Bullish / Neutral / Bearish for {ticker}**,
with a one-line "current macro backdrop" sentence.

(Sign convention: positive weighted sum = bearish; negative = bullish. Cutoffs
tunable; v1 suggestion: `≥ +2` bearish, `≤ −2` bullish, else neutral.)

---

## Step 4 — Fed rate as context (not scored)

Frame the rate level vs the ~2.5–3% neutral rate:

- **Restrictive** (well above neutral) · **Neutral** · **Accommodative** (below)

This is backdrop colour, not part of the rollup score.

---

## Step 5 — playbook tactic = reading + next scheduled release

Combine the current reading with the next release date (FRED release calendar).
Example: *"Core CPI hot & accelerating, next print in 6 days → expect IV bid into
the date; size down 50–70%; fade knee-jerk rallies that stall at VWAP; cuts off
the table favors downside skew."*

---

## Step 6 — per-ticker profile knobs (the reuse layer)

Same engine, different dial:

- `broad-index` (SPY) — baseline weights above.
- `high-beta-growth` (NVDA, TSLA) — amplify rate sensitivity: sharper headwind
  wording, bigger size-down recommendation.
- `defensive` — dampened sensitivity.

---

## Staging

| Stage | Ships |
|-------|-------|
| 0 | This spec (no code) — **done** |
| 1 | Fed rate card live via FRED (replaces stale hardcoded value) |
| 2 | Interpretation layer — per-metric label + overall bias rollup |
| 3 | Economic calendar — next CPI/PPI/jobs with live countdowns |
| 4 | Trade-the-release playbook tied to current reading + next event |
| 5 | Extract engine + profile system, document drop-in, prove on a 2nd guide |

FOMC meeting countdown is **out of scope** for now (no free API for future
meeting dates). Revisit later via a scheduled agent that opens a PR to refresh a
hardcoded FOMC schedule array.
