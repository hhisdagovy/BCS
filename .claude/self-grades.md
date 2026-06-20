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

---

- Date: 2026-06-16
- Task: rebuild the index Risk Simulator account-size slider — continuous $1–$100k drag, with a "Custom?" escape hatch at the ceiling for amounts above $100k.
- Self-grade: **9/10**
- Applied prior lessons: legal-memory fence (account size is a pure multiplier on a modeled replay — confirmed the fence, not the math; engine untouched, 54/54 still pass); "/refine deletes before it polishes" (cut the 5-stop discrete ACCOUNTS array as the root limitation rather than skinning it); reuse existing tokens/markup (kept the custom-painted track, gold tokens, receipt metaphor).
- What I did: ran the /refine teardown, surfaced the real defect (the "slider" was 5 discrete stops, not continuous), asked the two genuine forks (scale mapping; custom behavior) before building. Implemented continuous linear mapping over 1000 handle positions with magnitude-aware snapping so readouts stay clean, a bloom-in "Custom?" chip → inline input → result pill state machine (no browser prompt()), drag feedback (easing dropped + grip grows while dragging), extreme-edge label nudging to prevent clip, -moz-range-thumb hardening, and prefers-reduced-motion fallbacks. Removed the discrete array with no stray refs.
- What cost the point: no live-browser confirmation in this environment — logic is sound by construction and the engine test is green, but I could not eyeball the chip bloom / drag feel on a real device. Fix that earns 10: headless-browser render or user confirmation.

### 2026-06-20 · Think bank as a knowledge web + folding in self-grading
- Task: restructure the think bank into a categorized, linked knowledge graph with a visual viewer; make self-grading feed it.
- Self-grade: **6/10** (revised down from the 8/10 I claimed in chat but never saved).
- What cost the points: (1) I shipped the force-graph viewer without opening it in a browser, so on a phone the layout fanned 6 of 14 nodes off-screen and the user saw nothing. That is the exact "verify it renders" lesson I had just banked, failed one turn later. (2) I gave an 8/10 self-grade in chat and persisted it nowhere, which defeats the protocol. The user caught both.
- The fix that earns 10: open visual deliverables in a headless browser, or numerically simulate the layout, before sending (added auto-fit + touch, then simulated 14/14 nodes on-screen before re-sending); and write every self-grade to its store (self-grades.md + a think-bank node) in the same turn it is spoken. Banked as nodes verify-in-a-real-browser (sharpened) and persist-self-grades.
