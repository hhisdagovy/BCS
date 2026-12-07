// Progress dots for the signal card (extracted from backend-signals.js).
// Four dots: TP1, TP2, TP3, STOP. Each dot carries its level price above
// the circle; the price is always the planned target from play_tp1 /
// play_tp2 / play_tp3 / play_stop. This file owns the dots so a dots change
// and a card change no longer collide in backend-signals.js.
//
// Loaded before backend-signals.js (see lazy-widget-loader.js) and exposed
// as window.BCSProgressDots. Helpers the dots need from the main file are
// passed in as `h` (escapeHtml, fmtMoney, formatSignalDateParts,
// directionalPct) so this file stays a pure function of its arguments.
(function () {
    /* Shared progress flags: which targets hit, whether the stop fired,
     * whether the trade reached a terminal state. buildProgressDots reads
     * these flags, so the dots never disagree with the story. */
    function progressFlags(s, statusMeta) {
        var statusLower = String(s.status || '').toLowerCase();
        var reason = String(s.exit_reason || '').toLowerCase();
        return {
            tp1Done: !!s.tp1_at || statusLower.indexOf('tp1') !== -1 || statusLower.indexOf('tp2') !== -1 || reason.indexOf('tp1') !== -1 || reason.indexOf('tp2') !== -1 || reason.indexOf('tp3') !== -1,
            tp2Done: !!s.tp2_at || statusLower.indexOf('tp2') !== -1 || reason.indexOf('tp2') !== -1 || reason.indexOf('tp3') !== -1,
            tp3Done: reason.indexOf('tp3') !== -1 || !!s.tp3_at,
            stopDone: statusMeta.dataStatus === 'stopped',
            terminalDone: !!s.closed_at || s.exit_price != null || statusMeta.dataStatus === 'closed' || statusMeta.dataStatus === 'stopped' || !!s.exit_reason
        };
    }

    /* ── Progress dots ────────────────────────────────────────────────
     * Four dots: TP1, TP2, TP3, STOP. A TP dot fills green when its
     * target hit and stays a hollow outline until then; the stop dot
     * fills red only when the stop actually fired, so a TP3 close still
     * shows a hollow red stop. Tapping a dot shows one detail line under
     * the dots: step, price, time, and the signed percent vs entry. An
     * unhit dot reads "TP1 · not hit yet", no target price is invented
     * for a step that has not happened. Default selection is the latest
     * reached step, else TP1. On desktop the dots sit top-right next to
     * the entry/exit prices; on phones they sit below the stat grid.
     * Each dot carries its level price ABOVE the circle (Hamza 2026-12-02,
     * corrected 2026-12-03): the price is ALWAYS the PLANNED target from
     * play_tp1/play_tp2/play_tp3/play_stop, the level the trade is trying
     * to get to. It never flips to the actual price after a hit; the dot
     * itself turns green to show the hit, and the tap detail line carries
     * the actual price that happened. A dash means the engine never sent
     * the plan, never a reconstructed level. */
    function progDotDetail(s, dot, h) {
        if (!dot.done) return { key: dot.key + ' · not hit yet', price: '', when: '', pct: '', pctCls: '' };
        var parts = h.formatSignalDateParts(dot.at);
        var when = parts ? parts.date.replace(/, \d{4}$/, '') + ', ' + parts.time : '';
        var pct = h.directionalPct(s, dot.price);
        return {
            key: dot.key,
            price: h.fmtMoney(dot.price),
            when: when,
            pct: pct == null ? '' : (pct >= 0 ? '+' : '-') + Math.abs(pct).toFixed(2) + '%',
            pctCls: pct == null ? '' : (pct >= 0 ? 'pos' : 'neg')
        };
    }

    function buildProgressDots(s, statusMeta, h) {
        var flags = progressFlags(s, statusMeta);
        var dots = [
            { key: 'TP1', price: s.tp1_price, at: s.tp1_at, done: flags.tp1Done, level: s.play_tp1 },
            { key: 'TP2', price: s.tp2_price, at: s.tp2_at, done: flags.tp2Done, level: s.play_tp2 },
            { key: 'TP3', price: s.tp3_price != null ? s.tp3_price : (flags.tp3Done ? s.exit_price : null), at: s.tp3_at || s.closed_at, done: flags.tp3Done, level: s.play_tp3 },
            { key: 'STOP', price: flags.stopDone ? s.exit_price : null, at: flags.stopDone ? s.closed_at : null, done: flags.stopDone, stop: true, level: s.play_stop }
        ];
        var selected = 0;
        dots.forEach(function (d, i) { if (d.done) selected = i; });
        var id = h.escapeHtml(s.id != null ? String(s.id) : '');
        return '<div class="sig-progress-dots" data-prog-for="' + id + '">' +
            '<div class="sig-progress-dotrow">' +
                dots.map(function (d, i) {
                    var detail = progDotDetail(s, d, h);
                    var cls = 'sig-prog-dot' + (d.stop ? ' sig-prog-stop' : '') + (d.done ? ' done' : ' pending') + (i === selected ? ' selected' : '');
                    var aria = detail.key + (detail.price ? ' ' + detail.price : '') + (detail.when ? ' ' + detail.when : '') + (detail.pct ? ' ' + detail.pct : '');
                    var level = d.level != null ? h.fmtMoney(d.level) : '—';
                    return '<button type="button" class="' + cls + '" data-prog-dot="' + d.key + '"' +
                        ' data-prog-key="' + h.escapeHtml(detail.key) + '"' +
                        ' data-prog-price="' + h.escapeHtml(detail.price) + '"' +
                        ' data-prog-when="' + h.escapeHtml(detail.when) + '"' +
                        ' data-prog-pct="' + h.escapeHtml(detail.pct) + '"' +
                        ' data-prog-pct-cls="' + detail.pctCls + '"' +
                        ' aria-label="' + h.escapeHtml(aria) + '">' +
                        '<span class="sig-prog-price">' + level + '</span>' +
                        '<span class="sig-prog-mark"></span>' +
                        '<span class="sig-prog-label">' + d.key + '</span>' +
                    '</button>';
                }).join('') +
            '</div>' +
        '</div>';
    }

    window.BCSProgressDots = { buildProgressDots: buildProgressDots };
    window.BCSProgressDots.progressFlags = progressFlags;
})();
