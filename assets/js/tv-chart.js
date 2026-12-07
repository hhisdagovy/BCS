/* tv-chart.js
 * Shared TradingView embed for every signal detail surface on bluechipsignals.online.
 *
 * Single export: window.bcsTVChartHtml(ticker) -> string
 * (empty string when the ticker is missing or invalid).
 *
 * Used by: signal-history.html (inline row expansion through signal-detail.js,
 *           plus the per-ticker stats popup), dashboard.html (carousel detail
 *           panel through signal-detail.js), dashboard-v2.html (signal detail modal).
 *
 * Embed config matches the Mission Control PREDICT detail sheet: dark theme,
 * daily interval, America/New_York timezone, symbol changing and the drawing
 * toolbar enabled.
 */
(function () {
    'use strict';

    var STYLE_DONE = false;

    /* Exchange per engine symbol, same mapping as Mission Control. */
    var EXCHANGES = {
        SPY: 'AMEX', QQQ: 'NASDAQ', AAPL: 'NASDAQ', AMZN: 'NASDAQ',
        META: 'NASDAQ', TSLA: 'NASDAQ', NVDA: 'NASDAQ', AVGO: 'NASDAQ',
        PLTR: 'NASDAQ', COIN: 'NASDAQ', GOOGL: 'NASDAQ', MSFT: 'NASDAQ',
        AMD: 'NASDAQ', NFLX: 'NASDAQ', JPM: 'NYSE', CRM: 'NYSE',
        BABA: 'NYSE', TSM: 'NYSE', ORCL: 'NYSE', SPCX: 'AMEX'
    };

    function cleanTicker(t) {
        var s = String(t || '').toUpperCase().trim();
        return /^[A-Z]{1,6}$/.test(s) ? s : '';
    }

    function embedUrl(sym, options) {
        var q = encodeURIComponent((EXCHANGES[sym] || 'NASDAQ') + ':' + sym);
        return 'https://www.tradingview.com/widgetembed/?symbol=' + q
            + '&interval=' + (options && options.interval === '5' ? '5' : 'D') + '&theme=dark&style=1&locale=en&timezone=America/New_York'
            + '&withdateranges=1&hidesidetoolbar=0&allow_symbol_change=1&saveimage=1';
    }

    function injectStyle() {
        if (STYLE_DONE) return;
        STYLE_DONE = true;
        var el = document.createElement('style');
        el.setAttribute('data-source', 'bcs-tv-chart');
        el.textContent =
            '.bcs-tv-chart{margin:0 0 1rem;}'
            + '.bcs-tv-chart-label{font-size:0.7rem;font-weight:700;letter-spacing:0.08em;'
            + 'text-transform:uppercase;color:rgba(255,255,255,0.45);margin-bottom:0.5rem;}'
            + '.bcs-tv-chart iframe{width:100%;height:clamp(360px,52svh,560px);'
            + 'border:1px solid rgba(255,255,255,0.1);border-radius:12px;'
            + 'background:#0d1117;display:block;}';
        document.head.appendChild(el);
    }

    window.bcsTVChartHtml = function (ticker, options) {
        var sym = cleanTicker(ticker);
        if (!sym) return '';
        injectStyle();
        return '<div class="bcs-tv-chart">'
            + '<div class="bcs-tv-chart-label">Live chart</div>'
            + '<iframe src="' + embedUrl(sym, options) + '" title="' + sym + ' chart" '
            + 'loading="lazy" frameborder="0" allowtransparency="true"></iframe>'
            + '</div>';
    };
})();
