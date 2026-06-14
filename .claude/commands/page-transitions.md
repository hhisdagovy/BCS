# /page-transitions — Manage page transition animations

Configure, restyle, or diagnose the site-wide page transition system.

## How it works

`nav-component.js` synchronously injects `#bcs-pt-overlay` (a full-viewport dark div)
at the top of `<body>` on every page, then async-loads `assets/js/page-transitions.js`.

The overlay starts at `opacity:1` (covering the page during the initial HTML parse).
Once the DOM is ready, the JS fades it out. Clicking any same-origin link fades it
back in before the browser navigates — no "teleport" between pages.

Files:
- `assets/js/page-transitions.js` — JS engine (timing, click interception, bfcache)
- `assets/css/global.css` — `#bcs-pt-overlay` base styles + reduced-motion guard
- `assets/js/nav-component.js` — injection point (after `var base = ...`)

## Subcommands

### /page-transitions check
Audit the three files above. Confirm:
1. `#bcs-pt-overlay` injection block is present in `nav-component.js`
2. `#bcs-pt-overlay` CSS rule exists in `global.css` with `display:none` under `prefers-reduced-motion`
3. `page-transitions.js` exists and exports correct enter/exit logic
4. No pages hard-code `overflow:hidden` on body (which would clip the fixed overlay)

### /page-transitions restyle [style]
Change the transition visual. Supported styles:
- `dark` (default) — solid `#050810` curtain (current)
- `gold` — `linear-gradient(135deg, #050810, rgba(179,161,125,0.18), #050810)` diagonal shimmer
- `blur` — frosted glass: `backdrop-filter:blur(12px); background:rgba(5,8,16,0.85)`
- `slide-up` — page slides 40px up on exit, slides in from below on enter (uses transform)

To restyle: edit `#bcs-pt-overlay` in `global.css` and adjust `page-transitions.js`
if transform-based (slide-up requires animating both opacity and translateY).

### /page-transitions timing [exit-ms] [enter-ms]
Update `EXIT_MS` and `ENTER_MS` at the top of `page-transitions.js`.
Recommended range: exit 180–300ms, enter 300–500ms. Exit must feel instant;
enter can breathe a little longer. Keep both under 500ms or users notice lag.

### /page-transitions disable
1. Remove the `#bcs-pt-overlay` injection block from `nav-component.js`
2. Remove the `#bcs-pt-overlay` CSS section from `global.css`
3. Delete `assets/js/page-transitions.js`

## Rules (never break these)

- `pointer-events: all` only when the overlay is opaque (exiting); always `none` when transparent
- Never `overflow: hidden` — CLAUDE.md bans it; the overlay uses `position: fixed; inset: 0`
- `@media (prefers-reduced-motion: reduce)` guard must always be present in global.css
- Auth redirects use `window.location.href` directly — they bypass click interception by design
- Overlay z-index (99999) must stay above the nav (z-index ~1000)
- Do not intercept `target="_blank"`, modifier-key clicks, hash links, or external links
