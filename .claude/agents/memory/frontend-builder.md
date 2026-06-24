# Memory — frontend-builder

Persistent memory for the `frontend-builder` agent. Read Operating Lessons first.
See `.claude/agents/memory/README.md` for the protocol.

## Operating Lessons (read first)
<!-- curated, durable heuristics; max ~12 bullets; sharpen, do not accumulate -->
- Nav and footer are injected via `replaceChild` on `#nav-placeholder`/`#footer-placeholder`. The nav is `position: fixed` (out of flow) so it causes NO layout shift — reserving min-height on its placeholder would CREATE a shift, not fix one. The footer is normal-flow, so reserving `#footer-placeholder` min-height is the correct CLS fix. Know which is which before "reserving space".
- Only cap a mobile `backdrop-filter: blur()` where the element's background is mostly opaque (>=~65%) so the blur is barely visible. On translucent backgrounds (e.g. 18-60% opaque) the blur is the visual effect — reducing it changes the look. Check the `background` rgba alpha before touching any blur.
- Modal/overlay backdrops (`display:none` until opened) are NOT scroll-paint sources — skip them for scroll-jank work even if they carry blur. Target cards/sections in the scroll flow instead.
- When gating animations, separate decorative motion (drift/scroll/glow/marquee) from state motion (live dots like marketPulse/econPulse, spinners, loading shimmers, signal-progress). Freeze only decorative; never freeze a thing that conveys state. Reuse the page's existing `prefers-reduced-motion` selector list as the proven-safe decorative set.
- `content-visibility: auto` needs a `contain-intrinsic-size` you can justify. For variable/data-dependent section heights with no browser to measure, a wrong size causes the exact scroll-jump it's meant to avoid — defer and document rather than guess. This is honest, not a miss.
- Keep CSS perf changes additive and scoped inside `@media (max-width: 768px)` / reduced-motion blocks so a diff with zero removed lines proves desktop is untouched. Validate brace balance per-file before commit (`grep -o '{'` vs `'}'`).

## Log
<!-- append-only; newest at the bottom -->


### 2026-06-16 · index.html risk-simulator port
- Request: Rebuild #risk-simulator on index.html to the approved receipt + SVG equity-chart design (single account slider), wired to the real bcs-replay engine via the existing single fetch.
- Outcome: Ported receipt (crest via assets/images/Crest logo.png mask) + v3 aspect-ratio SVG chart. Removed account input/presets, risk + exit segmented controls, stress toggle, hero block, idx-sim-cards/explainer/one-contract/caption, Chart.js include and renderSimChart. Chart driven by result.equitySeries (prepend startingAccount if absent). 54/54 replay tests pass. Secrets untouched.
- Self-grade: 9/10 — full solve matching previews and BCS tokens, no rework expected. Lost 1: receipt fixed 380px column inside a 380px grid track is tight; mask/crest rendering untested in a live browser. Fix: would visually verify the crest mask and column fit at 821px and 480px.

### 2026-06-24 · claude/mobile-perf-audit-rtbvam · Agent 2 (admin entitlements pagination)
- Request: Bound the unbounded admin.html bcs_entitlements select('*'); add .range() pagination + Load more; trim columns to what UI reads.
- Outcome: admin.html only. loadUsers() now fetches 50/page ordered by user_id, appends via loadMoreUsers(); explicit col list (id,user_id,email,plan,plan_key,allowed_ticker,entitlement_status,fulfillment_status,created_at,updated_at). Load more uses .filter-pill button class. Decrement cursor on delete to avoid skip. Parse-checked OK. Committed, not pushed.
- Self-grade: 9/10 — solved without touching auth/schema/client; stable user_id ordering and empty-but-more-pages handling are safe-by-construction. Lost 1: statTotal now counts loaded rows not the full table (documented as a trade-off, not fixed to avoid a count query). To hit 10: a head:true count for the stat chip would preserve the original "total" semantics without over-fetching.

### 2026-06-24 · claude/mobile-perf-audit-rtbvam · Agent 4 (mobile UI smoothness)
- Request: Cut mobile paint/compositor cost + eliminate CLS without changing desktop look — mobile blur caps, gate decorative infinite anims, content-visibility, nav/footer CLS reservation, lazy imgs.
- Outcome: All changes additive + @media(max-width:768px)/reduced-motion scoped, zero removed lines. Mobile blur caps on .sp-why/strategy/tool-card (14->6), index .clarity-card (14->6), dashboard .dmc-panel (12->6) + .sig-fan-panel (20->8) — all on >=65% opaque bg. Froze decorative loops (chaos-hero set, .ticker-track, .sp-phone-glow) on mobile + added to reduced-motion. Reserved #footer-placeholder min-height (CLS) on index/dashboard/signal-history. DEFERRED: nav placeholder min-height (nav is position:fixed, reserving would CREATE a shift); content-visibility (can't size complex variable-height sections safely without a browser -> scroll-jump risk); lazy imgs (only large below-fold img is the founder photo which already has it; rest are above-fold fetchpriority logos or a cached duplicate).
- Self-grade: 9/10 — high-leverage low-risk wins applied, two tasks correctly DEFERRED with construction-level reasoning rather than risking a CLS regression. Lost 1: blur/visual changes need device confirmation at 390px (stated, not verifiable here); content-visibility win left on the table because no browser to size it. To hit 10: a measured intrinsic-size for the index bottom section would have banked that paint win safely.
