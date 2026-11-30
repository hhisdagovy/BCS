/* signal-page-verdicts.js — refresh the track-record strip on a signal
 * page from the published verdicts file.
 *
 * The strip markup ships with the numbers baked in at build time (from
 * assets/data/verdicts.json), so the page shows a record even before this
 * runs. This script fetches /assets/data/verdicts.json (same origin) and
 * swaps in the freshest numbers when the fetch succeeds. If the fetch
 * fails, the baked-in numbers stay and nothing breaks.
 *
 * The strip element carries data-verdict-symbol="TSLA" (or SPY). Each
 * number cell carries a data-verdict-field attribute naming the field it
 * shows (n, tp1_rate, tp2_rate, tp3_rate, stop_rate, last20_wins,
 * window, verdict, generated_at_et). Rates render as percentages with
 * one decimal. The strip never shows a dollar profit factor: the trade
 * log records no option exit premium, so none exists for live trades.
 */
(function () {
    const strip = document.querySelector('[data-verdict-symbol]');
    if (!strip) return;
    const symbol = strip.getAttribute('data-verdict-symbol');
    const pct = (v) => (typeof v === 'number' ? (v * 100).toFixed(1) + '%' : '—');
    fetch('/assets/data/verdicts.json', { cache: 'no-store' })
        .then((res) => { if (!res.ok) throw new Error('verdicts fetch failed'); return res.json(); })
        .then((data) => {
            const e = data && data.engines && data.engines[symbol];
            if (!e) return;
            const set = (field, text) => {
                const el = strip.querySelector(`[data-verdict-field="${field}"]`);
                if (el) el.textContent = text;
            };
            set('n', e.n != null ? String(e.n) : '—');
            set('tp1_rate', pct(e.tp1_rate));
            set('tp2_rate', pct(e.tp2_rate));
            set('tp3_rate', pct(e.tp3_rate));
            set('stop_rate', pct(e.stop_rate));
            set('last20_wins', e.last20_wins != null ? String(e.last20_wins) : '—');
            set('window', e.window || '—');
            set('verdict', e.verdict || '—');
            set('generated_at_et', data.generated_at_et || '—');
        })
        .catch(() => { /* baked-in numbers stay */ });
})();
