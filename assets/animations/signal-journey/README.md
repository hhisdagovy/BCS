# Homepage signal journey

The owner-approved Draft 3 runs in a same-origin frame below the homepage comparison. Local assets isolate the SVG styles and GSAP timeline from the existing trade playback. The parent loads the frame near the viewport, reserves its responsive height and sends visibility state. The child owns tab pause, reduced motion and the automatic 56-second loop.

Desktop uses the approved continuous desk scene. Mobile references the same animated SVG groups through three viewports: delivery route, phone, and trade details. All views share one timeline. The phone alerts and chart retain the recorded target updates. The exit checklist aligns with the BCS/Telegram logo midpoint in each viewport. The static reduced-motion summary covers the complete journey.

## Recorded example

META $710 Call, expiry 25 September 2026, alerted premium $14.02.

| Event | 21 September 2026, ET | Recorded underlying |
| --- | --- | --- |
| Entry | 11:20 AM | $713.00 |
| TP1 | 11:50 AM | $718.86 |
| TP2 | 12:00 PM | $721.29 |
| TP3 / close | 12:20 PM | $725.54 |

`recorded-trade.json` retains the previously verified signal and saved minute candles. The SVG contains 59 valid closed minute bars within the recorded trade window. Broker interactions are illustrations. Order and close screens report submission. No option exit premium, fill, account balance or realized return is invented.

## Editing and review

Run `python scripts/build-signal-journey.py` from the repository root to regenerate the frame from the included approved source. Keep `gsap.min.js` at its pinned 3.14.2 version; its distribution includes the license notice. The only runtime assets are the frame, that library, the crest and the small homepage loader. The recorded JSON and approved source are provenance and build inputs, not runtime fetches.

Run the normal local server with `npm run serve -- --port 8160`. Open `http://localhost:8160/#signal-journey`. Existing public homepage data uses the normal ignored local environment configuration and source placeholders.

The browser regression suite accepts `BCS_PUPPETEER_PATH` for an installed `puppeteer-core`, `BCS_PREVIEW_URL` for the running server and `BCS_JOURNEY_REVIEW_DIR` for screenshots/report output. Run `node scripts/test-signal-journey.cjs`. It verifies the source timeline, milestones, ring centers, viewport/tab pause, loop, reduced motion, responsive geometry, current public data and unchanged comparison dimensions against `main`.

No trading-engine, Telegram-delivery, broker, auth or database behavior changes are part of this component.
