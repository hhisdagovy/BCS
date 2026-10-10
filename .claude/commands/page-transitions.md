# /page-transitions — Manage page transition animations

The shared global.css opts into native same-origin cross-document View Transitions.
The outgoing view stays visible until the destination is ready, then content crossfades
for 180ms. nav.nav-premium uses the bcs-navigation transition name so the header does
not fade with the page. Navigation is native; no click interception or artificial wait.

Files:
- assets/css/global.css: @view-transition and named snapshot styles.
- assets/js/nav-component.js: synchronous header injection and legacy curtain flag cleanup.

Checks:
- No bcs-pt-iris overlay or page-transitions.js loader.
- Same-origin navigation creates a ViewTransition in supporting browsers.
- Back/forward, modified clicks, downloads, external links and auth redirects stay native.
- Reduced motion disables the transition. Unsupported browsers navigate normally.
- Preserve the shared bcs-animations.js loader when changing the nav injector.

Never replace native page loading with partial DOM swaps that bypass page scripts or auth.
