// One sliding control language for the member area. A choice sits in
// a recessed channel, the glass bead slides to it on the homepage
// easing, and a finger can drag the bead itself: it follows with a
// little weight, then settles into the nearest choice on release.
// Tapping and keyboard keep their native behavior. A choice that
// arrives from data places instantly, because data arriving is not a
// member choosing. Measurements happen on a press, a drag start, or
// a resize, never per frame; the drag itself only writes transform.
//
// A channel wider than its box (the ticker tape, the desk nav on a
// phone) has two horizontal gestures, and they cannot both own a
// swipe. The first build gave every swipe to the bead, so the tape
// itself never scrolled: a member swiping for the tickers off the
// right edge changed ticker instead, and the rest of the fleet was
// unreachable. The split now follows the recipe's own words. A
// finger drags the bead itself, starting on the chosen segment.
// Anywhere else, the swipe is the browser's own scrolling, with
// its momentum, because nothing hand-rolled feels as inevitable.

const still = matchMedia('(prefers-reduced-motion: reduce)');
const attached = new WeakSet();

const isActive = (el) =>
  el.getAttribute('aria-pressed') === 'true' ||
  el.getAttribute('aria-selected') === 'true' ||
  el.getAttribute('aria-current') === 'page' ||
  el.classList.contains('active') ||
  el.classList.contains('sf-tf-active') ||
  el.classList.contains('is-active');

export function attachSlidingBead(container, itemSelector = ':scope > button, :scope > a') {
  if (!container || attached.has(container)) return;
  attached.add(container);
  container.dataset.slidingBead = '';

  const bead = document.createElement('span');
  bead.className = 'dd-glass-bead';
  bead.setAttribute('aria-hidden', 'true');
  container.prepend(bead);

  let baseW = 0;
  let baseH = 0;
  let placed = false;
  let dragging = false;
  let userChoiceAt = 0;
  let suppressClickUntil = 0;

  const items = () =>
    [...container.querySelectorAll(itemSelector)].filter(
      (el) => el.offsetWidth > 0 && el.offsetHeight > 0 && !el.disabled && el.getAttribute('aria-disabled') !== 'true',
    );

  const geometry = (el) => ({
    el,
    x: el.offsetLeft,
    y: el.offsetTop,
    w: el.offsetWidth,
    h: el.offsetHeight,
    cx: el.offsetLeft + el.offsetWidth / 2,
    cy: el.offsetTop + el.offsetHeight / 2,
  });

  const paint = (x, y, w, h) => {
    if (!baseW || !baseH) return;
    bead.style.transform =
      `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) ` +
      `scale(${(w / baseW).toFixed(4)}, ${(h / baseH).toFixed(4)})`;
  };

  const scrollableX = () => container.scrollWidth > container.clientWidth + 1;

  // The stylesheet needs to know a channel scrolls before a finger
  // lands, since touch-action is read at the start of a gesture.
  // The position rides along so edge fades only fade an edge that
  // really has more behind it.
  const markScroll = () => {
    container.toggleAttribute('data-glass-scrollable', scrollableX());
    if (!scrollableX()) {
      container.removeAttribute('data-glass-scroll');
      return;
    }
    const max = container.scrollWidth - container.clientWidth;
    container.dataset.glassScroll =
      container.scrollLeft <= 1 ? 'start' : container.scrollLeft >= max - 1 ? 'end' : 'mid';
  };
  let scrollFrame = 0;
  container.addEventListener(
    'scroll',
    () => {
      if (!scrollFrame)
        scrollFrame = requestAnimationFrame(() => {
          scrollFrame = 0;
          markScroll();
        });
    },
    { passive: true },
  );

  // A choice a member just made ends fully in view. Tapping the
  // sliver of a ticker at the faded edge, or dragging the bead
  // past the edge, used to leave the chosen segment half off the
  // tape, which read as the control not finishing its one motion.
  const reveal = (el) => {
    if (!el || !scrollableX()) return;
    const pad = 12;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    let to = null;
    if (left < container.scrollLeft + pad) to = Math.max(0, left - pad);
    else if (right > container.scrollLeft + container.clientWidth - pad)
      to = right - container.clientWidth + pad;
    if (to === null) return;
    container.scrollTo({ left: to, behavior: still.matches ? 'auto' : 'smooth' });
  };

  const place = (instant) => {
    markScroll();
    if (dragging) return;
    const on = items().find(isActive);
    if (!on) {
      container.removeAttribute('data-glass');
      placed = false;
      return;
    }
    const g = geometry(on);
    if (!baseW || !baseH) {
      baseW = g.w;
      baseH = g.h;
      bead.style.width = baseW + 'px';
      bead.style.height = baseH + 'px';
    }
    if (instant || !placed || still.matches) container.dataset.glassInstant = '';
    paint(g.x, g.y, g.w, g.h);
    container.dataset.glass = '';
    placed = true;
    if (container.hasAttribute('data-glass-instant')) {
      requestAnimationFrame(() => container.removeAttribute('data-glass-instant'));
    }
  };

  // Active state changes slide only when a member just chose. The
  // click that caused the change is the evidence; anything else is
  // data landing and places instantly.
  new MutationObserver(() => {
    if (!bead.isConnected) container.prepend(bead);
    place(performance.now() - userChoiceAt > 600);
  }).observe(container, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-pressed', 'aria-selected', 'aria-current', 'class', 'hidden'],
  });
  new ResizeObserver(() => {
    baseW = 0;
    baseH = 0;
    place(true);
  }).observe(container);

  container.addEventListener(
    'click',
    (event) => {
      if (performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      userChoiceAt = performance.now();
      const chosen = event.target.closest?.('button, a');
      if (chosen && container.contains(chosen)) requestAnimationFrame(() => reveal(chosen));
    },
    true,
  );

  let drag = null;
  let dragFrame = 0;

  const nearest = (cx, cy) => {
    let best = null;
    let bestDist = Infinity;
    for (const g of drag.boxes) {
      const d = (g.cx - cx) ** 2 + (g.cy - cy) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = g;
      }
    }
    return best;
  };

  // Size follows the two choices the bead is between, so it grows and
  // shrinks into each segment instead of snapping at the midpoint.
  const sizeAt = (cx, cy) => {
    const sorted = [...drag.boxes].sort(
      (a, b) => (a.cx - cx) ** 2 + (a.cy - cy) ** 2 - ((b.cx - cx) ** 2 + (b.cy - cy) ** 2),
    );
    const [a, b] = sorted;
    if (!b) return a;
    const da = Math.hypot(a.cx - cx, a.cy - cy);
    const db = Math.hypot(b.cx - cx, b.cy - cy);
    const k = da + db ? da / (da + db) : 0;
    return { w: a.w + (b.w - a.w) * k, h: a.h + (b.h - a.h) * k };
  };

  const dragStep = (now) => {
    dragFrame = 0;
    if (!drag || !dragging) return;
    // A scrollable channel (the tape, the desk nav) scrolls itself
    // when the finger reaches an edge, so dragging can still reach
    // every choice while the page behind it never moves.
    const edge = 34;
    if (container.scrollWidth > container.clientWidth + 1) {
      // Deeper into the edge, faster, but never so fast the
      // choices blur past the one the finger wants.
      // Only toward the edge the finger travelled to. A bead
      // grabbed near an edge and dragged back across the tape
      // must not scroll the tape the other way first.
      if (drag.clientX < drag.rect.left + edge && drag.clientX <= drag.startX + 2)
        container.scrollLeft -= 1 + ((drag.rect.left + edge - drag.clientX) / edge) * 4;
      else if (drag.clientX > drag.rect.right - edge && drag.clientX >= drag.startX - 2)
        container.scrollLeft += 1 + ((drag.clientX - (drag.rect.right - edge)) / edge) * 4;
    }
    const targetX = drag.clientX - drag.rect.left + container.scrollLeft - drag.grabX;
    const targetY = drag.clientY - drag.rect.top + container.scrollTop - drag.grabY;
    const dt = Math.min(50, now - drag.last);
    drag.last = now;
    const k = still.matches ? 1 : 1 - Math.exp(-dt / 42);
    drag.cx += (targetX - drag.cx) * k;
    drag.cy += (targetY - drag.cy) * k;
    const boxes = drag.boxes;
    const minCx = Math.min(...boxes.map((b) => b.cx));
    const maxCx = Math.max(...boxes.map((b) => b.cx));
    const minCy = Math.min(...boxes.map((b) => b.cy));
    const maxCy = Math.max(...boxes.map((b) => b.cy));
    drag.cx = Math.max(minCx, Math.min(maxCx, drag.cx));
    drag.cy = Math.max(minCy, Math.min(maxCy, drag.cy));
    const size = sizeAt(drag.cx, drag.cy);
    paint(drag.cx - size.w / 2, drag.cy - size.h / 2, size.w, size.h);
    if (Math.hypot(targetX - drag.cx, targetY - drag.cy) > 0.4 || container.scrollLeft !== drag.lastScroll) {
      drag.lastScroll = container.scrollLeft;
      dragFrame = requestAnimationFrame(dragStep);
    }
  };

  container.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const boxes = items().map(geometry);
    if (boxes.length < 2) return;
    const on = boxes.find((g) => isActive(g.el)) || boxes[0];
    const touched = event.target.closest?.('button, a');
    const onBead = !!touched && touched === on.el && isActive(touched);
    // On a scrolling channel a touch that starts anywhere but the
    // bead belongs to the browser. Claiming it here, even just to
    // watch it, is what kept the tape frozen. A mouse keeps the
    // old behavior, since a wheel already scrolls the channel and
    // a mouse drag has no native scrolling to protect.
    if (event.pointerType !== 'mouse' && scrollableX() && !onBead) return;
    const rect = container.getBoundingClientRect();
    drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      rect,
      boxes,
      // A bead grabbed off center stays grabbed off center, the
      // way a real object does. A drag that starts elsewhere on a
      // fixed channel still calls the bead to the finger.
      grabX: onBead ? event.clientX - rect.left + container.scrollLeft - on.cx : 0,
      grabY: onBead ? event.clientY - rect.top + container.scrollTop - on.cy : 0,
      cx: on.cx,
      cy: on.cy,
      last: performance.now(),
      lastScroll: container.scrollLeft,
    };
    dragging = false;
  });

  container.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.clientX = event.clientX;
    drag.clientY = event.clientY;
    if (!dragging) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.hypot(dx, dy) < 6) return;
      // Direction decides who owns the gesture, and then holds.
      // A real thumb rarely starts perfectly along the channel:
      // the first build judged the gesture at 6px and killed the
      // whole touch if it began even slightly diagonal, so the
      // glass sat frozen under a finger that then travelled
      // straight along the tape for seconds. Now the bead claims
      // any drag that is travelling mostly along the channel,
      // the page only wins on a clearly steep drag, and the
      // shallow middle simply waits for the finger to declare
      // itself instead of being decided against. touch-action
      // pan-y hands the steep case to the browser; this check
      // covers the diagonal middle.
      const xs = drag.boxes.map((b) => b.cx);
      const ys = drag.boxes.map((b) => b.cy);
      const vertical = Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs);
      const along = vertical ? Math.abs(dy) : Math.abs(dx);
      const across = vertical ? Math.abs(dx) : Math.abs(dy);
      if (across >= 18 && across > along * 1.6) {
        drag = null;
        return;
      }
      if (along < 6 || along < across * 0.75) return;
      dragging = true;
      container.dataset.glassDragging = '';
      try {
        container.setPointerCapture?.(event.pointerId);
      } catch {
        // Safari can refuse capture for a touch it is still
        // deciding about. The drag works without it, because the
        // listeners live on the channel the finger started in.
      }
      drag.last = performance.now();
    }
    event.preventDefault();
    if (!dragFrame) dragFrame = requestAnimationFrame(dragStep);
  });

  // Safari belt. touch-action is supposed to keep a horizontal
  // bead drag out of the browser's scrolling hands, but it reads
  // the value off the element the finger actually landed on, and
  // the logo and label inside a segment carried none of their
  // own. The stylesheet now covers the children, and this guard
  // covers a browser that still reaches for the scroll: once a
  // bead drag is travelling along the channel, the touchmove is
  // ours. A steep drag is never prevented, so the page keeps its
  // vertical scroll, including from on top of the bead.
  container.addEventListener(
    'touchmove',
    (event) => {
      if (!drag || event.touches.length !== 1) return;
      if (dragging) {
        event.preventDefault();
        return;
      }
      const touch = event.touches[0];
      const dx = Math.abs(touch.clientX - drag.startX);
      const dy = Math.abs(touch.clientY - drag.startY);
      const xs = drag.boxes.map((b) => b.cx);
      const ys = drag.boxes.map((b) => b.cy);
      const vertical = Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs);
      const along = vertical ? dy : dx;
      const across = vertical ? dx : dy;
      if (along >= 6 && along >= across * 0.75) event.preventDefault();
    },
    { passive: false },
  );

  const endDrag = (event, cancelled) => {
    if (!drag || event.pointerId !== drag.id) return;
    const wasDragging = dragging;
    const boxes = drag.boxes;
    const cx = drag.clientX - drag.rect.left + container.scrollLeft - drag.grabX;
    const cy = drag.clientY - drag.rect.top + container.scrollTop - drag.grabY;
    dragging = false;
    drag = null;
    cancelAnimationFrame(dragFrame);
    dragFrame = 0;
    container.removeAttribute('data-glass-dragging');
    if (!wasDragging) return;
    // The release click the browser fires next is not a second choice.
    suppressClickUntil = performance.now() + 400;
    if (cancelled) {
      place(false);
      return;
    }
    let best = null;
    let bestDist = Infinity;
    for (const g of boxes) {
      const d = (g.cx - cx) ** 2 + (g.cy - cy) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = g;
      }
    }
    if (!best) return;
    userChoiceAt = performance.now();
    if (isActive(best.el)) {
      place(false);
      reveal(best.el);
      return;
    }
    // Let the bead settle under its own transition while the choice
    // lands. The mutation observer would place it again, so the
    // transform is written first and the observer's write agrees.
    paint(best.x, best.y, best.w, best.h);
    suppressClickUntil = 0;
    best.el.click();
    suppressClickUntil = performance.now() + 400;
  };
  container.addEventListener('pointerup', (event) => endDrag(event, false));
  container.addEventListener('pointercancel', (event) => endDrag(event, true));

  place(true);
}

// Every segmented control in the member area, present or arriving
// later. Embedded workspaces fetch their markup, so new channels are
// watched for rather than assumed.
export const SLIDING_SELECTORS = [
  '.dd-switch',
  '.dd-tape',
  '.desk-nav .tab-bar',
  '.equity-period-bar',
  '.hsp-period-bar',
  '.desk-plan-tab-bar',
  '.sf-tf-bar',
  '.dp-cap-filters',
  '.dp-tabs',
  '.pa-year-toggle',
  '.toggle-group',
  '.dp-bucket-seg',
  '.bs-settings-nav',
].join(',');

export function attachSlidingControls(root = document) {
  const scan = () => root.querySelectorAll(SLIDING_SELECTORS).forEach((el) => attachSlidingBead(el));
  scan();
  const host = root === document ? document.body : root;
  if (host) {
    new MutationObserver((records) => {
      const arrived = records.some((r) =>
        [...r.addedNodes].some(
          (n) => n.nodeType === 1 && (n.matches?.(SLIDING_SELECTORS) || n.querySelector?.(SLIDING_SELECTORS)),
        ),
      );
      if (arrived) scan();
    }).observe(host, { childList: true, subtree: true });
  }
}
