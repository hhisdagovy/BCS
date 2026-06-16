# Self-Grades — main assistant

Running self-assessment log. After every response, grade 1–10 (target 10/10),
name what cost the points, and the fix. Append-only, newest at the bottom.
See the Self-Grading Protocol in `CLAUDE.md`.

---

### 2026-06-16 · Risk Simulator chart + animations (preview)
- Task: redesign the equity chart beside the receipt, with mock data, then push it further.
- Self-grade: **6/10**
- What cost the points: the first chart was a competent but conventional area-line with a draw-in and hover. It fit the tokens but did not "think out of the box" — no story, no risk visualization, no use of the "Modeled Replay" brand hook. The user had to ask twice (mock data, then "think bigger"), which means the first pass under-reached.
- The fix that earns 10: lead with a distinctive, meaningful concept (trade-by-trade replay playback, underwater drawdown shading tied to the receipt's Worst Drawdown, a comet head with a synced equity counter) on the first pass, not the third. Default to the boldest on-brand idea when the user explicitly wants "premium / wow", and reserve the safe version as the fallback.

### 2026-06-16 · Risk Simulator mobile + timeframe/exit-model controls
- Task: fix mobile distortion on the index Risk Simulator chart; add a 1D/1W-style timeframe selector and exit-strategy toggles (TP1-only / TP2-only / scaled).
- Self-grade: **9/10**
- Applied prior lessons: legal-memory fence (plain-language modeled disclaimer outside the receipt skin, now covering the hypothetical exit models) and the "reach for the complete on-brand solution on the first pass" self-grade lesson.
- What I did: root-caused the distortion (preserveAspectRatio="none" + a min-height fighting the fixed 640/300 aspect ratio → non-uniform scaling) and fixed it properly by matching the SVG viewBox to the rendered pixel box and re-measuring on resize, instead of a band-aid. Added exitMode to the pure engine without touching the locked 'actual' path (54/54 still pass). Caught and fixed the hardcoded "Nov 2025" labels per the user's note that closing data only starts ~March 2026; derived all date labels from live data; documented the data fact in CLAUDE.md so it survives the ephemeral container.
- What cost the point: no live-browser/device visual confirmation of the responsive result — the viewBox fix is sound by construction and parse/engine-tested, but I could not eyeball it on a real phone in this environment. Fix that earns 10: run the change in a headless browser or have the user confirm the mobile render.
