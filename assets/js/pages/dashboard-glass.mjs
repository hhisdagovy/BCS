/* The dashboard's moving parts, and only these. Every segmented
   control carries the shared sliding bead, drag included, and a
   genuinely new alert settles into the list once. Everything else
   rests. Measurements happen on a press, a drag start, or a resize,
   never on scroll and never per frame, because per-frame layout
   reads were half of what the December 18th smoothness audit
   blamed. The bead itself lives in sliding-bead.mjs, shared with
   the standalone desk and settings so the language cannot drift. */
import { attachSlidingControls } from './sliding-bead.mjs?v=20261219-slide1';

const still = matchMedia('(prefers-reduced-motion: reduce)');
attachSlidingControls(document);

/* A new alert should feel inevitable, not announced. The list only
   rebuilds when its signature changes, and a filter press rebuilds it
   too, so this remembers every key it has seen and animates a key
   only the first time it appears after the first real render. Rows
   that were already there never move, and a refresh that changes
   nothing changes nothing. */
const list = document.getElementById('dd-alert-list');
if (list && !still.matches) {
  const seen = new Set();
  let firstRender = true;
  new MutationObserver(() => {
    const rows = [...list.querySelectorAll('[data-alert-key]')];
    if (!rows.length) return;
    const fresh = rows.filter(r => !seen.has(r.dataset.alertKey));
    rows.forEach(r => seen.add(r.dataset.alertKey));
    if (firstRender) { firstRender = false; return; }
    /* A filter change surfaces several known-in-spirit rows at once.
       One or two arrivals is a live alert; more is navigation. */
    if (fresh.length > 2) return;
    fresh.forEach(row => row.animate([
      { opacity: 0, transform: 'translateY(-6px)' },
      { opacity: 1, transform: 'none', offset: .35 },
      { opacity: 1, transform: 'none' },
    ], { duration: 1400, easing: 'cubic-bezier(.22,1,.36,1)' }));
  }).observe(list, { childList: true });
}
