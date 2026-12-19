/* The dashboard's two moving parts, and only two.
   A glass bead slides inside each switch and the engine tape when a
   member presses them, and
   a genuinely new alert settles into the list once. Everything else
   rests. Measurements happen on a press or a resize, never on scroll
   and never per frame, because per-frame layout reads were half of
   what the December 18th smoothness audit blamed. */

const still = matchMedia('(prefers-reduced-motion: reduce)');

function beadFor(switchEl, rebuilds = false, activeSelector = 'button[aria-pressed="true"]', watchedAttribute = 'aria-pressed') {
  const bead = document.createElement('span');
  bead.className = 'dd-glass-bead';
  bead.setAttribute('aria-hidden', 'true');
  switchEl.prepend(bead);

  let placed = false;
  const place = (instant) => {
    const on = switchEl.querySelector(activeSelector);
    /* A switch inside a hidden workspace measures zero. Leave the
       pressed button carrying the glass itself until it's really on
       screen, then the bead takes over. */
    if (!on || !on.offsetWidth) { switchEl.removeAttribute('data-glass'); placed = false; return; }
    if (instant || !placed) switchEl.dataset.glassInstant = '';
    bead.style.width = on.offsetWidth + 'px';
    bead.style.height = on.offsetHeight + 'px';
    bead.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
    switchEl.dataset.glass = '';
    placed = true;
    if (switchEl.hasAttribute('data-glass-instant')) {
      requestAnimationFrame(() => switchEl.removeAttribute('data-glass-instant'));
    }
  };

  new MutationObserver(() => place(false))
    .observe(switchEl, { subtree: true, attributes: true, attributeFilter: [watchedAttribute] });
  if (rebuilds) {
    /* The tape rebuilds its buttons when the member's access answer
       lands, which would take the bead with it. Put it back and place
       it instantly: data arriving isn't a choice, so it doesn't get
       to slide. Buttons added later shift the others, and the same
       instant placement keeps the bead honest. */
    new MutationObserver(() => {
      if (!bead.isConnected) switchEl.prepend(bead);
      placed = false;
      place(true);
    }).observe(switchEl, { childList: true });
  }
  new ResizeObserver(() => place(true)).observe(switchEl);
  place(true);
}

document.querySelectorAll('#dd-overview-workspace .dd-switch').forEach(el => beadFor(el));
const tape = document.getElementById('db-watch-list');
if (tape) beadFor(tape, true);

/* The desk nav asked for the same slide. It arrives with the embedded
   desk, after this script runs, and its buttons can be rebuilt when
   the desk refreshes, so it gets the tape's treatment: watch for the
   channel to appear, keep the bead alive across rebuilds, and place
   it instantly then, because a rebuild is data arriving, not a member
   choosing. A press moves the active class, and that is the only
   thing that gets to slide. Measurements stay on the press and the
   resize, never on scroll and never per frame. */
function beadDeskNav() {
  const bar = document.querySelector('#dd-embedded-desk .desk-nav .tab-bar:not([data-beaded])');
  if (!bar) return;
  bar.dataset.beaded = '';
  beadFor(bar, true, 'button.active', 'class');
}
beadDeskNav();
const deskSlot = document.getElementById('dd-history-content');
if (deskSlot) new MutationObserver(beadDeskNav).observe(deskSlot, { childList: true, subtree: true });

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
      { opacity: 0, transform: 'translateY(-6px)', backgroundColor: 'rgba(215,184,135,.14)' },
      { opacity: 1, transform: 'none', backgroundColor: 'rgba(215,184,135,.14)', offset: .35 },
      { opacity: 1, transform: 'none', backgroundColor: 'transparent' },
    ], { duration: 1400, easing: 'cubic-bezier(.22,1,.36,1)' }));
  }).observe(list, { childList: true });
}
