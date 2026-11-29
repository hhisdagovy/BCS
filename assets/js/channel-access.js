/**
 * Signal channel visibility by membership (Hamza 2026-11-28).
 *
 * Who sees which channels on the dashboard:
 * - Admin / staff: every channel, live and shadow (all 20).
 * - Bundle plan: all of the live channels (the 9 live engines).
 * - Single plan: only the one channel they paid for (their allowedTicker).
 * - No plan / pending channel selection: every channel, as today; the signal
 *   feed itself stays blocked (tickerFilter '__NO_ACCESS__') until they pick.
 *
 * This module is pure (no imports) so the rules are testable in isolation.
 * It only decides which rows are CLEAR. It is a UI gate, not a security
 * boundary: the per-channel signal data is already gated by the member-state
 * access rules and RLS, and a logged-out visitor can still fetch the raw
 * page source. Never treat row visibility as proof a member cannot reach a
 * channel's signals another way.
 */

// All 20 engine symbols, in the same order as the Signal Channels list
// (signal-channels.js CHANNELS and the dashboard.html rows).
export const ALL_CHANNEL_TICKERS = [
    'SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL',
    'TSM', 'BABA', 'NFLX', 'AMD', 'QQQ', 'AVGO', 'PLTR', 'COIN', 'JPM', 'ORCL'
];

// The 9 live engines (runbook: subscription-lifecycle-telegram-setup.md).
// NVDA is shadow, so it is not here.
export const LIVE_CHANNEL_TICKERS = [
    'SPY', 'TSLA', 'META', 'AAPL', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL'
];

/**
 * Return the tickers the viewer may see, in list order.
 * access: { isStaff, plan, allowedTicker }
 */
export function visibleChannelTickers(access) {
    access = access || {};
    if (access.isStaff) return ALL_CHANNEL_TICKERS.slice();
    var plan = String(access.plan || '').toLowerCase();
    if (plan === 'bundle') return LIVE_CHANNEL_TICKERS.slice();
    if (plan === 'single') {
        var ticker = String(access.allowedTicker || '').toUpperCase();
        if (ticker && ALL_CHANNEL_TICKERS.indexOf(ticker) !== -1) return [ticker];
        // Pending channel selection: show the list, as today. The signal
        // feed stays blocked until they pick a ticker.
        return ALL_CHANNEL_TICKERS.slice();
    }
    return ALL_CHANNEL_TICKERS.slice();
}

/**
 * Blur the stats on every channel row the viewer may not see (row-blurred)
 * and leave the name and logo visible, so a member can see what exists
 * without reading data they did not pay for. Rows in the visible set are
 * clear. If the channel currently selected is now blurred, selectChannel is
 * called with the first clear ticker instead, so the detail panel never
 * shows a channel the viewer cannot see. panel is the .card-stocks.sc2-panel
 * element; selectChannel is window.sc2SelectChannel. Takes only
 * querySelectorAll/classList/dataset so it is testable against a stub panel.
 */
export function applyChannelVisibilityToPanel(panel, visible, selectChannel) {
    if (!panel || typeof panel.querySelectorAll !== 'function') return;
    var visibleSet = new Set((visible || []).map(function (t) { return String(t).toUpperCase(); }));
    var rows = panel.querySelectorAll('.stock-row[data-ticker]');
    rows.forEach(function (row) {
        var show = visibleSet.has(row.dataset.ticker);
        row.classList.toggle('row-blurred', !show);
        // A blurred row must not stay selected or expanded, or its detail
        // (the AI call) would stay visible in the clear.
        if (!show) {
            row.classList.remove('sc2-selected');
            row.classList.remove('expanded');
        }
    });
    // If no row is selected or expanded now (the selected one was blurred),
    // select the first clear row instead, so the detail panel shows a
    // channel the viewer can see.
    var selected = null;
    rows.forEach(function (row) {
        if (!selected && (row.classList.contains('sc2-selected') || row.classList.contains('expanded'))) selected = row;
    });
    if (!selected) {
        var first = null;
        rows.forEach(function (row) {
            if (!first && !row.classList.contains('row-blurred')) first = row;
        });
        if (first && typeof selectChannel === 'function') selectChannel(first.dataset.ticker);
    }
}
