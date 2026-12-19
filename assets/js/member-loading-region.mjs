// Holding a region while its data is on the way, December 19th, 2026.
// member-loading.mjs owns the timing and the shapes. This owns the
// plumbing every caller would otherwise repeat: the real content goes
// away at once, so nobody reads a zero or an empty state that hasn't
// earned it yet, the skeleton lands in its place only if the load is
// slow enough to need one, and the content comes back whole when the
// data does. A failure settles into the shared error card in the same
// slot, never into a skeleton that waits forever.
//
// The hidden elements keep their listeners, ids, and whatever a render
// painted into them while they were away, which is why this hides
// instead of replacing markup. Inline display does the hiding, because
// several of these regions have tab code that flips the hidden
// attribute on its own schedule.
import { loadingGate } from '/assets/js/member-loading.mjs';

export function holdRegion(elements, markup) {
    const held = elements.filter(Boolean);
    if (!held.length) return null;
    const slot = document.createElement('div');
    slot.dataset.bcsLoadSlot = '';
    slot.style.display = 'grid';
    slot.style.gap = '18px';
    held[0].before(slot);
    const prior = held.map(el => el.style.display);
    held.forEach(el => { el.style.display = 'none'; });
    const gate = loadingGate(() => { slot.innerHTML = markup; });
    let settled = false;
    return {
        slot,
        // The data landed. Give the region back, respecting the gate's
        // hold so a skeleton that barely showed doesn't strobe.
        async release() {
            if (settled) return;
            settled = true;
            await gate.done();
            slot.remove();
            held.forEach((el, i) => { el.style.display = prior[i]; });
        },
        // The load died with nothing honest to show. The error card
        // takes the slot and the content stays away, because empty
        // chrome under an error still reads as an empty account.
        async fail(html, onRetry) {
            settled = false;
            await gate.done();
            slot.innerHTML = html;
            const retry = slot.querySelector('[data-bcs-retry]');
            if (retry && onRetry) retry.addEventListener('click', onRetry, { once: true });
        },
        // A retry is running in this same slot. Back to the skeleton,
        // straight away this time, since the member just asked for it
        // and already knows the region is empty.
        again() {
            slot.innerHTML = markup;
        },
    };
}

// The small waits inside a card that already has its heading and its
// data, where a whole sheet from loadingMarkup would read as a card
// inside a card. Same rows, same sweep, no sheet around them.
export function skeletonRows(count, label) {
    const row = '<div class="bcs-load-row">'
        + '<i class="bcs-skeleton"></i>'.repeat(4) + '</div>';
    return `<div class="bcs-load" role="status" aria-label="${label}">`
        + `<div class="bcs-load-rows" aria-hidden="true">${row.repeat(count)}</div></div>`;
}
