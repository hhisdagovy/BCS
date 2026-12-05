// Live and realized P&L blocks for the signal card (extracted from
// backend-signals.js). buildLiveReturnBlock is the open-trade Contract
// Value shell; buildRealizedPnlBlock is the closed-trade realized P&L.
// This file owns both blocks so a P&L change and a card change no longer
// collide in backend-signals.js.
//
// Loaded before backend-signals.js (see lazy-widget-loader.js) and exposed
// as window.BCSPnlBlocks. Helpers the blocks need from the main file are
// passed in as `h` (escapeHtml, signalIsClosed) so this file stays a pure
// function of its arguments.
(function () {
    /* Shell only — numbers are painted in by _paintLiveReturns so a 60s quote
     * tick never has to re-render the card (which would reset the carousel). */
    /* No contracts control (Hamza 2026-11-30): clients do not adjust a
     * quantity, so this block keeps only the value, the percent, and the
     * Open P&L total, all per contract. */
    function buildLiveReturnBlock(s, h) {
        if (h.signalIsClosed(s)) return '';
        var id = h.escapeHtml(s.id != null ? String(s.id) : '');

        return '<div class="sig-live-block" data-live-for="' + id + '">' +
            '<div class="sig-live-head">' +
                '<span class="sig-live-label">Contract Value Now</span>' +
                '<button type="button" class="sig-live-tag" data-live-explain aria-expanded="false" title="How this is calculated">' +
                    'Modeled <img class="bcs-icon" src="/assets/icons/info.svg" width="24" height="24" alt="" aria-hidden="true">' +
                '</button>' +
            '</div>' +
            '<div class="sig-live-main">' +
                '<span class="sig-live-value" data-live-value>—</span>' +
                '<span class="sig-live-pct" data-live-pct></span>' +
            '</div>' +
            '<div class="sig-live-total-wrap">' +
                '<span class="sig-live-total-label">Open P&amp;L</span>' +
                '<span class="sig-live-total" data-live-total></span>' +
            '</div>' +
            '<p class="sig-live-note" data-live-note hidden></p>' +
            '<p class="sig-live-explain" data-live-explain-text hidden></p>' +
        '</div>';
    }

    /* ── Realized P&L block (closed trades) ─────────────────────────────
     * The closed-trade counterpart of buildLiveReturnBlock, which returns
     * '' for closed signals. Shows the engine's realized P&L, dollars per
     * contract, straight from the row. realized_pnl exists only when both
     * premium legs are real (engine PR #131), so a number here is always
     * a real number; a modeled trade carries null and gets no block.
     * Layout (Hamza 2026-11-30): two columns, each number with its
     * label directly above it: "Exit Premium" over the exit premium
     * on the left, "Realized P&L" over the P&L on the right. The
     * numbers never move; only the labels sit above their own number.
     * No source line in the card; the detail panel still shows it.
     * Static at build time, no quote tick involved. */
    function buildRealizedPnlBlock(s, h) {
        if (!h.signalIsClosed(s)) return '';
        var pnl = s.realized_pnl;
        if (pnl == null || pnl === '' || isNaN(Number(pnl))) return '';
        var n = Number(pnl);
        var color = n > 0 ? '#4ade80' : (n < 0 ? '#f87171' : 'rgba(255,255,255,0.85)');
        // Same minus sign (U+2212) as the dashboard journal P&L and the
        // history KPI, so a loss reads the same on every surface.
        var signed = (n >= 0 ? '+' : '−') + '$' + Math.abs(n).toFixed(2);
        // The exit premium is real whenever realized_pnl is (engine
        // invariant), but guard anyway: without it the block shows
        // only the P&L column, still on the right.
        var exit = s.exit_premium_real;
        var exitCol = (exit != null && exit !== '' && !isNaN(Number(exit)))
            ? '<div class="sig-realized-col">' +
                '<span class="sig-live-label">Exit Premium</span>' +
                '<span class="sig-live-exit">$' + Number(exit).toFixed(2) + '</span>' +
            '</div>'
            : '';
        return '<div class="sig-live-block sig-realized">' +
            exitCol +
            '<div class="sig-realized-col sig-realized-col-right">' +
                '<span class="sig-live-label">Realized P&amp;L</span>' +
                '<span class="sig-live-value" style="color:' + color + '">' + signed + '</span>' +
            '</div>' +
        '</div>';
    }

    window.BCSPnlBlocks = { buildLiveReturnBlock: buildLiveReturnBlock, buildRealizedPnlBlock: buildRealizedPnlBlock };
})();
