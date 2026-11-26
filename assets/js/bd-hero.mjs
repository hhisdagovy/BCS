/* The Briefing Desk — generated hero art.
   Deterministic per briefing (edition + date + lead ticker): every issue gets
   its own masthead image without external assets. Pure module, no DOM. */

const TICKER_ACCENT = {
    AAPL: '#9fb8d8',
    AMZN: '#e0a35f',
    META: '#6ea8e8',
    NVDA: '#86c98e',
    SPY:  '#E2CFB5',
    TSLA: '#e88a8a',
    QQQ:  '#b9a7e8',
    CRM:  '#5b8fd8',
    SPCX: '#b39ddb',
    MSFT: '#8ecae6',
    GOOGL:'#e8c96a'
};
const GOLD = '#b3a17d';

function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
}

/* Small deterministic hash so the same briefing always renders the same art. */
function hashCode(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return Math.abs(h);
}

export function leadTicker(briefing) {
    const list = (briefing && briefing.tickers && briefing.tickers.length)
        ? briefing.tickers : ['SPY'];
    /* Same slug always picks the same ticker, but issues differ from each other */
    const seed = hashCode(String(briefing && briefing.slug || 'desk'));
    return String(list[seed % list.length]).toUpperCase();
}

export function heroAccent(briefing) {
    return TICKER_ACCENT[leadTicker(briefing)] || GOLD;
}

/**
 * Build the hero SVG for a briefing.
 * opts.height: viewBox height (400 = wide article banner, 560 = index card).
 * Restrained by design: flat dark panel, hairline grid, outlined ticker
 * monogram. Decorative only — no chart lines that could read as price data.
 */
export function heroSvg(briefing, opts = {}) {
    const H = opts.height || 400;
    const W = 1200;
    const tk = leadTicker(briefing);
    const accent = TICKER_ACCENT[tk] || GOLD;
    const seed = hashCode(String(briefing && briefing.slug || tk));
    const edition = briefing && briefing.edition === 'postmarket' ? 'POST-MARKET' : 'MORNING';

    /* Grid of vertical hairlines, one accented column driven by the seed */
    const cols = 12;
    const accentCol = seed % cols;
    let grid = '';
    for (let i = 1; i < cols; i++) {
        const x = (W / cols) * i;
        const isAccent = i === accentCol;
        grid += '<line x1="' + x + '" y1="0" x2="' + x + '" y2="' + H + '" stroke="'
            + (isAccent ? accent : GOLD) + '" stroke-opacity="' + (isAccent ? 0.22 : 0.07)
            + '" stroke-width="1"/>';
    }
    grid += '<line x1="0" y1="' + (H - 56) + '" x2="' + W + '" y2="' + (H - 56)
        + '" stroke="' + GOLD + '" stroke-opacity="0.14" stroke-width="1"/>';

    /* Row of session tick marks along the baseline (fixed heights, decorative) */
    const heights = [10, 18, 8, 22, 14, 26, 12, 20, 9, 16, 24, 11];
    let ticks = '';
    for (let i = 0; i < heights.length; i++) {
        const x = 60 + i * 26;
        const h = heights[(i + seed) % heights.length];
        ticks += '<rect x="' + x + '" y="' + (H - 56 - h) + '" width="3" height="' + h
            + '" fill="' + (i === (seed % heights.length) ? accent : GOLD)
            + '" fill-opacity="' + (i === (seed % heights.length) ? 0.85 : 0.3) + '"/>';
    }

    const monoSize = Math.round(H * 0.78);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H
        + '" preserveAspectRatio="xMidYMid slice" role="img" aria-label="'
        + esc(tk) + ' ' + esc(edition.toLowerCase()) + ' briefing artwork">'
        + '<rect width="' + W + '" height="' + H + '" fill="#070a10"/>'
        + grid + ticks
        + '<text x="' + (W - 48) + '" y="' + (H - 72) + '" text-anchor="end" '
        + 'font-family="Newsreader, Georgia, serif" font-weight="500" font-size="' + monoSize + '" '
        + 'fill="none" stroke="' + accent + '" stroke-opacity="0.30" stroke-width="1.5" '
        + 'letter-spacing="-0.02em">' + esc(tk) + '</text>'
        + '<rect x="48" y="44" width="34" height="3" fill="' + accent + '" fill-opacity="0.9"/>'
        + '<text x="48" y="76" font-family="\'IBM Plex Mono\', Menlo, monospace" font-size="17" '
        + 'letter-spacing="4" fill="' + GOLD + '" fill-opacity="0.85">' + esc(edition) + ' EDITION</text>'
        + '<rect x="0.5" y="0.5" width="' + (W - 1) + '" height="' + (H - 1)
        + '" fill="none" stroke="' + GOLD + '" stroke-opacity="0.18"/>'
        + '</svg>';
}
