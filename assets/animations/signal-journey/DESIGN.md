# BCS Signal Journey

The current phone-only homepage replay is documented in [README.md](README.md). The notes below cover the archived desk scene.

## Style Prompt
A continuous cinematic desk scene in the existing Blue Chip Signals dark luxury identity. Champagne linework, a real BCS crest, dark navy surfaces, a restrained Telegram blue, and warm illustrated hands. Motion carries the explanation: a signal physically folds into a packet, crosses Telegram, reaches a phone, and repeats later for the exit. The client deliberately opens a separate trading account. No automatic execution is implied.

## Colors
- Canvas: #050810
- Desk and device: #101722, #1b2533
- Brand gold: #b3a17d
- Light gold: #E2CFB5
- Primary text: #FFFFFF
- Secondary text: #b8bcc6
- Telegram identifier: #229ED9
- Target hit: #81cfa9
- Illustrated hands: #b88c72, #d1a58b

## Typography
Existing BCS system sans for the phone and captions. Tabular numeric figures.

## Motion
56-second deterministic paused GSAP timeline. One persistent scene. Focus changes are continuous, screen transitions crossfade. Brief pulses identify alerts, not decorative neon. Hands and phone move together during pickup and set-down. A clock and moving daylight establish elapsed time. Preview controls live outside the rendered composition. No replay button appears in the story.

## What NOT to Do
- Do not create three static phone columns.
- Do not fabricate fills, contract returns, or account balances.
- Do not label the generic account as a specific broker.
- Do not put technical implementation text in the story.
- Integrate into the homepage on an isolated branch; review before production.

## Data
The META example is the previously verified 21 September 2026 recorded homepage signal. Entry at 11:20 ET, META $710 Call, expiry 25 September 2026, alerted premium $14.02. Logged underlying target touches: TP1 $718.86 at 11:50 ET, TP2 $721.29 at 12:00 ET, TP3/close $725.54 at 12:20 ET. Minute candles are from the saved Yahoo historical session. Broker actions are illustrations, with no invented contract exit premium or realized dollar P&L.

## Draft 2 refinement
Use a consistent 734px left card, a protected 160–812px scene band, natural gripping fingers, matched phone and hand motion, curved packet routing, staged delivery confirmation, and 56-second pacing. Keep the caption and footer clear of animated hands. Actual target events are mapped from recorded timestamps to the same chart playback clock.

## Draft 3 target alerts
Concentric BCS and Telegram pulse rings use radius expansion. Recorded chart playback pauses seven seconds at each TP1/TP2 event while a compact update folds into a packet and travels through Telegram to the phone. Each event retains a labeled chart marker and green target level. TP3 and the original close workflow follow.

## Exit stories and mobile revision
Retain the approved crest, packet route, desk and device. Use an anatomically readable right index hand, with a folded thumb and three curled fingers beside the extended index finger. Targets, Stops and Session exits share the same visual language. Mobile pairs the phone with a compact native instruction panel within a viewport budget. Exit candle charts replay recorded underlying OHLC; logged timestamps and prices stay distinct from illustrated account actions. Never infer a contract exit fill or current cutoff from a historical close timestamp.


## Source and verification

Run `python3 scripts/build-signal-journey.py` to generate the target view and five exit examples. `approved-draft-3.html.source` and `recorded-trade.json` retain the approved target story and its recorded candle history. `exit-stories.json` snapshots only public closed-trade fields. The exit candle charts use saved minute OHLC from the existing public replay endpoint, aggregated into five-minute groups. Entry, target and exit markers use the public trade record. Candles are not option fills.

The three groups are Targets, Stops and Session Exits. The two latter groups cycle through their examples after the client close. Keyboard tab navigation and the native example selector allow immediate choice. Reduced motion shows a readable static story. Playback pauses offscreen or when the browser tab is hidden.

The recorded Thursday example closed at 3:30 PM ET on 10 Sep 2026. Current signal-page copy describes a 3:45 PM ET cutoff. This component preserves the logged example and does not define or change the current trading rule. Confirm the desired presentation before production review. SPY's recorded example closes at 3:45 PM ET.

Browser verification: `scripts/test-signal-journey.cjs` covers the existing 56-second story and homepage behavior. `scripts/test-journey-exits.cjs` covers the right-index contact, all five exit examples, TP alert/plot agreement, mobile fit, switching, automatic advance and reduced-motion summaries. Set `BCS_PREVIEW_URL` to the local server and `BCS_PUPPETEER_PATH` if Puppeteer is outside the normal module path.

## Exit-story draft 2 of 5
The left hand supports the phone continuously. The right index hand enters once per interaction, reaches each button, presses and retreats to a hover without swapping silhouettes. An inner artwork scale protects the contact point and reduces screen obstruction. Support withdraws only after the phone lands. Phone pings are quieter and screen crossfades overlap briefly to remove the empty-screen dip. Mobile expands its phone crop to include the supporting hand.

The five-pass sequence is structure and coverage, hand and motion polish, story clarity, device/performance polish, then final review. This revision completes the second pass; it is not the final production approval.

Contact tests are paired with a sweep of intermediate poses. Both hands remain visible throughout the interaction and the tapping hand follows a continuous path.

## Exit-story draft 3 of 5
The left thumb wraps the bezel with a short pad over the screen edge; it does not diagonally cross the glass. The right thumb is folded inside the palm while the index remains extended. Both keep the continuous motion from draft 2.

All five exits use actual underlying candle history from `https://api.bluechipsignals.online/api/replay/bars`. Eight saved sessions cover the three overnight examples and two same-day examples. `candles-<case>.json` preserves source, retrieval timestamp, session date and minute OHLC. Five-minute aggregation uses the first open, maximum high, minimum low and final close; target boundaries split buckets so their completed candles can reveal before the alert. No rescaling to fit record prices, interpolation or synthetic candles. Overnight empty time is compressed with a session separator. The original one-minute META target chart remains unchanged.

The public records for these examples have `play_stop: null` and no historical trailing-stop series. Show actual candle movement and the recorded stop exit rather than inventing a numerical protective or trailing line. Do not confuse the recorded exit price with an exact stop threshold.

Run `python3 scripts/test-journey-candles.py` to verify every rendered OHLC group against the saved minute bars, chronological ordering and entry/exit bounds. Browser tests also check both thumb shapes, candle/TP timing, and all mobile examples.

## Exit-story draft 4 of 5
The owner's photo references define the anatomy: an upright device is cradled by the left palm, the left thumb follows the near bezel, and all four fingers wrap the far edge. Supporting fingertips are layered in front of the far bezel while the palm remains behind the phone. The thumb and fingertips share the carrier transform throughout pickup and set-down. The right index is slender, the remaining fingers curl with graduated heights, and the thumb folds inside the palm. Nail shapes, subtle joint creases and wrist transitions preserve the restrained vector style. The explicit index contact and continuous motion remain unchanged.

Recorded candle data, alert timing, three story groups and the compact mobile layout remain from draft 3. Reference anatomy is checked through intermediate poses, six contact points, four far-edge fingers and near-bezel thumb bounds.

## Exit-story draft 5 realism pass
Diffuse skin illumination, edge falloff, translucent-looking nails, joint creases and soft contact shading replace the flat outlined hand finish. Wrist/palm tendons and gradual cuff transitions add volume. The right wrist turns three degrees during retreat and straightens for contact about the fixed index pad. All six exact contacts, intermediate movement, reference grip layering and compact mobile bounds remain tested. This is the fifth review draft; final visual acceptance still belongs to the owner.

## Hand-drawn correction after draft 5
The owner rejected the rounded finger segments and requested hand-drawn hands. Replace the realism finish with warm flat color, continuous ink contours, simple nails and sparse crease/hatching marks. Each supporting finger has one continuous contour with the same width; the index shaft has a consistent width through its straight length. The tucked thumb is an internal palm contour rather than a separately shaded bulb. Removed skin highlights, contact gradients and tendon shading from the hand artwork. Grip layering, fixed index contact, gentle wrist motion, recorded charts and all stories remain.

Browser checks now sample index cross-sections, compare supporting contours and assert the hands use flat fills. Review all intermediate poses and mobile layouts. This revision remains a draft for owner review.

## Photographic pickup-and-tap motion proof

The archived standalone motion.html offers the approved 10.8-second motion proof using two generated transparent photographic assets: a left holding hand with a blank phone and a separate right tapping hand. GSAP moves each layer intact. The phone screen remains HTML in a projected SVG foreignObject, with the camera island excluded from its clip. Recorded META entry details retain the September 25, 2026 expiration, $14.02 alerted premium and $713 underlying. The order review is explicitly illustrative and submits nothing.

This is a short approval test for the new artwork method. Existing recorded Targets, Stops and Session Exits examples remain selectable. It does not claim a complete photographic trade sequence. The two PNG assets total about 2.5 MB and load only when the lazy iframe enters the homepage preload margin. Contact checks verify the actual index pad against both live controls across desktop and compact mobile layouts. Reduced motion provides a static explanatory summary.


## Approved photographic artwork in all recorded stories

The homepage returns to three groups: Targets, Stops and Session Exits. Each of the six stories uses the approved transparent holding and tapping artwork. Both photographs keep a uniform scale and intact anatomy. The supporting hand travels with the phone throughout pickup, reading, account interaction and setdown. The right index follows a continuous reach, press and retreat for all six entry/exit contacts.

The existing SVG screen content projects onto the photograph’s blank glass. The camera island remains uncovered. The same screen projection maps every tap target; tests compare the actual index pad with the projected screen point. Recorded contracts, entry prices, alerted premiums, exit reasons, candle OHLC, TP updates and their original story times remain intact. Account order actions remain illustrations. No numerical stop threshold or historical fill is invented.

The photographic assets are shared browser-cached resources across stories. Mobile retains the compact route, phone and context layout driven by one story timeline. Reduced-motion summaries, offscreen pause and automatic progression remain. The archived standalone motion proof is no longer an extra homepage tab.


## Explicit pickup and release

A matching generated phone-only plate now appears during resting periods. An SVG alpha mask separates the approved left hand from its phone for the approach and withdrawal; the original photographic grip and right tapping hand remain intact. The left hand reaches in, establishes its grip, then lifts the phone from a smaller angled resting pose. After entry and again after the final close, the right hand retreats, the phone settles, and the left hand releases and withdraws. The phone and coded screen remain on the desk between alerts. Timing fits the existing six story clocks without changing recorded trade data or alert/chart milestones. The additional transparent resting image is shared and cached across stories.


## Complete release palm
The moving hand no longer uses a phone-shaped alpha mask. A separate generated left-hand plate reconstructs the full palm and softly curled fingers. It stays behind the resting phone during approach and withdrawal. The approved holding and tapping plates remain unchanged. Regression checks verify opaque palm samples and reject a masked release image.


## Reference-based native Telegram phone UI
Phone screens now use the actual crest.webp, ticker | BCS channel header, slate-blue bubbles, pink sender label, date separators and broadcast field modeled on the owner’s Telegram screenshot. Close messages use contract closed, the saved exit_reason and Current Price. The verified existing chart is referenced above each close message and clipped inside its attachment frame. TP lock-screen previews follow the reference’s has reached TP LEVEL wording and current-price label. No audience or engagement counts are invented. Saved story records remain authoritative; the SPY769 screenshot is a format reference, not a replacement for the existing trade facts. Entry fields retain saved contract, expiry, alerted premium and underlying price. The approved hand assets and all story timings stay intact.


## Vector screen clarity while lifting
Removed the device-base drop-shadow filter from the whole photographic phone. That filter flattened the coded text and chart into an offscreen raster surface during scaling, making clarity change through pickup and transitions. The separate desk shadow remains. Screen text requests geometricPrecision; the screen, actual crest and chart remain vector/image layers without any filtered SVG ancestor. Reviewed before/after captures at 2x mobile pixel density during both lifts and channel transitions.
