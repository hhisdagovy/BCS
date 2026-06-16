# Memory — frontend-builder

Persistent memory for the `frontend-builder` agent. Read Operating Lessons first.
See `.claude/agents/memory/README.md` for the protocol.

## Operating Lessons (read first)
<!-- curated, durable heuristics; max ~12 bullets; sharpen, do not accumulate -->
- (none yet)

## Log
<!-- append-only; newest at the bottom -->


### 2026-06-16 · index.html risk-simulator port
- Request: Rebuild #risk-simulator on index.html to the approved receipt + SVG equity-chart design (single account slider), wired to the real bcs-replay engine via the existing single fetch.
- Outcome: Ported receipt (crest via assets/images/Crest logo.png mask) + v3 aspect-ratio SVG chart. Removed account input/presets, risk + exit segmented controls, stress toggle, hero block, idx-sim-cards/explainer/one-contract/caption, Chart.js include and renderSimChart. Chart driven by result.equitySeries (prepend startingAccount if absent). 54/54 replay tests pass. Secrets untouched.
- Self-grade: 9/10 — full solve matching previews and BCS tokens, no rework expected. Lost 1: receipt fixed 380px column inside a 380px grid track is tight; mask/crest rendering untested in a live browser. Fix: would visually verify the crest mask and column fit at 821px and 480px.
