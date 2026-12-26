import { normalizeSignalId } from './trade-desk-signal-source.mjs';
        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { ensureDemoData } from '/assets/js/load-demo-data.js';
        import {
            checkPageMaintenance,
            redirectToAccountIssue,
            redirectToInactiveAccount,
            fetchMemberState,
            evaluateMemberStateAccess,
            isStaffUser,
            isAdminUser, redirectToLogin } from '/assets/js/supabase-auth-check.js';
        import { statsPeriodToDates } from '/assets/js/stats-period.js';
        import { dashboardAccess } from '/assets/js/channel-access.js?v=20261219-lockedcard';
        import { loadingGate, loadingError } from '/assets/js/member-loading.mjs';

        const STOCK_STYLES = {
            SPY:  { bg: 'rgba(179,161,125,0.18)', color: '#c9b037' },
            TSLA: { bg: 'rgba(232,33,39,0.14)',   color: '#e82127' },
            META: { bg: 'rgba(91,158,255,0.14)',   color: '#5b9eff' },
            AAPL: { bg: 'rgba(200,200,200,0.14)',  color: '#c0c0c0' },
            NVDA: { bg: 'rgba(118,185,0,0.14)',    color: '#76b900' },
            AMZN: { bg: 'rgba(255,153,0,0.14)',    color: '#ff9900' },
            CRM:  { bg: 'rgba(1,118,211,0.14)',    color: '#0176d3' },
            SPCX: { bg: 'rgba(167,139,250,0.14)',  color: '#a78bfa' },
            MSFT: { bg: 'rgba(0,164,239,0.14)',    color: '#00a4ef' },
            GOOGL:{ bg: 'rgba(251,188,4,0.14)',    color: '#fbbc04' },
            TSM:  { bg: 'rgba(56,189,248,0.14)',   color: '#38bdf8' },
            AMD:  { bg: 'rgba(244,63,94,0.14)',    color: '#f43f5e' },
        };

        const PAGE_SIZE   = 200;
        /* PostgREST caps a single response at 1,000 rows. HIST_PAGE_SIZE
         * matches that cap; HIST_MAX_PAGES stops a runaway if the table
         * ever grows past what the browser should pull in one load. */
        const HIST_PAGE_SIZE = 1000;
        const HIST_MAX_PAGES = 12;
        let _lastTsIso    = null;
        let _hasMore      = false;
        let _userPlan     = 'bundle';
        let _allowedTicker = null;
        /* The entitled set, or null for staff and demo. Signum history
         * used to mean every engine, because the page only knew how to
         * lock one ticker. Six is a set, so the queries take a set. */
        let _allowedTickers = null;
        const tickerEntitled = (t) => !_allowedTickers || _allowedTickers.includes(t);
        const scopeSignals = (q) => _allowedTickers ? q.in('stock', _allowedTickers) : q;
        let _demoMode     = false;
        let _isAdmin      = false;
        let _supabase     = null;
        let _totalSignalCount = null;
        let _activityRows = null;

        /* Active filter state */
        let _filterTicker    = 'ALL';
        let _sourceSignalId = null;
        let _filterDirection = 'ALL';
        let _filterStatus    = 'ALL';
        let _filterFrom      = null;
        let _filterTo        = null;

        /* Sort state (server uses timestamp for pagination; other columns sort client-side on loaded rows) */
        let _sortCol = 'timestamp';
        let _sortDir = 'desc';

        /* Heatmap year */
        let _hmYear = new Date().getFullYear();

        /* Stats dataset — fetched separately from paginated table */
        let _statsDataset = [];
        let _statsPeriod  = 'ALL';


        let _statsRequest = 0;
        let _statsLoading = false;
        let _archiveRequest = 0;
        let _activityRequest = 0;

        const byId = id => document.getElementById(id);
        const archiveSkeletonRow = byId('hist-tbody')?.querySelector('.hist-skeleton-row');
        const statsSkeletonCards = byId('hist-stats-body')?.firstElementChild;
        const activitySkeleton = byId('hist-hm-body')?.firstElementChild;
        const statKpis = () => byId('hsh-kpis')?.querySelectorAll('.hsh-kpi-val') || [];
        const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

        function setHistoryStatus(id, text) {
            const status = byId(id);
            if (status) status.textContent = text;
        }

        /* History joins the shared timing, December 19th, 2026. The
           skeleton paints at once so the panel keeps its geometry, but
           it stays invisible until the gate says the load is slow
           enough to need one, and done() holds it briefly so it never
           strobes. Same 160 and 320 as every other surface. */
        function holdSkeleton(elements, isCurrent) {
            const els = elements.filter(Boolean);
            els.forEach(el => { el.style.visibility = 'hidden'; });
            const show = () => els.forEach(el => { el.style.visibility = ''; });
            const gate = loadingGate(() => { if (isCurrent()) show(); });
            return async () => { await gate.done(); show(); };
        }
        function wireHistoryRetry(scope, retry) {
            scope?.querySelector('[data-bcs-retry]')?.addEventListener('click', retry, { once:true });
        }

        function insertArchiveSkeletonRows(tbody, count) {
            if (!archiveSkeletonRow) return;
            const fragment = document.createDocumentFragment();
            for (let i = 0; i < count; i++) fragment.append(archiveSkeletonRow.cloneNode(true));
            tbody.append(fragment);
        }

        function normalizeContractType(value) {
            const normalized = String(value || '').trim().toLowerCase();
            if (normalized === 'call') return 'Call';
            if (normalized === 'put') return 'Put';
            return value || '';
        }

        function isContractType(row, direction) {
            return normalizeContractType(row.contract_type || row.contractType) === normalizeContractType(direction);
        }

        function normalizeExitReason(value) {
            return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
        }

        function getTp1At(row) { return row.tp1_at ?? row.tp1At ?? null; }
        function getTp2At(row) { return row.tp2_at ?? row.tp2At ?? null; }
        function getTp1Price(row) { return row.tp1_price ?? row.tp1Price ?? null; }
        function getTp2Price(row) { return row.tp2_price ?? row.tp2Price ?? null; }
        function getExitReason(row) { return normalizeExitReason(row.exit_reason || row.exitReason); }
        function getStatus(row) { return String(row.status || '').trim().toLowerCase(); }

        /* Win = the trade crossed TP1. That is the only test.
           Keep in sync with track-record-app.js. */
        function hasTp2Hit(row) {
            const reason = getExitReason(row);
            const status = getStatus(row);
            return (getTp2At(row) != null && getTp2Price(row) != null)
                || status === 'tp2'
                || reason === 'tp2 hit'
                || reason === 'tp3 final target';
        }

        function hasTp1Hit(row) {
            const reason = getExitReason(row);
            const status = getStatus(row);
            return (getTp1At(row) != null && getTp1Price(row) != null)
                || hasTp2Hit(row)
                || status === 'tp1'
                || reason === 'tp1 hit';
        }

        /* Real P&L per row set. Only rows that carry a real dollar
         * figure count (closed Nov 30, 2026 onward, both premium legs
         * real). Paid is the entry premium per contract: the real
         * entry premium per share x 100 shares. Return is P&L over
         * paid. A row without both legs contributes nothing. */
        function realPnlRows(rows) {
            return rows.filter(r =>
                r.realized_pnl != null && !isNaN(Number(r.realized_pnl)) &&
                r.entry_premium_real != null && !isNaN(Number(r.entry_premium_real)) &&
                Number(r.entry_premium_real) > 0);
        }

        function sumRealPnl(rows) {
            const pr = realPnlRows(rows);
            return pr.length > 0
                ? Math.round(pr.reduce((sum, r) => sum + Number(r.realized_pnl), 0) * 100) / 100
                : null;
        }

        function sumRealPaid(rows) {
            const pr = realPnlRows(rows);
            return pr.length > 0
                ? Math.round(pr.reduce((sum, r) => sum + Number(r.entry_premium_real) * 100, 0) * 100) / 100
                : null;
        }

        function returnPctFor(rows) {
            const pnl = sumRealPnl(rows);
            const paid = sumRealPaid(rows);
            return (pnl != null && paid != null && paid > 0)
                ? Math.round((pnl / paid) * 1000) / 10
                : null;
        }

        function mapDbRow(row) {
            return {
                id:           row.id,
                stock:        row.stock,
                contractType: normalizeContractType(row.contract_type),
                signalTitle:  row.signal_title || null,
                status:       row.status || 'Open',
                tp1At:        row.tp1_at    || null,
                tp2At:        row.tp2_at    || null,
                tp1Price:     row.tp1_price != null ? row.tp1_price : null,
                tp2Price:     row.tp2_price != null ? row.tp2_price : null,
                exitReason:   row.exit_reason || null,
                exitPrice:    row.exit_price  != null ? row.exit_price : null,
                exitPremium:  row.exit_premium ?? null,
                exitPremiumSource: row.exit_premium_source || null,
                closedAt:     row.closed_at   || null,
                price:        row.price,
                premium:      row.premium,
                strike:       row.strike,
                expiration:   row.expiration,
                timestamp:    row.timestamp,
                vwap:         row.vwap,
                mfi:          row.mfi,
                volume:       row.volume,
                playEntry:    row.play_entry != null ? parseFloat(row.play_entry) : null,
                playTp1:      row.play_tp1   != null ? parseFloat(row.play_tp1)   : null,
                playTp2:      row.play_tp2   != null ? parseFloat(row.play_tp2)   : null,
                playTp3:      row.play_tp3   != null ? parseFloat(row.play_tp3)   : null,
                playStop:     row.play_stop  != null ? parseFloat(row.play_stop) : null,
                // Live trailing stop (engine writes active_stop_price on
                // each scan while the position is open). Null until the
                // engine populates it; the card shows the planned stop
                // only, never a broken or empty value.
                activeStopPrice: row.active_stop_price != null ? parseFloat(row.active_stop_price) : null,
                playLoggedAt: row.play_logged_at || null,
                // Real P&L (engine PR #131, backend PR #753): realized_pnl
                // is dollars per contract, present only when both premium
                // legs are real. A modeled trade carries null here, never
                // a dollar figure.
                entryPremiumSource: row.entry_premium_source || null,
                entryPremiumOrigin: row.entry_premium_origin || null,
                exitPremiumOrigin:  row.exit_premium_origin  || null,
                entryPremiumReal:   row.entry_premium_real != null ? row.entry_premium_real : null,
                exitPremiumReal:    row.exit_premium_real  != null ? row.exit_premium_real  : null,
                realizedPnl:        row.realized_pnl       != null ? row.realized_pnl       : null,
                premiumSource:      row.premium_source     || null,
                premiumModeled:     row.premium_modeled    != null ? row.premium_modeled    : null
            };
        }

        function premiumNumber(value) {
            if (typeof value !== 'number' && typeof value !== 'string') return null;
            if (typeof value === 'string' && !value.trim()) return null;
            const number = Number(value);
            return Number.isFinite(number) && number >= 0 ? number : null;
        }

        // One premium leg, labelled from its own source fields. The
        // engine nulls the _real pair unless BOTH legs are real, so a
        // trade can hold a real entry and a modeled exit with both
        // _real fields empty; the pair-level premium_modeled flag
        // cannot say which leg was modeled and must never label a leg
        // (December 25th, 2026: four December rows showed a tilde on a
        // real recorded entry premium). Same rule as the dashboard
        // alerts list (compactPremiumLeg in backend-signals.js).
        function archivePremiumLeg(realValue, fallbackValue, source, origin) {
            const real = premiumNumber(realValue);
            const value = real ?? premiumNumber(fallbackValue);
            if (value == null) return { value: null, kind: null };
            if (/^(modeled|bs_model|yahoo|stale_blocked|intrinsic_floor|unavailable)$/i.test(source || '') ||
                /^(modeled|bs_model|yahoo|stale_blocked|intrinsic_floor|unavailable)$/i.test(origin || '')) {
                return { value, kind: 'modeled' };
            }
            const provenReal = real != null ||
                (/^(moomoo_live|moomoo_store)$/i.test(origin || '') &&
                 /^(midpoint|lastPrice)$/i.test(source || ''));
            return { value, kind: provenReal ? 'real' : null };
        }

        function archivePremiums(signal) {
            const entry = archivePremiumLeg(signal.entryPremiumReal, signal.premium,
                signal.entryPremiumSource, signal.entryPremiumOrigin);
            const exit = signal.status === 'Closed'
                ? archivePremiumLeg(signal.exitPremiumReal, signal.exitPremium,
                    signal.exitPremiumSource, signal.exitPremiumOrigin)
                : { value: null, kind: null };
            return {
                archiveEntryPremium: entry.value,
                archiveExitPremium: exit.value,
                estimatedEntry: entry.kind === 'modeled',
                estimatedExit: exit.kind === 'modeled',
                entryKind: entry.kind,
                exitKind: exit.kind,
            };
        }

        function isArchivePremiumColumn() {
            return _sortCol === 'archiveEntryPremium' || _sortCol === 'archiveExitPremium';
        }

        function compareArchivePremiums(a, b) {
            const av = archivePremiums(a)[_sortCol];
            const bv = archivePremiums(b)[_sortCol];
            if (av == null) return bv == null ? 0 : 1;
            if (bv == null) return -1;
            return _sortDir === 'desc' ? bv - av : av - bv;
        }

        function sortSignalsClient(signals) {
            if (isArchivePremiumColumn()) return signals.slice().sort(compareArchivePremiums);
            const mul = _sortDir === 'desc' ? -1 : 1;
            return signals.slice().sort((a, b) => {
                const av = a[_sortCol];
                const bv = b[_sortCol];
                if (av == null && bv == null) return 0;
                if (av == null) return 1;
                if (bv == null) return -1;
                if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * mul * -1;
                const ad = av instanceof Date ? av : new Date(av);
                const bd = bv instanceof Date ? bv : new Date(bv);
                if (!isNaN(ad) && !isNaN(bd)) return (ad - bd) * mul * -1;
                return String(av).localeCompare(String(bv)) * mul * -1;
            });
        }

        /* ── Signal Performance Stats ── */

        /* Signals are only counted if they reached a known terminal outcome */
        const TERMINAL_EXIT_REASONS = new Set([
            'TP3 Final Target',
            'TP2 hit',
            'TP1 hit',
            'Initial Stop Hit',
            'Next-Day Continuation Failed',
            'Thursday Force Close',
            'SPY End Of Day Close',
            'Trailing Stop Hit',
        ].map(normalizeExitReason));

        function isResolved(r) {
            /* A signal is "resolved" if it has a definitive outcome we can measure */
            if (hasTp1Hit(r) || hasTp2Hit(r)) return true;
            return TERMINAL_EXIT_REASONS.has(getExitReason(r));        // closed with known reason
        }

        function countUp(el, target, prefix, suffix, duration) {
            if (!el || target == null || isNaN(target)) return;
            const request = _statsRequest;
            if (reducedMotion.matches) {
                el.textContent = (prefix || '') + Number(target).toLocaleString() + (suffix || '');
                return;
            }
            duration = duration || 700;
            const startTime = performance.now();
            const easeOut = t => 1 - Math.pow(1 - t, 3);
            function frame(now) {
                if (request !== _statsRequest || _statsLoading) return;
                const t = Math.min((now - startTime) / duration, 1);
                const val = Math.round(easeOut(t) * target);
                el.textContent = (prefix || '') + val.toLocaleString() + (suffix || '');
                if (t < 1) requestAnimationFrame(frame);
            }
            requestAnimationFrame(frame);
        }

        function renderStatsLoading() {
            const body = byId('hist-stats-body');
            if (body && statsSkeletonCards) {
                const cards = statsSkeletonCards.cloneNode(true);
                if (_allowedTicker || _filterTicker !== 'ALL') {
                    Array.from(cards.children).slice(1).forEach(card => card.remove());
                }
                body.replaceChildren(cards);
            }
            byId('hist-stats-body')?.setAttribute('aria-busy', 'true');
            byId('hsh-kpis')?.setAttribute('aria-busy', 'true');
            for (const el of statKpis()) {
                el.style.color = '';
                el.removeAttribute('title');
                const block = document.createElement('span');
                block.className = 'bcs-skeleton hist-kpi-skeleton';
                block.setAttribute('aria-hidden', 'true');
                el.replaceChildren(block);
            }
            setHistoryStatus('hist-stats-status', 'Loading stats…');
        }

        function finishStatsLoading() {
            _statsLoading = false;
            byId('hist-stats-body')?.setAttribute('aria-busy', 'false');
            byId('hsh-kpis')?.setAttribute('aria-busy', 'false');
            setHistoryStatus('hist-stats-status', '');
        }

        function computeTickerStats(dataset, ticker, direction) {
            let rows = dataset;
            if (ticker)    rows = rows.filter(r => r.stock === ticker);
            if (direction) rows = rows.filter(r => isContractType(r, direction));

            /* Only resolved signals count toward TP rates */
            const resolved      = rows.filter(isResolved);
            const resolvedCount = resolved.length;

            const tp1Hit = resolved.filter(hasTp1Hit).length;
            const tp2Hit = resolved.filter(hasTp2Hit).length;
            const tp3Hit = resolved.filter(r => getExitReason(r) === 'tp3 final target').length;

            /* Real P&L and return for this row set. Win/loss % is not
             * shown: return % is what matters. */
            const pnlRows = realPnlRows(rows);
            const pnlTotal = sumRealPnl(rows);
            const paidTotal = sumRealPaid(rows);
            const returnPct = returnPctFor(rows);

            /* Avg % move from entry price to TP1 price */
            const tp1Moves = resolved
                .filter(r => hasTp1Hit(r) && getTp1Price(r) != null && r.price != null && r.price > 0)
                .map(r => {
                    const entry = Number(r.price);
                    const tp1Price = Number(getTp1Price(r));
                    if (!Number.isFinite(entry) || !Number.isFinite(tp1Price) || entry <= 0) return null;
                    return isContractType(r, 'Put')
                        ? ((entry - tp1Price) / entry) * 100
                        : ((tp1Price - entry) / entry) * 100;
                })
                .filter(v => v != null);

            return {
                total:        rows.length,
                resolvedCount,
                tp1Rate:      resolvedCount > 0 ? Math.round((tp1Hit / resolvedCount) * 100) : null,
                tp2Rate:      resolvedCount > 0 ? Math.round((tp2Hit / resolvedCount) * 100) : null,
                tp3Rate:      resolvedCount > 0 ? Math.round((tp3Hit / resolvedCount) * 100) : null,
                pnl:          pnlTotal,
                paid:         paidTotal,
                returnPct,
                pnlTradeCount: pnlRows.length,
                avgMoveToTp1: tp1Moves.length > 0
                    ? Math.round((tp1Moves.reduce((a, b) => a + b, 0) / tp1Moves.length) * 10) / 10
                    : null,
            };
        }

        function renderStatsPanel({ cards, totalResolved, totalSignals, overallTp1Rate, overallReturnPct, totalRealizedPnl, pnlTradeCount }) {
            const body = document.getElementById('hist-stats-body');
            if (!body) return;

            // Populate headline KPIs
            const allAvgMoves = cards
                .map(c => c.combinedStats.avgMoveToTp1)
                .filter(v => v != null);
            const overallAvgMove = allAvgMoves.length > 0
                ? Math.round((allAvgMoves.reduce((a, b) => a + b, 0) / allAvgMoves.length) * 10) / 10
                : null;

            const kpiTotal = document.getElementById('hsh-total-signals');
            const kpiRet   = document.getElementById('hsh-return');
            const kpiMove  = document.getElementById('hsh-avg-move');
            const kpiPnl   = document.getElementById('hsh-realized-pnl');

            if (kpiTotal) countUp(kpiTotal, totalSignals, '', '', 800);
            if (kpiRet) {
                kpiRet.textContent = overallReturnPct != null
                    ? (overallReturnPct >= 0 ? '+' : '−') + Math.abs(overallReturnPct).toFixed(1) + '%'
                    : '—';
                kpiRet.style.color = overallReturnPct == null ? '' : (overallReturnPct >= 0 ? '#22c55e' : '#ef4444');
                kpiRet.title = overallReturnPct != null
                    ? 'Realized P&L over entry premiums paid on ' + (pnlTradeCount || 0) + ' closed trades with recorded premiums (Nov 30, 2026 onward).'
                    : 'No closed trades with recorded real premiums yet (Nov 30, 2026 onward).';
            }
            if (kpiMove)  kpiMove.textContent = overallAvgMove != null ? '+' + overallAvgMove + '%' : '—';
            if (kpiPnl) {
                kpiPnl.textContent = totalRealizedPnl != null
                    ? (totalRealizedPnl >= 0 ? '+' : '−') + '$' + Math.abs(totalRealizedPnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                    : '—';
                kpiPnl.style.color = totalRealizedPnl == null ? '' : (totalRealizedPnl >= 0 ? '#22c55e' : '#ef4444');
                kpiPnl.title = (pnlTradeCount || 0) > 0
                    ? 'Sum of real per-contract P&L on ' + pnlTradeCount + ' closed trade' + (pnlTradeCount === 1 ? '' : 's') + ' with recorded premiums (Nov 30, 2026 onward). Trades before that have no recorded P&L and are not counted.'
                    : 'No closed trades with recorded real premiums yet (Nov 30, 2026 onward).';
            }

            if (cards.length === 0 || totalSignals === 0) {
                body.innerHTML = '<div class="hsp-loading"><i class="fas fa-satellite-dish"></i> No data for this filter.</div>';
                return;
            }

            const cardsHtml = cards.map(({ ticker, callStats, putStats, combinedStats }) => {
                const style   = STOCK_STYLES[ticker] || STOCK_STYLES.SPY;
                const noData  = combinedStats.resolvedCount === 0;
                const ret     = combinedStats.returnPct;
                const retDisp = ret != null ? (ret >= 0 ? '+' : '−') + Math.abs(ret).toFixed(1) + '%' : '—';
                const retCls  = ret == null ? ' muted' : (ret >= 0 ? ' pos' : ' neg');
                const pnl     = combinedStats.pnl;
                const pnlDisp = pnl != null ? (pnl >= 0 ? '+' : '−') + '$' + Math.abs(pnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
                const pnlCls  = pnl == null ? ' muted' : (pnl >= 0 ? ' pos' : ' neg');

                const count = combinedStats.total;
                return `<button type="button" class="hsp-ticker-card" data-popup-ticker="${ticker}"
                    aria-haspopup="dialog" aria-label="${ticker}: ${count} signals, ${retDisp === '—' ? 'no recorded return yet' : 'return ' + retDisp + ', P&L ' + pnlDisp}. View performance breakdown.">
                    <span class="hsp-ticker-badge" style="background:${style.bg};color:${style.color};">${ticker}</span>
                    <span class="desk-hist-ticker-meta">
                        <span class="desk-hist-ticker-count">${count} <span class="desk-hist-count-noun">${count === 1 ? 'signal' : 'signals'}</span></span>
                    </span>
                    <span class="desk-hist-ticker-right">
                        <strong class="desk-hist-ticker-rate${noData ? ' muted' : retCls}">${retDisp}</strong>
                        <span class="desk-hist-ticker-pnl${pnlCls}">${pnlDisp}</span>
                    </span>
                    <span class="desk-hist-ticker-arrow" aria-hidden="true">›</span>
                </button>`;
            }).join('');

            body.innerHTML = `<div class="desk-history-stat-label">Return by ticker</div><div class="hsp-cards-row">${cardsHtml}</div>`;

            /* Stagger ticker cards into view */
            if (window.bcsAnimate) window.bcsAnimate.stagger(body.querySelector('.hsp-cards-row'), { step: 45, dur: 340, dy: 12 });

            /* Wire click → popup */
            body.querySelectorAll('.hsp-ticker-card').forEach(el => {
                el.addEventListener('click', () => {
                    const t = el.dataset.popupTicker;
                    const data = cards.find(c => c.ticker === t);
                    if (data) openStatsPopup(data);
                });
            });
        }

        function openStatsPopup({ ticker, callStats, putStats, combinedStats }) {
            const backdrop  = document.getElementById('hsp-popup-backdrop');
            const panel     = document.getElementById('hsp-popup-panel');
            const badgeEl   = document.getElementById('hsp-popup-badge');
            const bodyEl    = document.getElementById('hsp-popup-body');
            const summaryEl = document.getElementById('hsp-popup-summary');
            if (!backdrop || !panel || !badgeEl || !bodyEl) return;

            const style = STOCK_STYLES[ticker] || STOCK_STYLES.SPY;
            badgeEl.style.background = style.bg;
            badgeEl.style.color      = style.color;
            badgeEl.textContent      = ticker;

            if (summaryEl) {
                const rc = combinedStats.resolvedCount;
                const ret = combinedStats.returnPct;
                const retDisp = ret != null ? (ret >= 0 ? '+' : '−') + Math.abs(ret).toFixed(1) + '%' : '—';
                const pnlDisp = combinedStats.pnl != null ? (combinedStats.pnl >= 0 ? '+' : '−') + '$' + Math.abs(combinedStats.pnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
                summaryEl.innerHTML = rc > 0
                    ? `<strong>${combinedStats.total}</strong> signals &nbsp;&middot;&nbsp; <strong>${rc}</strong> resolved &nbsp;&middot;&nbsp; <strong>${combinedStats.tp1Rate ?? '—'}%</strong> TP1 &nbsp;&middot;&nbsp; <strong>${retDisp}</strong> return &nbsp;&middot;&nbsp; <strong>${pnlDisp}</strong> P&amp;L`
                    : `<strong>${combinedStats.total}</strong> signals &nbsp;&middot;&nbsp; No resolved signals yet`;
            }

            function fmt(val) { return val === null ? '—' : val + '%'; }
            function fmtRet(val) { return val == null ? '—' : (val >= 0 ? '+' : '−') + Math.abs(val).toFixed(1) + '%'; }
            function fmtMoney(val) { return val == null ? '—' : (val >= 0 ? '+' : '−') + '$' + Math.abs(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
            function retCls(val) { return val == null ? ' muted' : (val >= 0 ? ' pos' : ' neg'); }
            function renderCol(stats, colClass) {
                const nd = stats.resolvedCount === 0;
                return `<div class="hsp-col ${colClass}">
                    <div class="hsp-col-header">
                        <span class="hsp-col-label">${colClass === 'calls' ? '▲ Calls' : '▼ Puts'}</span>
                        <span class="hsp-col-count">${stats.resolvedCount} resolved</span>
                    </div>
                    <div class="hsp-stat-item">
                        <span class="hsp-stat-label">TP1 Rate</span>
                        <span class="hsp-stat-val ${nd ? 'muted' : ''}">${fmt(stats.tp1Rate)}</span>
                        <div class="hsp-stat-bar-track"><div class="hsp-stat-bar-fill" style="width:${stats.tp1Rate || 0}%"></div></div>
                    </div>
                    <div class="hsp-stat-item">
                        <span class="hsp-stat-label">TP2 Rate</span>
                        <span class="hsp-stat-val ${nd ? 'muted' : ''}">${fmt(stats.tp2Rate)}</span>
                        <div class="hsp-stat-bar-track"><div class="hsp-stat-bar-fill" style="width:${stats.tp2Rate || 0}%"></div></div>
                    </div>
                    <div class="hsp-stat-item">
                        <span class="hsp-stat-label">TP3 Rate</span>
                        <span class="hsp-stat-val ${nd ? 'muted' : ''}">${fmt(stats.tp3Rate)}</span>
                        <div class="hsp-stat-bar-track"><div class="hsp-stat-bar-fill" style="width:${stats.tp3Rate || 0}%"></div></div>
                    </div>
                    <div class="hsp-stat-item">
                        <span class="hsp-stat-label">Return</span>
                        <span class="hsp-stat-val${retCls(stats.returnPct)}">${fmtRet(stats.returnPct)}</span>
                    </div>
                    <div class="hsp-stat-item">
                        <span class="hsp-stat-label">P&amp;L</span>
                        <span class="hsp-stat-val${retCls(stats.pnl)}">${fmtMoney(stats.pnl)}</span>
                    </div>
                    ${stats.avgMoveToTp1 != null
                        ? `<div class="hsp-stat-item"><span class="hsp-stat-label">Avg Move to TP1 <span style="font-size:0.55rem;font-weight:700;letter-spacing:0.1em;color:rgba(255,255,255,0.35);padding:0.05rem 0.3rem;border:1px solid rgba(255,255,255,0.14);border-radius:999px;margin-left:0.25rem;text-transform:uppercase;">Stock</span></span><span class="hsp-stat-val" style="font-size:0.9rem;">+${stats.avgMoveToTp1}%</span></div>`
                        : ''}
                </div>`;
            }

            bodyEl.innerHTML = ((typeof window.bcsTVChartHtml === 'function') ? window.bcsTVChartHtml(ticker) : '')
                + `<div class="hsp-two-col">${renderCol(callStats,'calls')}${renderCol(putStats,'puts')}</div>`;

            backdrop.classList.add('open');
            panel.classList.add('open');
            document.body.style.overflow = 'hidden';
        }

        function closeStatsPopup() {
            const backdrop = document.getElementById('hsp-popup-backdrop');
            const panel    = document.getElementById('hsp-popup-panel');
            if (!panel || !panel.classList.contains('open')) return;

            panel.classList.add('bcs-closing');
            if (backdrop) {
                backdrop.style.transition = 'opacity 0.18s ease';
                backdrop.style.opacity    = '0';
            }
            setTimeout(function () {
                if (backdrop) {
                    backdrop.classList.remove('open');
                    backdrop.style.opacity    = '';
                    backdrop.style.transition = '';
                }
                if (panel) {
                    panel.classList.remove('open');
                    panel.classList.remove('bcs-closing');
                }
                document.body.style.overflow = '';
            }, 190);
        }

        function computeAndRenderStats() {
            if (_statsLoading) return;
            const ALL_TICKERS = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'AMD'];

            const visibleTickers = (_filterTicker !== 'ALL' && tickerEntitled(_filterTicker))
                ? [_filterTicker]
                : ALL_TICKERS.filter(tickerEntitled);

            const dirFilter = _filterDirection !== 'ALL'
                ? (_filterDirection.charAt(0).toUpperCase() + _filterDirection.slice(1).toLowerCase())
                : null;

            const cards = visibleTickers.map(ticker => ({
                ticker,
                callStats:     computeTickerStats(_statsDataset, ticker, 'Call'),
                putStats:      computeTickerStats(_statsDataset, ticker, 'Put'),
                combinedStats: computeTickerStats(_statsDataset, ticker, null),
            }));

            /* Summary stats across all visible data */
            const allVisible = _statsDataset.filter(r => {
                const tickerOk = tickerEntitled(r.stock)
                    && (_filterTicker === 'ALL' || r.stock === _filterTicker);
                return tickerOk && (dirFilter ? isContractType(r, dirFilter) : true);
            });
            const allResolved      = allVisible.filter(isResolved);
            const overallTp1Rate   = allResolved.length > 0
                ? Math.round(allResolved.filter(hasTp1Hit).length / allResolved.length * 100) : 0;
            /* Realized P&L total: sums only rows that carry a real dollar
             * figure (closed Nov 30, 2026 onward, both premium legs real).
             * Rows without one contribute nothing and are counted, so the
             * label must say the total covers recorded trades only. */
            const pnlRows = allVisible.filter(r => r.realized_pnl != null && !isNaN(Number(r.realized_pnl)));
            const totalRealizedPnl = pnlRows.length > 0
                ? Math.round(pnlRows.reduce((sum, r) => sum + Number(r.realized_pnl), 0) * 100) / 100
                : null;
            /* Overall return: the same real rows, P&L over paid. This is
             * the headline number, not a win/loss percentage. */
            const overallReturnPct = returnPctFor(allVisible);

            renderStatsPanel({
                cards,
                totalSignals:  allVisible.length,
                totalResolved: allResolved.length,
                overallTp1Rate,
                overallReturnPct,
                totalRealizedPnl,
                pnlTradeCount: pnlRows.length,
            });
        }

        /**
         * Reads every row for a filtered query, page by page.
         *
         * PostgREST caps a single response at 1,000 rows, so a single
         * .limit(2000) silently drops the oldest signals and the Signals
         * KPI sticks at 1,000. Paging keeps the count honest. Every caller
         * must supply a total ordering (ORDER BY timestamp); paging an
         * unordered query can repeat rows on one page and drop them from
         * another. Same shape as fetchAllRows in sector-flow-app.js.
         */
        async function fetchAllHistoryRows(build, onPage) {
            const rows = [];
            for (let page = 0; page < HIST_MAX_PAGES; page += 1) {
                const from = page * HIST_PAGE_SIZE;
                const result = await build().range(from, from + HIST_PAGE_SIZE - 1);
                if (result.error) throw result.error;
                const batch = result.data || [];
                rows.push(...batch);
                if (batch.length < HIST_PAGE_SIZE) return { rows, truncated: false };
                onPage?.(rows.length);
            }
            return { rows, truncated: true };
        }

        async function fetchStatsDataset() {
            const request = ++_statsRequest;
            _statsLoading = true;
            renderStatsLoading();
            const settle = holdSkeleton([byId('hist-stats-body'), byId('hsh-kpis'), byId('hist-stats-status')],
                () => request === _statsRequest);

            if (_demoMode) {
                await settle();
                _statsDataset = window.BCS_DEMO.SIGNALS.slice();
                finishStatsLoading();
                computeAndRenderStats();
                return;
            }

            try {
                if (!_supabase) throw new Error('No Supabase client');
                const { from: statsFrom, to: statsTo } = statsPeriodToDates(_statsPeriod);

                const { rows } = await fetchAllHistoryRows(() => {
                    let q = _supabase
                        .from('bcs_signals')
                        .select('stock, contract_type, status, price, tp1_at, tp1_price, tp2_at, exit_reason, exit_price, timestamp, realized_pnl, entry_premium_real')
                        .order('timestamp', { ascending: false });
                    q = scopeSignals(q);
                    if (statsFrom) q = q.gte('timestamp', statsFrom.toISOString());
                    if (statsTo)   q = q.lte('timestamp', statsTo.toISOString());
                    return q;
                }, count => {
                    if (request === _statsRequest) setHistoryStatus('hist-stats-status', 'Reading stats · ' + count.toLocaleString() + ' signals');
                });
                if (request !== _statsRequest) return;
                await settle();
                if (request !== _statsRequest) return;
                _statsDataset = rows;
                finishStatsLoading();
                computeAndRenderStats();
            } catch (err) {
                if (request !== _statsRequest) return;
                console.error('[BCS Stats]', err);
                await settle();
                if (request !== _statsRequest) return;
                _statsDataset = [];
                finishStatsLoading();
                const body = byId('hist-stats-body');
                if (body) body.innerHTML = loadingError('Stats could not load.', { detail:'The table below still works.', retry:'Try again' });
                wireHistoryRetry(body, () => fetchStatsDataset());
                for (const el of statKpis()) el.textContent = '—';
            }
        }

        function wireStatsPeriod() {
            document.querySelectorAll('.hsp-period-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    document.querySelectorAll('.hsp-period-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    _statsPeriod = btn.dataset.period;
                    fetchStatsDataset();
                });
            });

            /* Methodology tooltip */
            const methodBtn = document.getElementById('hsp-method-btn');
            const methodTip = document.getElementById('hsp-method-tooltip');
            if (methodBtn && methodTip) {
                methodBtn.addEventListener('click', e => {
                    e.stopPropagation();
                    methodTip.classList.toggle('visible');
                });
                document.addEventListener('click', () => methodTip.classList.remove('visible'));
            }

            /* Popup close wiring */
            const backdrop = document.getElementById('hsp-popup-backdrop');
            const closeBtn = document.getElementById('hsp-popup-close');
            if (backdrop) backdrop.addEventListener('click', closeStatsPopup);
            if (closeBtn) closeBtn.addEventListener('click', closeStatsPopup);
            document.addEventListener('keydown', e => { if (e.key === 'Escape') closeStatsPopup(); });
        }

        /* ── Fetch a page of signals ── */
        async function fetchPage(reset) {
            /* Demo mode — filter and render DEMO_SIGNALS client-side */
            if (_demoMode) {
                let filtered = window.BCS_DEMO.SIGNALS.slice();
                const ticker = _allowedTicker || (_filterTicker !== 'ALL' ? _filterTicker : null);
                if (ticker) filtered = filtered.filter(s => s.stock === ticker);
                if (_filterDirection !== 'ALL') {
                    const dir = _filterDirection.charAt(0).toUpperCase() + _filterDirection.slice(1).toLowerCase();
                    filtered = filtered.filter(s => isContractType(s, dir));
                }
                if (_sourceSignalId) filtered = filtered.filter(s => normalizeSignalId(s.id) === _sourceSignalId);
                if (_filterFrom) filtered = filtered.filter(s => new Date(s.timestamp) >= _filterFrom);
                if (_filterTo)   filtered = filtered.filter(s => new Date(s.timestamp) <= _filterTo);
                if (_filterStatus !== 'ALL') {
                    if (_filterStatus === 'Open')   filtered = filtered.filter(s => !s.status || s.status === 'Open');
                    if (_filterStatus === 'Closed') filtered = filtered.filter(s => s.status === 'Closed');
                }
                filtered.sort(function (a, b) {
                    if (isArchivePremiumColumn()) return compareArchivePremiums(a, b);
                    var av = a[_sortCol], bv = b[_sortCol];
                    if (typeof av === 'number' && typeof bv === 'number')
                        return _sortDir === 'desc' ? bv - av : av - bv;
                    return _sortDir === 'desc'
                        ? String(bv || '').localeCompare(String(av || ''))
                        : String(av || '').localeCompare(String(bv || ''));
                });
                renderRows(filtered, true);
                byId('hist-table').setAttribute('aria-busy', 'false');
                byId('hist-row-count').hidden = false;
                setHistoryStatus('hist-archive-status', '');
                byId('hist-load-more').style.display = 'none';
                return;
            }

            const tbody = byId('hist-tbody');
            const table = byId('hist-table');
            const btn = byId('hist-load-btn');
            const more = byId('hist-load-more');
            const count = byId('hist-row-count');
            if (!reset && (btn.disabled || !_hasMore)) return;
            const request = ++_archiveRequest;
            table.setAttribute('aria-busy', 'true');
            btn.disabled = true;
            if (reset) {
                _lastTsIso = null;
                _hasMore = false;
                more.style.display = 'none';
                count.hidden = true;
                updateLoadedExportCount(0);
                tbody.replaceChildren();
                insertArchiveSkeletonRows(tbody, 4);
                setHistoryStatus('hist-archive-status', 'Loading signals…');
                setHistoryStatus('hist-more-status', '');
            } else {
                setHistoryStatus('hist-more-status', 'Loading more signals…');
                insertArchiveSkeletonRows(tbody, 2);
            }
            const settle = holdSkeleton(
                [...tbody.querySelectorAll('.hist-skeleton-row'),
                 byId(reset ? 'hist-archive-status' : 'hist-more-status')],
                () => request === _archiveRequest);

            try {
                if (!_supabase) throw new Error('No Supabase client');
                let q = _supabase
                    .from('bcs_signals')
                    .select('*')
                    .order('timestamp', { ascending: false })
                    .limit(PAGE_SIZE);
                if (_sourceSignalId) q = q.eq('id', _sourceSignalId);

                q = scopeSignals(q);
                if (_filterTicker !== 'ALL') q = q.eq('stock', tickerEntitled(_filterTicker) ? _filterTicker : '__LOCKED__');

                if (_filterDirection !== 'ALL') {
                    const dir =
                        _filterDirection.charAt(0).toUpperCase() +
                        _filterDirection.slice(1).toLowerCase();
                    q = q.ilike('contract_type', dir);
                }

                if (_filterStatus === 'Open')   q = q.or('status.eq.Open,status.is.null');
                if (_filterStatus === 'Closed') q = q.eq('status', 'Closed');

                if (_filterFrom) q = q.gte('timestamp', _filterFrom.toISOString());
                if (_filterTo)   q = q.lte('timestamp', _filterTo.toISOString());

                if (!reset && _lastTsIso) {
                    q = q.lt('timestamp', _lastTsIso);
                }

                const { data: rows, error } = await q;
                if (request !== _archiveRequest) return;
                if (error) throw error;
                await settle();
                if (request !== _archiveRequest) return;
                tbody.querySelectorAll('.hist-skeleton-row').forEach(row => row.remove());

                _hasMore = (rows || []).length === PAGE_SIZE;
                if (rows && rows.length) {
                    _lastTsIso = rows[rows.length - 1].timestamp;
                }

                const filtered = (rows || []).map(mapDbRow);

                const sorted = _sortCol === 'timestamp' ? filtered : sortSignalsClient(filtered);

                if (reset) {
                    renderRows(sorted, true);
                } else {
                    renderRows(sorted, false);
                }

                more.style.display = _hasMore ? 'flex' : 'none';
                setHistoryStatus('hist-archive-status', '');
                setHistoryStatus('hist-more-status', '');
                count.hidden = false;
            } catch (err) {
                if (request !== _archiveRequest) return;
                console.error('[BCS History]', err);
                await settle();
                if (request !== _archiveRequest) return;
                tbody.querySelectorAll('.hist-skeleton-row').forEach(row => row.remove());
                if (reset) {
                    tbody.innerHTML = '<tr><td colspan="11">' + loadingError('Signals could not load.', { detail:'Nothing else on the desk is affected.', retry:'Try again' }) + '</td></tr>';
                    wireHistoryRetry(tbody, () => fetchPage(true));
                    setHistoryStatus('hist-archive-status', '');
                } else {
                    setHistoryStatus('hist-more-status', 'Could not load more. Try again.');
                }
            } finally {
                if (request === _archiveRequest) {
                    table.setAttribute('aria-busy', 'false');
                    btn.disabled = false;
                }
            }
        }

        /* ── Render rows ── */

        /* ── Row trendline (sparkline) ──
         * Small price-path line per signal row, from the same replay bars
         * the Play chart uses (entry date through close date, max 2 dates).
         * Lazy via IntersectionObserver so only visible rows fetch; bars are
         * cached by symbol+date. Green when the path ends up, red when down.
         * Replay bars are arrays [t, o, h, l, c, v]: close is index 4. */
        const TREND_BASE = 'https://api.bluechipsignals.online';
        const _trendCache = new Map();
        const _trendInFlight = new Set();
        let _trendObserver = null;

        function etDateStr(ts) {
            if (!ts) return '';
            let d = null;
            try {
                if (ts.toDate) d = ts.toDate();
                else if (ts.seconds) d = new Date(ts.seconds * 1000);
                else d = new Date(ts);
            } catch (_) { return ''; }
            if (!d || isNaN(d)) return '';
            return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
        }

        function fetchTrendBars(stock, dateStr) {
            const key = stock + '|' + dateStr;
            if (_trendCache.has(key)) return Promise.resolve(_trendCache.get(key));
            if (_trendInFlight.has(key)) return Promise.resolve(null);
            _trendInFlight.add(key);
            return fetch(TREND_BASE + '/api/replay/bars?symbol=' + encodeURIComponent(stock)
                + '&date=' + encodeURIComponent(dateStr), { cache: 'no-store' })
                .then(function (r) { return r.json().then(function (data) { return { ok: r.ok, data: data }; }); })
                .catch(function () { return { ok: false, data: null }; })
                .then(function (res) {
                    _trendInFlight.delete(key);
                    let closes = null;
                    if (res.ok && res.data && Array.isArray(res.data.bars) && res.data.bars.length) {
                        closes = res.data.bars.map(function (b) {
                            if (Array.isArray(b)) return b[4];
                            return b.c != null ? b.c : b.close;
                        }).filter(function (v) { return v != null && !isNaN(v); });
                        if (!closes.length) closes = null;
                    }
                    _trendCache.set(key, closes);
                    return closes;
                });
        }

        function drawTrendSparkline(el) {
            if (!el || el.dataset.trendDone === '1') return;
            el.dataset.trendDone = '1';
            const stock = el.dataset.stock || '';
            const entryDate = el.dataset.entryDate || '';
            const closeDate = el.dataset.closeDate || '';
            if (!stock || !entryDate) return;
            const dates = [entryDate];
            if (closeDate && closeDate !== entryDate) dates.push(closeDate);
            Promise.all(dates.map(function (d) { return fetchTrendBars(stock, d); })).then(function (parts) {
                let closes = [];
                parts.forEach(function (p) { if (p) closes = closes.concat(p); });
                if (!closes.length) return;
                const MAX_PTS = 48;
                if (closes.length > MAX_PTS) {
                    const step = closes.length / MAX_PTS;
                    const sampled = [];
                    for (let i = 0; i < MAX_PTS; i++) sampled.push(closes[Math.floor(i * step)]);
                    closes = sampled;
                }
                const W = 96, H = 30, PAD = 3;
                let lo = closes[0], hi = closes[0];
                closes.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; });
                if (hi === lo) hi = lo + 1e-9;
                const pts = closes.map(function (v, i) {
                    const x = PAD + (i / (closes.length - 1 || 1)) * (W - PAD * 2);
                    const y = PAD + (1 - (v - lo) / (hi - lo)) * (H - PAD * 2);
                    return x.toFixed(1) + ',' + y.toFixed(1);
                }).join(' ');
                const up = closes[closes.length - 1] >= closes[0];
                const color = up ? '#22c55e' : '#ef4444';
                el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">'
                    + '<polyline points="' + pts + '" fill="none" stroke="' + color
                    + '" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>';
            });
        }

        function observeTrendSparklines(root) {
            if (!('IntersectionObserver' in window)) {
                (root || document).querySelectorAll('.hist-trend').forEach(drawTrendSparkline);
                return;
            }
            if (!_trendObserver) {
                _trendObserver = new IntersectionObserver(function (entries) {
                    entries.forEach(function (en) {
                        if (en.isIntersecting) {
                            _trendObserver.unobserve(en.target);
                            drawTrendSparkline(en.target);
                        }
                    });
                }, { rootMargin: '200px' });
            }
            (root || document).querySelectorAll('.hist-trend').forEach(function (el) {
                if (el.dataset.trendDone !== '1') _trendObserver.observe(el);
            });
        }

        function updateLoadedExportCount(loaded) {
            const button = document.getElementById('hist-export-btn');
            if (!button) return;
            button.disabled = loaded === 0;
            button.title = 'Export ' + loaded + ' loaded signals to CSV';
            button.setAttribute('aria-label', button.title);
            button.textContent = 'CSV · ' + loaded;
        }

        function renderRows(signals, replace) {
            const tbody = document.getElementById('hist-tbody');
            const countEl = document.getElementById('hist-row-count');

            if (replace && signals.length === 0) {
                tbody.innerHTML = '<tr><td colspan="11" class="hist-state"><i class="fas fa-satellite-dish"></i> No signals found for this filter.</td></tr>';
                if (countEl) countEl.textContent = '0';
                updateLoadedExportCount(0);
                return;
            }

            const fragment = signals.map(s => {
                const style    = STOCK_STYLES[s.stock] || STOCK_STYLES.SPY;
                const isCall   = (s.contractType || '').toLowerCase() === 'call';
                const dirClass = isCall ? 'call' : 'put';
                const dirIcon  = isCall ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down';
                const dirLabel = isCall ? 'CALL' : 'PUT';

                let dateStr = '—';
                let timeStr = '';
                const entryDate = etDateStr(s.timestamp);
                const closeDate = etDateStr(s.closedAt);
                if (s.timestamp) {
                    try {
                        const d = s.timestamp.toDate ? s.timestamp.toDate() : new Date(s.timestamp);
                        dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                        timeStr = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                    } catch (_) {}
                }

                /* Status badge HTML */
                const statusHtml = (function() {
                    const st = s.status || 'Open';
                    if (st === 'Open') return '<span class="hist-status-badge open">OPEN</span>';
                    if (st === 'TP1')  return '<span class="hist-status-badge tp1">TP1 HIT</span>';
                    if (st === 'TP2')  return '<span class="hist-status-badge tp2">TP2 HIT</span>';
                    if (st === 'Closed') {
                        const r = s.exitReason || '';
                        const isLoss = r === 'Initial Stop Hit' || r === 'Next-Day Continuation Failed';
                        const cls = isLoss ? 'closed-loss' : 'closed-win';
                        const label = isLoss ? 'STOPPED' : 'CLOSED';
                        const sub = r ? '<br><span class="hist-status-reason">' + r + '</span>' : '';
                        return '<span class="hist-status-badge ' + cls + '">' + label + sub + '</span>';
                    }
                    return '<span class="hist-status-badge open">' + st + '</span>';
                })();

                const priceStr   = s.price   != null ? '$' + parseFloat(s.price).toFixed(2)   : '—';
                const {archiveEntryPremium, archiveExitPremium, estimatedEntry, estimatedExit, entryKind, exitKind} = archivePremiums(s);
                /* Modeled legs keep the exact figure and carry a small
                 * est. word; recorded legs stay bare (December 25th,
                 * 2026: the tilde read as a maybe dash, the plain word
                 * says the same thing honestly). */
                const entryPremStr = archiveEntryPremium == null ? '—'
                    : '$' + archiveEntryPremium.toFixed(2) + (estimatedEntry ? ' <span class="hist-prem-note">est.</span>' : '');
                const exitPremStr = archiveExitPremium == null ? '—'
                    : '$' + archiveExitPremium.toFixed(2) + (estimatedExit ? ' <span class="hist-prem-note">est.</span>' : '');
                // Compare at the precision the archive displays. A dash or
                // a flat exit has no direction and keeps the neutral color.
                const premiumDelta = archiveEntryPremium == null || archiveExitPremium == null ? 0
                    : Math.round(archiveExitPremium * 100) - Math.round(archiveEntryPremium * 100);
                const exitTone = premiumDelta > 0 ? ' hist-prem-up' : premiumDelta < 0 ? ' hist-prem-down' : '';
                const entryPremTitle = estimatedEntry && archiveEntryPremium != null ? ' title="Estimated premium, recorded quote unavailable at entry"' : '';
                const exitPremTitle = estimatedExit && archiveExitPremium != null ? ' title="Estimated premium, recorded quote unavailable at exit"' : '';
                /* P&L per contract. The engine's realized_pnl wins when
                 * it exists: settled dollars from two real legs, shown
                 * bare. When it is null but both stored premiums are
                 * present, show the same arithmetic the Contract %
                 * column already shows, labelled est. unless both legs
                 * prove real, so a modeled leg never prints as settled
                 * money (same rule as the dashboard alerts list,
                 * December 23rd, 2026). With a premium missing there is
                 * no honest number, and the cell names what is absent
                 * instead of a bare dash. Totals still count only
                 * realized_pnl rows. */
                const realizedVal = (s.realizedPnl != null && !isNaN(Number(s.realizedPnl))) ? Number(s.realizedPnl) : null;
                const pnlEstimated = realizedVal == null && s.status === 'Closed' &&
                    archiveEntryPremium > 0 && archiveExitPremium != null;
                const pnlVal = realizedVal ?? (pnlEstimated
                    ? Math.round((archiveExitPremium - archiveEntryPremium) * 10000) / 100 : null);
                const pnlStr = pnlVal == null ? '—'
                    : (pnlVal >= 0 ? '+' : '−') + '$' + Math.abs(pnlVal).toFixed(2);
                const pnlStyle = pnlVal == null ? '' : ' style="color:' + (pnlVal >= 0 ? '#22c55e' : '#ef4444') + ';font-weight:600;"';
                const pnlNote = pnlEstimated && !(entryKind === 'real' && exitKind === 'real')
                    ? '<span class="hist-pnl-note">est.</span>'
                    : pnlVal == null && s.status === 'Closed'
                        ? '<span class="hist-pnl-note">' +
                          (archiveExitPremium == null ? 'No exit premium' : 'No entry premium') + '</span>'
                        : '';
                const pnlTitle = pnlEstimated && pnlNote
                    ? ' title="Estimated from the entry and exit premiums, one of which is modeled."' : '';
                const contractPct = (archiveEntryPremium > 0 && archiveExitPremium != null)
                    ? (archiveExitPremium - archiveEntryPremium) / archiveEntryPremium * 100 : null;
                const contractPctStr = contractPct == null ? '—'
                    : (contractPct >= 0 ? '+' : '−') + Math.abs(contractPct).toFixed(1) + '%'
                      + (!(entryKind === 'real' && exitKind === 'real')
                          ? '<span class="hist-pnl-note">est.</span>' : '');
                const contractPctStyle = contractPct == null ? '' : ' style="color:' + (contractPct >= 0 ? '#22c55e' : '#ef4444') + ';font-weight:600;"';

                const signalData = JSON.stringify({
                    stock:        s.stock,
                    contractType: s.contractType,
                    price:        s.price,
                    premium:      s.premium,
                    strike:       s.strike,
                    expiration:   s.expiration,
                    timestamp:    s.timestamp ? (s.timestamp.seconds ? { seconds: s.timestamp.seconds } : s.timestamp) : null
                }).replace(/'/g, '&#39;');

                /* Full signal payload (used by inline expansion and CSV export). */
                const fullSignalData = JSON.stringify(s).replace(/'/g, '&#39;');

                return `<tr class="hist-data-row" tabindex="0" data-full-signal='${fullSignalData}' style="--row-accent: ${style.color};">
                    <td class="hist-date-cell">
                        <span class="hist-date">${dateStr}</span>
                        ${timeStr ? '<span class="hist-time">' + timeStr + '</span>' : ''}
                    </td>
                    <td class="hist-ticker-cell">
                        <span class="hist-ticker-badge" style="background:${style.bg};color:${style.color};">${s.stock || '—'}</span>
                        ${s.signalTitle ? '<div class="hist-signal-type">' + s.signalTitle + '</div>' : ''}
                    </td>
                    <td><span class="hist-dir-badge ${dirClass}"><i class="fas ${dirIcon}"></i> ${dirLabel}</span></td>
                    <td>${statusHtml}<div class="hist-premiums-mobile">
                        <span${entryPremTitle}>Entry <b>${entryPremStr}</b></span>
                        <span${exitPremTitle}>Exit <b class="hist-prem-value${exitTone}">${exitPremStr}</b></span>
                    </div></td>
                    <td class="hist-num-cell">${priceStr}</td>
                    <td class="hist-num-cell hist-entry-prem"${entryPremTitle}>${entryPremStr}</td>
                    <td class="hist-num-cell hist-exit-prem${exitTone}"${exitPremTitle}>${exitPremStr}</td>
                    <td class="hist-num-cell"${pnlStyle}${pnlTitle}>${pnlStr}${pnlNote}</td>
                    <td class="hist-num-cell"${contractPctStyle}>${contractPctStr}</td>
                    <td class="hist-trend-cell"><span class="hist-trend" data-stock="${s.stock || ''}" data-entry-date="${entryDate}" data-close-date="${closeDate}"></span></td>
                    <td class="hist-action-cell">
                        <button class="hist-log-btn" onclick='event.stopPropagation(); logSignalToJournal(this)' data-signal='${signalData}'><i class="fas fa-book-open"></i> Log</button>
                        ${_isAdmin ? `<button class="hist-edit-btn" onclick="event.stopPropagation();openEditSignal(this)" title="Edit"><i class="fas fa-pen"></i></button>` : ''}
                    </td>
                </tr>`;
            }).join('');

            if (replace) {
                tbody.innerHTML = fragment;
                /* Fade-in new content */
                tbody.classList.remove('hist-table-in');
                void tbody.offsetWidth;
                tbody.classList.add('hist-table-in');
            } else {
                tbody.insertAdjacentHTML('beforeend', fragment);
            }

            /* Update count badge */
            if (countEl) {
                const current = parseInt(countEl.textContent) || 0;
                const loaded = replace ? signals.length : current + signals.length;
                countEl.textContent = loaded;
                updateLoadedExportCount(loaded);
            }

            /* Lazy-load the row trendlines now that the rows are in the DOM. */
            observeTrendSparklines(tbody);
        }

        /* ── Log signal to trading journal ── */
        window.logSignalToJournal = function(btn) {
            const s = JSON.parse(btn.dataset.signal);

            let dateStr = '';
            if (s.timestamp) {
                let d;
                if (s.timestamp.seconds) {
                    d = new Date(s.timestamp.seconds * 1000);
                } else {
                    d = new Date(s.timestamp);
                }
                if (!isNaN(d)) {
                    const pad = n => String(n).padStart(2, '0');
                    dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                }
            }

            const pending = {
                source:         'signal',
                ticker:         s.stock,
                tradeType:      'Option',
                direction:      'Long',
                optionType:     s.contractType,
                entryPrice:     s.premium,
                strikePrice:    s.strike,
                expirationDate: s.expiration,
                contracts:      1,
                date:           dateStr,
                notes:          `Signal: ${s.stock} ${s.contractType} $${s.strike} — Stock entry: $${s.price}`
            };

            window.openDeskTradeFromSignal?.(pending);
        };

        /* ── Signal edit modal (admin only) ── */
        function toLocalDatetimeValue(isoStr) {
            if (!isoStr) return '';
            try {
                const d = new Date(isoStr);
                if (isNaN(d)) return '';
                const pad = n => String(n).padStart(2, '0');
                return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
            } catch (_) { return ''; }
        }

        window.openEditSignal = function(btn) {
            if (!_isAdmin) return;
            const tr = btn.closest('tr');
            if (!tr) return;
            let signal;
            try { signal = JSON.parse(tr.dataset.fullSignal); } catch (_) { return; }

            document.getElementById('se-signal-id').value   = signal.id || '';
            document.getElementById('se-stock').value        = signal.stock || 'SPY';
            document.getElementById('se-contract-type').value = signal.contractType || 'Call';
            document.getElementById('se-status').value       = signal.status || 'Open';
            document.getElementById('se-signal-title').value = signal.signalTitle || '';
            document.getElementById('se-price').value        = signal.price != null ? signal.price : '';
            document.getElementById('se-strike').value       = signal.strike != null ? signal.strike : '';
            document.getElementById('se-expiration').value   = signal.expiration || '';
            document.getElementById('se-tp1-price').value    = signal.tp1Price != null ? signal.tp1Price : '';
            document.getElementById('se-tp1-at').value       = toLocalDatetimeValue(signal.tp1At);
            document.getElementById('se-tp2-price').value    = signal.tp2Price != null ? signal.tp2Price : '';
            document.getElementById('se-tp2-at').value       = toLocalDatetimeValue(signal.tp2At);
            document.getElementById('se-exit-reason').value  = signal.exitReason || '';
            document.getElementById('se-exit-price').value   = signal.exitPrice != null ? signal.exitPrice : '';
            document.getElementById('se-closed-at').value    = toLocalDatetimeValue(signal.closedAt);

            const errEl = document.getElementById('se-error');
            if (errEl) { errEl.textContent = ''; errEl.classList.remove('visible'); }
            const saveBtn = document.getElementById('se-save-btn');
            if (saveBtn) saveBtn.disabled = false;

            document.getElementById('se-backdrop').classList.add('open');
            document.getElementById('se-panel').classList.add('open');
            document.body.style.overflow = 'hidden';
        };

        function closeEditModal() {
            document.getElementById('se-backdrop').classList.remove('open');
            document.getElementById('se-panel').classList.remove('open');
            document.body.style.overflow = '';
        }

        async function saveSignalEdit() {
            if (!_isAdmin || !_supabase) return;
            const id = document.getElementById('se-signal-id').value;
            if (!id) return;

            const saveBtn = document.getElementById('se-save-btn');
            const errEl   = document.getElementById('se-error');
            if (saveBtn) saveBtn.disabled = true;
            if (errEl)   { errEl.textContent = ''; errEl.classList.remove('visible'); }

            function numOrNull(id) {
                const v = document.getElementById(id).value;
                return v !== '' ? parseFloat(v) : null;
            }
            function isoOrNull(id) {
                const v = document.getElementById(id).value;
                if (!v) return null;
                try { return new Date(v).toISOString(); } catch (_) { return null; }
            }

            const payload = {
                stock:         document.getElementById('se-stock').value,
                contract_type: document.getElementById('se-contract-type').value,
                status:        document.getElementById('se-status').value,
                signal_title:  document.getElementById('se-signal-title').value || null,
                price:         numOrNull('se-price'),
                strike:        numOrNull('se-strike'),
                expiration:    document.getElementById('se-expiration').value || null,
                tp1_price:     numOrNull('se-tp1-price'),
                tp1_at:        isoOrNull('se-tp1-at'),
                tp2_price:     numOrNull('se-tp2-price'),
                tp2_at:        isoOrNull('se-tp2-at'),
                exit_reason:   document.getElementById('se-exit-reason').value || null,
                exit_price:    numOrNull('se-exit-price'),
                closed_at:     isoOrNull('se-closed-at'),
            };

            try {
                const { error } = await _supabase
                    .from('bcs_signals')
                    .update(payload)
                    .eq('id', id);
                if (error) throw error;
                closeEditModal();
                fetchPage(true);
            } catch (err) {
                console.error('[BCS Edit]', err);
                if (errEl) {
                    errEl.textContent = err.message || 'Save failed. Check your permissions.';
                    errEl.classList.add('visible');
                }
                if (saveBtn) saveBtn.disabled = false;
            }
        }

        function wireEditModal() {
            document.getElementById('se-close-btn')?.addEventListener('click', closeEditModal);
            document.getElementById('se-cancel-btn')?.addEventListener('click', closeEditModal);
            document.getElementById('se-backdrop')?.addEventListener('click', closeEditModal);
            document.getElementById('se-save-btn')?.addEventListener('click', saveSignalEdit);
            document.addEventListener('keydown', e => { if (e.key === 'Escape') closeEditModal(); });
        }

        /* ── Filter pill event wiring ── */
        /* ── Inline row expansion (delegated, attached once) ── */
        function wireRowExpansion() {
            const tbody = document.getElementById('hist-tbody');
            if (!tbody || tbody.dataset.expansionWired === '1') return;
            tbody.dataset.expansionWired = '1';
            tbody.addEventListener('keydown', event => {
                if (event.target.matches('.hist-data-row') && ['Enter',' '].includes(event.key)) {
                    event.preventDefault();
                    event.target.click();
                }
            });
            tbody.addEventListener('click', e => {
                const tr = e.target.closest('tr.hist-data-row');
                if (!tr) return;
                if (e.target.closest('.hist-log-btn')) return;

                const next = tr.nextElementSibling;
                if (next && next.classList.contains('hist-expansion-row')) {
                    next.remove();
                    tr.classList.remove('expanded');
                    return;
                }
                /* Close any other open expansion */
                tbody.querySelectorAll('tr.hist-expansion-row').forEach(r => r.remove());
                tbody.querySelectorAll('tr.hist-data-row.expanded').forEach(r => r.classList.remove('expanded'));

                let signal = {};
                try { signal = JSON.parse(tr.dataset.fullSignal || '{}'); } catch (_) {}
                const expRow = document.createElement('tr');
                expRow.className = 'hist-expansion-row';
                expRow.dataset.fullSignal = tr.dataset.fullSignal;
                const expCell = document.createElement('td');
                expCell.colSpan = 11;
                expCell.innerHTML = (typeof window.buildSignalDetailHtml === 'function')
                    ? window.buildSignalDetailHtml(signal, expCell, { playBreakdownFirst: true, demoMode: _demoMode })
                    : '<div style="padding:1rem;color:rgba(255,255,255,0.5)">Detail panel unavailable.</div>';
                const detailActions = document.createElement('div');
                detailActions.className = 'hist-detail-actions';
                const logButton = tr.querySelector('.hist-log-btn');
                const editButton = tr.querySelector('.hist-edit-btn');
                if (normalizeSignalId(signal.id) && typeof window.openDeskPlanFromHistory === 'function') {
                    const plan = document.createElement('button');
                    plan.type = 'button';
                    plan.className = 'hist-log-btn hist-start-plan';
                    plan.textContent = 'Start plan';
                    const status = document.createElement('span');
                    status.setAttribute('role', 'status');
                    plan.addEventListener('click', async () => {
                        plan.disabled = true;
                        status.textContent = '';
                        try {
                            if (!await window.openDeskPlanFromHistory(signal)) status.textContent = 'Could not open this signal as a plan.';
                        } catch {
                            status.textContent = 'Could not open the planner. Try again.';
                        } finally {
                            plan.disabled = false;
                        }
                    });
                    detailActions.append(plan, status);
                }
                if (logButton) detailActions.appendChild(logButton.cloneNode(true));
                if (editButton) detailActions.appendChild(editButton.cloneNode(true));
                if (detailActions.children.length) expCell.appendChild(detailActions);
                expRow.appendChild(expCell);
                tr.classList.add('expanded');
                tr.parentNode.insertBefore(expRow, tr.nextSibling);
            });
        }

        function updateActiveCount() {
            const el = document.getElementById('hfc-active-count');
            if (!el) return;
            let count = 0;
            if (_filterTicker && _filterTicker !== 'ALL') count++;
            if (_filterDirection && _filterDirection !== 'ALL') count++;
            if (_filterStatus && _filterStatus !== 'ALL') count++;
            if (_filterFrom || _filterTo) count++;
            if (count > 0) {
                el.textContent = count + ' active';
                el.style.display = '';
            } else {
                el.style.display = 'none';
            }
        }

        function setDateRangeMode(mode) {
            const select = document.getElementById('hist-date-preset');
            const group = document.querySelector('.hfc-date-group');
            const value = mode || 'ALL';
            if (select) select.value = value;
            if (group) group.classList.toggle('is-custom', value === 'CUSTOM');
        }

        function syncCompactFilterControls() {
            const tickerSelect = document.getElementById('hist-ticker-select');
            const directionSelect = document.getElementById('hist-direction-select');
            const statusSelect = document.getElementById('hist-status-select');
            if (tickerSelect) tickerSelect.value = _filterTicker;
            if (directionSelect) directionSelect.value = _filterDirection;
            if (statusSelect) statusSelect.value = _filterStatus;
        }

        function wireFilters() {
            if (_filterTicker !== 'ALL') {
                const mobilePicker = document.getElementById('hist-ticker-select');
                if (mobilePicker) mobilePicker.value = _filterTicker;
                document.querySelectorAll('#hist-ticker-group .hfc-pill').forEach(button => {
                    button.classList.toggle('active', (button.dataset.ticker || button.dataset.value) === _filterTicker);
                });
            }
            const filterCard = document.getElementById('hist-filters');
            const filterToggle = document.getElementById('hist-filter-toggle');
            const tableMeta = document.querySelector('.hist-table-meta');
            const tickerSelect = document.getElementById('hist-ticker-select');
            const directionSelect = document.getElementById('hist-direction-select');
            const statusSelect = document.getElementById('hist-status-select');
            const dateSelect = document.getElementById('hist-date-preset');

            if (filterCard && tableMeta) tableMeta.insertAdjacentElement('afterend', filterCard);

            const setFilterPanelOpen = open => {
                if (!filterCard || !filterToggle) return;
                filterCard.hidden = !open;
                filterToggle.setAttribute('aria-expanded', String(open));
            };

            filterToggle?.addEventListener('click', () => {
                setFilterPanelOpen(filterToggle.getAttribute('aria-expanded') !== 'true');
            });

            document.addEventListener('keydown', e => {
                if (e.key !== 'Escape' || filterCard?.hidden) return;
                setFilterPanelOpen(false);
                filterToggle?.focus();
            });

            syncCompactFilterControls();
            if (_allowedTicker && tickerSelect) {
                tickerSelect.value = _allowedTicker;
                tickerSelect.disabled = true;
            }

            /* Locked engines stay visible and stay locked. The pill
             * carries a lock and refuses the filter, rather than
             * vanishing or returning an empty table with no reason. */
            if (_allowedTickers) {
                document.querySelectorAll('#hist-ticker-group [data-ticker]').forEach(pill => {
                    const t = pill.dataset.ticker;
                    if (t !== 'ALL' && !tickerEntitled(t)) {
                        pill.classList.add('hfc-locked');
                        pill.setAttribute('aria-disabled', 'true');
                        pill.title = t + ' is locked in your plan';
                        pill.append(Object.assign(document.createElement('span'), {className:'hfc-lock', textContent:'Locked'}));
                    }
                });
                if (tickerSelect) Array.from(tickerSelect.options).forEach(o => {
                    if (o.value !== 'ALL' && !tickerEntitled(o.value)) { o.disabled = true; o.textContent = o.value + ' · Locked'; }
                });
                if (_filterTicker !== 'ALL' && !tickerEntitled(_filterTicker)) _filterTicker = 'ALL';
            }

            /* Ticker pills */
            document.getElementById('hist-ticker-group').addEventListener('click', e => {
                const pill = e.target.closest('[data-ticker]');
                if (!pill || pill.classList.contains('hfc-locked')) return;
                document.querySelectorAll('[data-ticker]').forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                _filterTicker = pill.dataset.ticker;
                if (tickerSelect) tickerSelect.value = _filterTicker;
                updateActiveCount();
                computeAndRenderStats();
                fetchPage(true);
            });

            tickerSelect?.addEventListener('change', e => {
                filterCard.querySelector(`[data-ticker="${e.target.value}"]`)?.click();
            });

            /* Direction pills */
            filterCard.addEventListener('click', e => {
                const pill = e.target.closest('[data-dir]');
                if (!pill) return;
                document.querySelectorAll('[data-dir]').forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                _filterDirection = pill.dataset.dir;
                if (directionSelect) directionSelect.value = _filterDirection;
                updateActiveCount();
                computeAndRenderStats();
                fetchPage(true);
            });

            directionSelect?.addEventListener('change', e => {
                filterCard.querySelector(`[data-dir="${e.target.value}"]`)?.click();
            });

            /* Status pills */
            filterCard.addEventListener('click', e => {
                const pill = e.target.closest('[data-status]');
                if (!pill) return;
                document.querySelectorAll('[data-status]').forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                _filterStatus = pill.dataset.status;
                if (statusSelect) statusSelect.value = _filterStatus;
                updateActiveCount();
                fetchPage(true);
            });

            statusSelect?.addEventListener('change', e => {
                filterCard.querySelector(`[data-status="${e.target.value}"]`)?.click();
            });

            /* Date range */
            document.getElementById('hist-date-from').addEventListener('change', e => {
                _filterFrom = e.target.value ? new Date(e.target.value + 'T00:00:00') : null;
                setDateRangeMode('CUSTOM');
                updateActiveCount();
                fetchPage(true);
                fetchStatsDataset();
            });
            document.getElementById('hist-date-to').addEventListener('change', e => {
                _filterTo = e.target.value ? new Date(e.target.value + 'T23:59:59') : null;
                setDateRangeMode('CUSTOM');
                updateActiveCount();
                fetchPage(true);
                fetchStatsDataset();
            });

            dateSelect?.addEventListener('change', e => {
                const value = e.target.value;
                if (value === 'CUSTOM') {
                    setDateRangeMode('CUSTOM');
                    document.getElementById('hist-date-from')?.focus();
                    return;
                }
                if (value === 'ALL') {
                    _filterFrom = null;
                    _filterTo = null;
                    document.getElementById('hist-date-from').value = '';
                    document.getElementById('hist-date-to').value = '';
                    setDateRangeMode('ALL');
                    updateActiveCount();
                    fetchPage(true);
                    fetchStatsDataset();
                    return;
                }
                filterCard.querySelector(`[data-preset="${value.toLowerCase()}"]`)?.click();
            });

            /* Date presets */
            filterCard.addEventListener('click', e => {
                const btn = e.target.closest('[data-preset]');
                if (!btn) return;
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                let from, to;
                if (btn.dataset.preset === 'today') {
                    from = to = new Date(today);
                } else if (btn.dataset.preset === 'week') {
                    from = new Date(today);
                    from.setDate(today.getDate() - today.getDay());
                    to = new Date(today);
                } else if (btn.dataset.preset === 'month') {
                    from = new Date(today.getFullYear(), today.getMonth(), 1);
                    to = new Date(today);
                }
                const fmt = d => d.toISOString().slice(0, 10);
                document.getElementById('hist-date-from').value = fmt(from);
                document.getElementById('hist-date-to').value   = fmt(to);
                _filterFrom = new Date(fmt(from) + 'T00:00:00');
                _filterTo   = new Date(fmt(to)   + 'T23:59:59');
                setDateRangeMode(btn.dataset.preset.toUpperCase());
                updateActiveCount();
                fetchPage(true);
                fetchStatsDataset();
            });

            /* Clear button */
            document.getElementById('hist-clear-btn').addEventListener('click', () => {
                _filterTicker    = _allowedTicker || 'ALL';
                _filterDirection = 'ALL';
                _filterStatus    = 'ALL';
                _filterFrom      = null;
                _filterTo        = null;
                document.getElementById('hist-date-from').value = '';
                document.getElementById('hist-date-to').value   = '';
                document.querySelectorAll('[data-ticker]').forEach(p => p.classList.toggle('active', p.dataset.ticker === _filterTicker));
                document.querySelectorAll('[data-dir]').forEach(p => p.classList.toggle('active', p.dataset.dir === 'ALL'));
                document.querySelectorAll('[data-status]').forEach(p => p.classList.toggle('active', p.dataset.status === 'ALL'));
                syncCompactFilterControls();
                setDateRangeMode('ALL');
                updateActiveCount();
                fetchPage(true);
                fetchStatsDataset();
            });

            /* Load more */
            document.getElementById('hist-load-btn').addEventListener('click', () => fetchPage(false));

            /* CSV Export */
            document.getElementById('hist-export-btn')?.addEventListener('click', () => {
                const rows = Array.from(document.querySelectorAll('#hist-tbody tr.hist-data-row'));
                if (!rows.length) return;
                const cols = ['Date', 'Ticker', 'Direction', 'Outcome', 'Entry', 'Entry Prem', 'Exit Prem', 'Signal Type'];
                const lines = [cols.join(',')];
                rows.forEach(tr => {
                    let sig = {};
                    try { sig = JSON.parse(tr.dataset.fullSignal || '{}'); } catch(_) {}
                    const {archiveEntryPremium, archiveExitPremium, estimatedEntry, estimatedExit} = archivePremiums(sig);
                    const csvPremium = (value, estimated) => value == null ? '' : value + (estimated ? ' est.' : '');
                    const d = sig.timestamp ? new Date(sig.timestamp) : null;
                    const date = d && !isNaN(d) ? d.toLocaleDateString('en-US') : '';
                    const time = d && !isNaN(d) ? d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '';
                    const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
                    lines.push([
                        esc(date + (time ? ' ' + time : '')),
                        esc(sig.stock || ''),
                        esc(sig.contractType || ''),
                        esc(sig.status || 'Open'),
                        esc(sig.price != null ? sig.price : ''),
                        esc(csvPremium(archiveEntryPremium, estimatedEntry)),
                        esc(csvPremium(archiveExitPremium, estimatedExit)),
                        esc(sig.signalTitle || ''),
                    ].join(','));
                });
                const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
                const url  = URL.createObjectURL(blob);
                const a    = document.createElement('a');
                a.href     = url;
                a.download = 'bcs-signals-' + new Date().toISOString().slice(0,10) + '.csv';
                a.click();
                URL.revokeObjectURL(url);
            });

            /* Column sort */
            document.querySelectorAll('.hist-table thead th[data-col]').forEach(th => {
                th.addEventListener('click', () => {
                    const col = th.dataset.col;
                    if (_sortCol === col) {
                        _sortDir = _sortDir === 'desc' ? 'asc' : 'desc';
                    } else {
                        _sortCol = col;
                        _sortDir = 'desc';
                    }
                    document.querySelectorAll('.hist-table thead th').forEach(h => h.classList.remove('sorted'));
                    th.classList.add('sorted');
                    th.querySelector('.sort-icon').className =
                        'fas ' + (_sortDir === 'desc' ? 'fa-sort-down' : 'fa-sort-up') + ' sort-icon';
                    fetchPage(true);
                });
            });
        }

        window.addEventListener('pageshow', async (e) => {
            if (!e.persisted) return;
            const sb = await getSupabase();
            const { data } = await sb.auth.getSession();
            if (!data?.session) { redirectToLogin('login.html'); return; }
        });

        /* ── Signal Activity Polar Year Clock ── */

        /* ── Geometry (matches design spec exactly) ── */
        const PA_SIZE      = 680;
        const PA_CX        = 340;
        const PA_CY        = 340;
        const PA_R_INNER   = 124;
        const PA_RING_W    = 24;
        const PA_R_OUTER   = PA_R_INNER + 5 * PA_RING_W;   // 244
        const PA_SLICE_PAD = 0.0035;
        const PA_RAD_PAD   = 0.6;
        const PA_TAU       = Math.PI * 2;
        const PA_SVG_NS    = 'http://www.w3.org/2000/svg';

        const PA_MONTHS = [
            { label: 'JAN', wk: 0  }, { label: 'FEB', wk: 4  }, { label: 'MAR', wk: 9  },
            { label: 'APR', wk: 13 }, { label: 'MAY', wk: 17 }, { label: 'JUN', wk: 22 },
            { label: 'JUL', wk: 26 }, { label: 'AUG', wk: 31 }, { label: 'SEP', wk: 35 },
            { label: 'OCT', wk: 39 }, { label: 'NOV', wk: 44 }, { label: 'DEC', wk: 48 }
        ];
        const PA_DAY_LABELS = ['F', 'T', 'W', 'T', 'M'];   /* inner→outer: Fri…Mon */

        function paGoldFill(c) {
            if (c <= 0) return 'rgba(255,255,255,0.025)';
            if (c === 1) return 'rgba(179,161,125,0.30)';
            if (c === 2) return 'rgba(179,161,125,0.58)';
            if (c === 3) return 'rgba(179,161,125,0.85)';
            return '#E2CFB5';
        }

        function paRingSector(cx, cy, r1, r2, a1, a2) {
            const c1 = Math.cos(a1), s1 = Math.sin(a1);
            const c2 = Math.cos(a2), s2 = Math.sin(a2);
            const x1 = cx + r1*c1, y1 = cy + r1*s1;
            const x2 = cx + r2*c1, y2 = cy + r2*s1;
            const x3 = cx + r2*c2, y3 = cy + r2*s2;
            const x4 = cx + r1*c2, y4 = cy + r1*s2;
            const lg = (a2 - a1) > Math.PI ? 1 : 0;
            return `M ${x1.toFixed(2)} ${y1.toFixed(2)} L ${x2.toFixed(2)} ${y2.toFixed(2)} A ${r2} ${r2} 0 ${lg} 1 ${x3.toFixed(2)} ${y3.toFixed(2)} L ${x4.toFixed(2)} ${y4.toFixed(2)} A ${r1} ${r1} 0 ${lg} 0 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
        }

        function paSvg(tag, attrs, text) {
            const el = document.createElementNS(PA_SVG_NS, tag);
            if (attrs) Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
            if (text != null) el.textContent = text;
            return el;
        }

        /* ISO week 0-51, ring day 0=Fri (inner)…4=Mon (outer); -1 = weekend */
        function paWeekDay(dateObj) {
            const jan1 = new Date(dateObj.getFullYear(), 0, 1);
            const dayOfYear = Math.floor((dateObj - jan1) / 86400000);
            const jan1Dow = jan1.getDay();
            const offset = jan1Dow === 0 ? 6 : jan1Dow - 1;
            const week = Math.min(Math.floor((dayOfYear + offset) / 7), 51);
            const dow = dateObj.getDay();   // 0=Sun
            const day = dow === 0 ? -1 : 5 - dow;  // Mon=4(outer)…Fri=0(inner); Sat=-1
            return { week, day };
        }

        function paWeekToDateRange(w, year) {
            const jan1 = new Date(year, 0, 1);
            const jan1Dow = jan1.getDay() || 7; // 1=Mon ... 7=Sun
            const offset = jan1Dow - 1; // days since start of ISO week
            const startMs = jan1.getTime() + (w * 7 - offset) * 86400000;
            const start = new Date(startMs);
            const end   = new Date(startMs + 6 * 86400000);
            return { start, end };
        }

        function paBuildGrid(signals) {
            const grid = Array.from({ length: 52 }, () =>
                Array.from({ length: 5 }, () => ({ count: 0, wins: 0, losses: 0 }))
            );
            signals.forEach(sig => {
                if (!sig.timestamp) return;
                const ts  = typeof sig.timestamp === 'string' ? sig.timestamp : String(sig.timestamp);
                const dt  = new Date(ts.slice(0, 10) + 'T12:00:00Z');
                if (isNaN(dt)) return;
                const { week, day } = paWeekDay(dt);
                if (day < 0 || day > 4) return;
                const cell = grid[week][day];
                cell.count++;
                const st = String(sig.status || '').toLowerCase();
                if (st === 'tp1' || st === 'tp2') cell.wins++;
                else if (st === 'closed') cell.losses++;
            });
            return grid;
        }

        function paCurrentWeek() {
            return paWeekDay(new Date()).week;
        }

        function paBuildSvg(grid, totalSignals, year) {
            const isCurrentYear = year === new Date().getFullYear();
            const todayWeek     = isCurrentYear ? paCurrentWeek() : null;

            const svg = paSvg('svg', {
                viewBox: `0 0 ${PA_SIZE} ${PA_SIZE}`,
                width: PA_SIZE, height: PA_SIZE,
                role: 'img', 'aria-label': `Signal activity for ${year}`
            });

            /* Background disc */
            svg.appendChild(paSvg('circle', { cx: PA_CX, cy: PA_CY, r: PA_R_OUTER + 1, fill: 'rgba(255,255,255,0.012)' }));

            /* Day cells (52 weeks × 5 days) */
            for (let w = 0; w < 52; w++) {
                for (let d = 0; d < 5; d++) {
                    const cell = grid[w] && grid[w][d];
                    const cnt  = cell ? cell.count : 0;
                    const r1   = PA_R_INNER + d * PA_RING_W;
                    const r2   = r1 + PA_RING_W;
                    const a1   = (w / 52) * PA_TAU - PA_TAU / 4 + PA_SLICE_PAD;
                    const a2   = ((w + 1) / 52) * PA_TAU - PA_TAU / 4 - PA_SLICE_PAD;
                    const p    = paSvg('path', {
                        d: paRingSector(PA_CX, PA_CY, r1 + PA_RAD_PAD, r2 - PA_RAD_PAD, a1, a2),
                        fill: paGoldFill(cnt),
                        class: 'pa-cell'
                    });
                    if (cnt > 0) {
                        p.appendChild(paSvg('title', {}, `Week ${w + 1} · ${PA_DAY_LABELS[d]}: ${cnt} signal${cnt !== 1 ? 's' : ''}`));
                    }
                    svg.appendChild(p);
                }
            }

            /* Month dividers */
            PA_MONTHS.forEach(m => {
                const a = (m.wk / 52) * PA_TAU - PA_TAU / 4;
                svg.appendChild(paSvg('line', {
                    x1: (PA_CX + (PA_R_INNER - 4) * Math.cos(a)).toFixed(2),
                    y1: (PA_CY + (PA_R_INNER - 4) * Math.sin(a)).toFixed(2),
                    x2: (PA_CX + (PA_R_OUTER + 4) * Math.cos(a)).toFixed(2),
                    y2: (PA_CY + (PA_R_OUTER + 4) * Math.sin(a)).toFixed(2),
                    stroke: 'rgba(201,176,55,0.10)', 'stroke-width': '0.6'
                }));
            });

            /* Month labels */
            PA_MONTHS.forEach((m, i) => {
                const nextWk = i < PA_MONTHS.length - 1 ? PA_MONTHS[i + 1].wk : 52;
                const a  = ((m.wk + nextWk) / 2 / 52) * PA_TAU - PA_TAU / 4;
                const lr = PA_R_OUTER + 30;
                svg.appendChild(paSvg('text', {
                    x: (PA_CX + lr * Math.cos(a)).toFixed(2),
                    y: (PA_CY + lr * Math.sin(a)).toFixed(2),
                    'font-size': '14', 'font-weight': '700',
                    'font-family': 'var(--font-sans, sans-serif)',
                    fill: 'rgba(160,160,160,0.78)',
                    'text-anchor': 'middle', 'dominant-baseline': 'middle',
                    'letter-spacing': '1.8'
                }, m.label));
            });

            /* Today indicator */
            if (todayWeek != null) {
                const a = ((todayWeek + 0.5) / 52) * PA_TAU - PA_TAU / 4;
                const todayG = paSvg('g', { id: 'pa-today-indicator', opacity: '0' });
                todayG.appendChild(paSvg('line', {
                    x1: (PA_CX + (PA_R_INNER - 6) * Math.cos(a)).toFixed(2),
                    y1: (PA_CY + (PA_R_INNER - 6) * Math.sin(a)).toFixed(2),
                    x2: (PA_CX + (PA_R_OUTER + 14) * Math.cos(a)).toFixed(2),
                    y2: (PA_CY + (PA_R_OUTER + 14) * Math.sin(a)).toFixed(2),
                    stroke: '#E2CFB5', 'stroke-width': '1.3', 'stroke-dasharray': '3 3'
                }));
                todayG.appendChild(paSvg('circle', {
                    cx: (PA_CX + (PA_R_OUTER + 14) * Math.cos(a)).toFixed(2),
                    cy: (PA_CY + (PA_R_OUTER + 14) * Math.sin(a)).toFixed(2),
                    r: '4', fill: '#E2CFB5'
                }));
                svg.appendChild(todayG);
            }

            /* Day-of-week labels along 12 o'clock spoke */
            PA_DAY_LABELS.forEach((label, i) => {
                const r = PA_R_INNER + i * PA_RING_W + PA_RING_W / 2;
                svg.appendChild(paSvg('text', {
                    x: PA_CX, y: (PA_CY - r).toFixed(2), dy: '3.5',
                    'font-size': '14', 'font-weight': '700',
                    'font-family': 'var(--font-sans, sans-serif)',
                    fill: 'rgba(210,200,185,0.82)',
                    'text-anchor': 'middle', 'letter-spacing': '1'
                }, label));
            });

            /* Center figures */
            svg.appendChild(paSvg('text', {
                id: 'pa-center-num',
                x: PA_CX, y: PA_CY + 8,
                'font-size': '78', 'font-weight': '900',
                'font-family': 'var(--font-sans, sans-serif)',
                fill: '#fff', 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'letter-spacing': '-0.04em'
            }, '0'));

            return svg;
        }

        function renderHeatmapYearToggle() {
            const el = document.getElementById('hist-hm-year-toggle');
            if (!el) return;
            if (!el.children.length) {
                const currentYear = new Date().getFullYear();
                el.innerHTML = [currentYear - 1, currentYear].map(y =>
                    `<button type="button" class="pa-yr-btn" data-year="${y}">${y}</button>`
                ).join('');
                el.querySelectorAll('.pa-yr-btn').forEach(btn => {
                    btn.addEventListener('click', () => {
                        _hmYear = Number(btn.dataset.year);
                        fetchSignalHeatmap();
                    });
                });
            }
            el.querySelectorAll('.pa-yr-btn').forEach(btn => {
                const selected = Number(btn.dataset.year) === _hmYear;
                btn.classList.toggle('active', selected);
                btn.setAttribute('aria-pressed', String(selected));
            });
        }

        function renderSignalHeatmap(signals) {
            const body = document.getElementById('hist-hm-body');
            if (!body) return;

            renderHeatmapYearToggle();

            /* Keep the activity heading stable while the year toggle updates the ring. */
            const labelEl = document.getElementById('pa-year-label');
            if (labelEl) labelEl.textContent = 'Signal activity';

            const totalSignals = signals.length;
            const grid = paBuildGrid(signals);
            const svg  = paBuildSvg(grid, totalSignals, _hmYear);

            body.replaceChildren(svg);
            body.setAttribute('aria-busy', 'false');
            setHistoryStatus('hist-hm-status', '');

            /* ── Cell clockwise sweep: stagger pa-visible class week by week ── */
            const allCells = Array.from(svg.querySelectorAll('.pa-cell'));
            for (let w = 0; w < 52; w++) {
                const weekCells = allCells.slice(w * 5, (w + 1) * 5);
                const reveal = () => weekCells.forEach(c => c.classList.add('pa-visible'));
                if (reducedMotion.matches) reveal();
                else setTimeout(reveal, w * 14);
            }

            /* ── Count-up animation for center number ── */
            const centerNumEl = svg.querySelector('#pa-center-num');
            if (centerNumEl && reducedMotion.matches) {
                centerNumEl.textContent = totalSignals;
            } else if (centerNumEl && totalSignals > 0) {
                const easeOut = t => 1 - Math.pow(1 - t, 3);
                const duration = 600;
                let rafStart = null;
                setTimeout(() => {
                    function rafStep(ts) {
                        if (!rafStart) rafStart = ts;
                        const elapsed = ts - rafStart;
                        const t = Math.min(elapsed / duration, 1);
                        centerNumEl.textContent = Math.round(easeOut(t) * totalSignals);
                        if (t < 1) requestAnimationFrame(rafStep);
                    }
                    requestAnimationFrame(rafStep);
                }, 300);
            }

            /* ── Today indicator fade-in ── */
            const todayGEl = svg.querySelector('#pa-today-indicator');
            if (todayGEl && reducedMotion.matches) {
                todayGEl.style.opacity = '1';
            } else if (todayGEl) {
                setTimeout(() => {
                    todayGEl.style.transition = 'opacity 400ms ease';
                    todayGEl.style.opacity = '1';
                }, 750);
            }

            /* ── Wire clock segments to date filter ── */
            const allCellPaths = Array.from(svg.querySelectorAll('.pa-cell'));
            allCellPaths.forEach((cell, idx) => {
                const w = Math.floor(idx / 5);
                cell.style.cursor = 'pointer';
                cell.addEventListener('click', () => {
                    const { start, end } = paWeekToDateRange(w, _hmYear);
                    const fmt = d => d.toISOString().slice(0, 10);
                    const fromInput = document.getElementById('hist-date-from');
                    const toInput   = document.getElementById('hist-date-to');
                    if (fromInput) fromInput.value = fmt(start);
                    if (toInput)   toInput.value   = fmt(end);
                    _filterFrom = new Date(fmt(start) + 'T00:00:00');
                    _filterTo   = new Date(fmt(end)   + 'T23:59:59');
                    setDateRangeMode('CUSTOM');
                    updateActiveCount();
                    fetchPage(true);
                    // Scroll to table
                    const tableCard = document.querySelector('.hist-table-card');
                    if (tableCard) tableCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
                });
            });
        }

        async function fetchSignalHeatmap() {
            const request = ++_activityRequest;
            const body = byId('hist-hm-body');
            if (activitySkeleton) body?.replaceChildren(activitySkeleton.cloneNode(true));
            renderHeatmapYearToggle();
            body?.setAttribute('aria-busy', 'true');
            setHistoryStatus('hist-hm-status', 'Loading activity…');
            const settle = holdSkeleton([body, byId('hist-hm-status')],
                () => request === _activityRequest);
            try {
                if (_demoMode) {
                    await settle();
                    _activityRows = window.BCS_DEMO?.SIGNALS || [];
                    renderSignalHeatmap(_activityRows);
                    return;
                }
                if (!_supabase) throw new Error('No Supabase client');
                const from = _hmYear + '-01-01T00:00:00Z';
                const to   = (_hmYear + 1) + '-01-01T00:00:00Z';
                /* Keep paging past the PostgREST single-response cap. */
                const { rows } = await fetchAllHistoryRows(() => {
                    let q = _supabase
                        .from('bcs_signals')
                        .select('timestamp, status')
                        .order('timestamp', { ascending: false })
                        .gte('timestamp', from)
                        .lt('timestamp', to);
                    q = scopeSignals(q);
                    return q;
                }, count => {
                    if (request === _activityRequest) setHistoryStatus('hist-hm-status', 'Reading activity · ' + count.toLocaleString() + ' signals');
                });
                await settle();
                if (request === _activityRequest) renderSignalHeatmap(rows);
            } catch (_) {
                if (request !== _activityRequest) return;
                await settle();
                if (request !== _activityRequest) return;
                if (body) body.innerHTML = loadingError('Activity could not load.', { retry:'Try again' });
                wireHistoryRetry(body, () => fetchSignalHeatmap());
                body?.setAttribute('aria-busy', 'false');
                setHistoryStatus('hist-hm-status', '');
            }
        }

        async function fetchTotalSignalCount() {
            try {
                const { count } = await scopeSignals(_supabase
                    .from('bcs_signals')
                    .select('*', { count: 'exact', head: true }));
                if (count != null) {
                    _totalSignalCount = count;
                    if (_activityRows) renderSignalHeatmap(_activityRows);
                }
            } catch (_) {}
        }

        let embeddedRouteKey;
        function historyRouteKey(params) {
            return [params.get('historySignal'),params.get('historyTicker')].join('|');
        }
        export function syncEmbeddedHistoryRoute() {
            const params = new URLSearchParams(location.search);
            const key = historyRouteKey(params);
            if (key === embeddedRouteKey) return;
            embeddedRouteKey = key;
            _sourceSignalId = normalizeSignalId(params.get('historySignal'));
            document.getElementById('hist-source-filter').hidden = !_sourceSignalId;
            const ticker = (params.get('historyTicker') || '').toUpperCase();
            _filterTicker = _allowedTicker || (Object.hasOwn(STOCK_STYLES,ticker) && tickerEntitled(ticker) ? ticker : 'ALL');
            document.querySelectorAll('#hist-ticker-group [data-ticker]').forEach(p=>p.classList.toggle('active',p.dataset.ticker===_filterTicker));
            syncCompactFilterControls();
            updateActiveCount();
            void fetchPage(true);
            void fetchStatsDataset();
        }

        export async function initSignalHistory() {
            const params = new URLSearchParams(location.search);
            embeddedRouteKey = historyRouteKey(params);
            _sourceSignalId = normalizeSignalId(params.get('historySignal'));
            const linked = document.getElementById('hist-source-filter');
            linked.hidden = !_sourceSignalId;
            const requested = (params.get('historyTicker') || '').toUpperCase();
            if (Object.hasOwn(STOCK_STYLES, requested)) _filterTicker = requested;
            _supabase = await getSupabase();
            const { data: sess } = await _supabase.auth.getSession();
            const user = sess?.session?.user;
            if (!user) {
                redirectToLogin('login.html');
                return;
            }

            try {
                let staff = false;
                try {
                    staff = await isStaffUser(_supabase);
                } catch (_) {}

                if (user.user_metadata?.is_demo === true) {
                    await ensureDemoData();
                    document.documentElement.classList.remove('bcs-auth-pending');
                    _demoMode = true;
                    _userPlan = 'bundle';
                    const badgeEl = document.getElementById('hist-plan-badge');
                    if (badgeEl) badgeEl.textContent = 'Demo';
                    wireFilters();
                    wireStatsPeriod();
                    wireRowExpansion();
                    fetchPage(true);
                    fetchSignalHeatmap();
                    fetchStatsDataset();
                    window.BCS_DEMO.injectBanner();
                    return;
                }

                const viewAs = new URLSearchParams(location.search).get('view') || '';
                if (staff && (viewAs === 'signum' || viewAs === 'vigil')) {
                    // The dashboard preview has to survive a tap into
                    // History, or the locks were only ever skin deep.
                    const preview = dashboardAccess({ isStaff: true, viewAs });
                    _allowedTickers = preview.entitled;
                    _allowedTicker = preview.plan === 'single' ? preview.entitled[0] : null;
                    _userPlan = preview.plan;
                    document.documentElement.classList.remove('bcs-auth-pending');
                    const badgeEl = document.getElementById('hist-plan-badge');
                    if (badgeEl) badgeEl.textContent = preview.label + ' preview';
                    wireFilters(); wireStatsPeriod(); wireRowExpansion();
                    fetchPage(true); fetchSignalHeatmap(); fetchStatsDataset();
                    return;
                }

                if (staff) {
                    if (await checkPageMaintenance('signal-history', 'maintenance.html', true)) return;
                    document.documentElement.classList.remove('bcs-auth-pending');
                    const badgeEl = document.getElementById('hist-plan-badge');
                    _allowedTicker = null;
                    _userPlan = 'bundle';
                    try { _isAdmin = await isAdminUser(_supabase); } catch (_) {}
                    if (badgeEl) badgeEl.textContent = _isAdmin ? 'Admin' : 'Staff';
                    wireFilters();
                    wireStatsPeriod();
                    wireRowExpansion();
                    if (_isAdmin) wireEditModal();
                    fetchPage(true);
                    fetchSignalHeatmap();
                    fetchStatsDataset();
                    return;
                }

                const { state } = await fetchMemberState(_supabase);
                const accessResult = evaluateMemberStateAccess(state, {
                    requireSetup: true,
                    planType: 'bundle'
                });

                if (accessResult.status === 'setup_incomplete') {
                    window.location.href = 'welcome-setup.html';
                    return;
                }

                if (accessResult.status === 'pending_channel_selection') {
                    window.location.href = 'welcome-setup.html';
                    return;
                }

                if (accessResult.status === 'inactive') {
                    await redirectToInactiveAccount('login.html');
                    return;
                }
                if (accessResult.status === 'plan_mismatch') {
                    window.location.href = 'upgrade.html';
                    return;
                }

                if (accessResult.status === 'missing_profile' || accessResult.status === 'account_issue') {
                    await redirectToAccountIssue('login.html');
                    return;
                }

                if (await checkPageMaintenance('signal-history', 'maintenance.html', false)) return;

                document.documentElement.classList.remove('bcs-auth-pending');
                const plan = (accessResult.profile?.plan || '').toLowerCase();
                _userPlan = plan;
                const badgeEl = document.getElementById('hist-plan-badge');
                const memberAccess = dashboardAccess({ plan, allowedTicker: accessResult.profile?.allowedTicker });
                _allowedTickers = memberAccess.entitled.length ? memberAccess.entitled : ['__LOCKED__'];
                _allowedTicker = plan === 'single' ? (memberAccess.entitled[0] || null) : null;
                if (badgeEl) badgeEl.textContent = _allowedTicker ? 'Vigil · ' + _allowedTicker : (memberAccess.label || 'Member');

                wireFilters();
                wireStatsPeriod();
                wireRowExpansion();
                fetchPage(true);
                fetchSignalHeatmap();
                fetchStatsDataset();
            } catch (e) {
                document.documentElement.classList.remove('bcs-auth-pending');
                console.error('[BCS History] init error', e);
                throw e;
            }
        }

        const historyNarrow = matchMedia('(max-width:760px)');
        function syncHistoryDisclosure() {
            const overview = document.getElementById('desk-history-insights');
            if (overview) overview.open = !historyNarrow.matches;
        }
        historyNarrow.addEventListener('change', syncHistoryDisclosure);
        syncHistoryDisclosure();

        /* ── Panel entrance: fade-up when scrolled into view ── */
        (function() {
            const paPanel = document.querySelector('.pa-panel');
            if (!paPanel) return;
            const obs = new IntersectionObserver(entries => {
                entries.forEach(e => {
                    if (e.isIntersecting) {
                        e.target.classList.add('sp-visible');
                        obs.unobserve(e.target);
                    }
                });
            }, { threshold: 0.1 });
            obs.observe(paPanel);
        })();
