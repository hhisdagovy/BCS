        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { runReplay, normalizeSignals, filterReplayTradesByTicker } from '/assets/js/bcs-replay.mjs';

        const PAGE_SIZE = 50;
        let _allRows  = [];
        let _displayN = PAGE_SIZE;
        let _filterTicker  = 'ALL';
        let _filterDir     = 'ALL';
        let _filterOutcome = 'ALL';
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        /* ---- helpers ---- */
        function fmtMoney(v) {
            if (v == null || isNaN(v)) return '—';
            return '$' + Number(v).toFixed(2);
        }
        function pnlPct(entry, exit) {
            if (entry == null || exit == null || entry <= 0) return null;
            return ((exit - entry) / entry) * 100;
        }
        function fmtPnl(p) {
            if (p == null) return '—';
            const sign = p >= 0 ? '+' : '';
            return sign + p.toFixed(1) + '%';
        }
        function animateStatText(id, target, formatter) {
            const el = document.getElementById(id);
            const value = Number(target);
            if (!el || !Number.isFinite(value)) return;

            const format = typeof formatter === 'function'
                ? formatter
                : v => Math.round(v).toLocaleString();
            const finalText = format(value);

            if (el._trStatFrame) cancelAnimationFrame(el._trStatFrame);
            if (reduceMotion || value === 0) {
                el.textContent = finalText;
                return;
            }

            const duration = 4000;
            const startTime = performance.now();

            function ease(t) {
                return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
            }

            function step(now) {
                const progress = Math.min((now - startTime) / duration, 1);
                const current = value * ease(progress);
                el.textContent = progress < 1 ? format(current) : finalText;
                if (progress < 1) {
                    el._trStatFrame = requestAnimationFrame(step);
                } else {
                    el._trStatFrame = null;
                }
            }

            el.textContent = format(0);
            el._trStatFrame = requestAnimationFrame(step);
        }
        function setStatText(id, text) {
            const el = document.getElementById(id);
            if (!el) return;
            if (el._trStatFrame) cancelAnimationFrame(el._trStatFrame);
            el._trStatFrame = null;
            el.textContent = text;
        }
        function relTime(iso) {
            if (!iso) return '—';
            const then = new Date(iso).getTime();
            if (isNaN(then)) return '—';
            const diff = Math.max(0, Date.now() - then);
            const s = Math.floor(diff / 1000);
            if (s < 60)    return s + 's ago';
            const m = Math.floor(s / 60);
            if (m < 60)    return m + 'm ago';
            const h = Math.floor(m / 60);
            if (h < 24)    return h + 'h ago';
            const d = Math.floor(h / 24);
            if (d < 30)    return d + 'd ago';
            return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        }
        function chooseExit(r) {
            /* Underlying stock price at the exit moment — not an option premium. */
            if (r.exit_price != null) return Number(r.exit_price);
            if (r.tp2_price  != null) return Number(r.tp2_price);
            if (r.tp1_price  != null) return Number(r.tp1_price);
            return null;
        }
        function chooseClosedAt(r) {
            return r.closed_at || r.tp2_at || r.tp1_at || r.timestamp || null;
        }
        /* Stock-movement P/L from underlying entry → exit price, direction-aware. */
        function stockPnl(r) {
            const entry = r.price != null ? Number(r.price) : null;
            const exit  = chooseExit(r);
            if (entry == null || exit == null || entry <= 0) return null;
            const isCall = (r.contract_type || 'Call').toLowerCase() === 'call';
            return isCall
                ? ((exit  - entry) / entry) * 100
                : ((entry - exit ) / entry) * 100;
        }
        function normalizeExitReason(s) {
            return s ? String(s).trim().toLowerCase() : '';
        }
        const TERMINAL_EXIT_REASONS = new Set([
            'TP3 Final Target', 'TP2 hit', 'TP1 hit',
            'Initial Stop Hit', 'Next-Day Continuation Failed',
            'Thursday Force Close', 'SPY End Of Day Close', 'Trailing Stop Hit',
        ].map(s => s.trim().toLowerCase()));

        /* Exits where the Algo's close verdict is that the setup failed before
           any target was banked. The Telegram TP alert fires on a level touch,
           so a stray tp1_at/tp2_at stamp can land on a trade the exit manager
           never promoted into TP management. The close verdict wins: a TP stamp
           on one of these rows does not make the trade a win. A stamp also only
           counts when its touch price was recorded alongside it. */
        const FAILED_SETUP_EXITS = new Set([
            'Initial Stop Hit', 'Next-Day Continuation Failed',
        ].map(s => s.trim().toLowerCase()));

        function hasFailedSetupExit(r) {
            return FAILED_SETUP_EXITS.has(normalizeExitReason(r.exit_reason));
        }
        function hasTp2Hit(r) {
            if (hasFailedSetupExit(r)) return false;
            const reason = normalizeExitReason(r.exit_reason);
            const status = String(r.status || '').trim().toLowerCase();
            return (r.tp2_at != null && r.tp2_price != null) || status === 'tp2'
                || reason === 'tp2 hit' || reason === 'tp3 final target';
        }
        function hasTp1Hit(r) {
            if (hasFailedSetupExit(r)) return false;
            const reason = normalizeExitReason(r.exit_reason);
            const status = String(r.status || '').trim().toLowerCase();
            return (r.tp1_at != null && r.tp1_price != null) || hasTp2Hit(r)
                || status === 'tp1' || reason === 'tp1 hit';
        }
        function isResolved(r) {
            if (hasTp1Hit(r) || hasTp2Hit(r)) return true;
            return TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason));
        }

        /* Win = terminal-exit signal that also hit TP1, matching signal-history methodology. */
        function isWinner(r) {
            if (!r.exit_reason) return false;
            if (!TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason))) return false;
            return hasTp1Hit(r);
        }

        /* ---- data ----
           Paged to completion, not capped. The Win Rate and Resolved Trades
           tiles are computed from these rows, so a partial fetch would publish
           a wrong rate with no visible symptom. Asking for an exact count and
           paging until we hold every row makes the result independent of
           whatever server-side row ceiling is in effect. */
        const ROWS_PER_PAGE = 1000;
        const MAX_PAGES = 25;   // hard stop so a bad count can't spin forever
        const CLOSED_COLUMNS = 'id, stock, contract_type, signal_title, status, strike, expiration, premium, price, tp1_price, tp2_price, tp1_at, tp2_at, exit_price, exit_reason, closed_at, timestamp';

        async function loadClosedSignals() {
            try {
                const sb = await getSupabase();
                const rows = [];
                let total = null;
                for (let page = 0; page < MAX_PAGES; page += 1) {
                    const from = page * ROWS_PER_PAGE;
                    const { data, error, count } = await sb
                        .from('bcs_signals')
                        .select(CLOSED_COLUMNS, { count: 'exact' })
                        .eq('status', 'Closed')
                        /* id breaks ties so a row can't shift between pages */
                        .order('closed_at', { ascending: false, nullsFirst: false })
                        .order('id', { ascending: true })
                        .range(from, from + ROWS_PER_PAGE - 1);
                    if (error) throw error;
                    const batch = data || [];
                    rows.push(...batch);
                    if (total == null && typeof count === 'number') total = count;
                    /* Stop only on proof of completeness: either we hold the
                       counted total, or the server returned nothing more. */
                    if (!batch.length) break;
                    if (total != null && rows.length >= total) break;
                }
                if (total != null && rows.length < total) {
                    console.warn('[BCS Track Record] fetched ' + rows.length + ' of ' + total + ' closed signals');
                }
                return rows;
            } catch (err) {
                console.error('[BCS Track Record]', err);
                return null;
            }
        }

        /* Marketing stats RPC — same source of truth used by the homepage.
           Returns a jsonb with profit_factor, win_loss_ratio, per_signal_edge,
           best_win, best_streak, win_rate, tp1_hit_rate, avg_win, avg_loss,
           and total_alerts. */
        async function fetchMarketingStats() {
            try {
                const sb = await getSupabase();
                const { data, error } = await sb.rpc('bcs_signals_marketing_stats');
                if (error) throw error;
                return data || null;
            } catch (err) {
                console.warn('[BCS Track Record] marketing stats fetch failed', err);
                return null;
            }
        }

        function renderStats(stats) {
            /* trWin and trResolved are deliberately absent: they are derived
               from the live rows by renderOutcomeTiles(), not from the RPC. */
            const statIds = ['trHero', 'trPF', 'trWlRatio', 'trEdge', 'trAvgWin', 'trAvgLoss'];
            if (!stats) {
                statIds.forEach(id => setStatText(id, '—'));
                return;
            }

            const headline = stats && stats.total_alerts != null
                ? Number(stats.total_alerts)
                : null;
            if (headline != null && Number.isFinite(headline)) {
                animateStatText('trHero', headline, v => Math.round(v).toLocaleString());
            } else {
                setStatText('trHero', '—');
            }

            const get = key =>
                (stats && stats[key] != null && Number.isFinite(Number(stats[key])))
                    ? Number(stats[key])
                    : null;
            const render = (id, key, formatter) => {
                const value = get(key);
                if (value == null) {
                    setStatText(id, '—');
                    return;
                }
                animateStatText(id, value, formatter);
            };

            /* Main edge tiles */
            render('trPF',      'profit_factor',   v => v.toFixed(2));
            render('trWlRatio', 'win_loss_ratio',  v => v.toFixed(1) + '×');
            render('trEdge',    'per_signal_edge', v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%');

            /* Detail strip. Avg Winner / Avg Loser stay on the RPC: they are the
               stock-movement return model, which is measured, not TP-based. */
            render('trAvgWin',  'avg_win',       v => (v > 0 ? '+' : '') + v.toFixed(1) + '%');
            render('trAvgLoss', 'avg_loss',      v => v > 0 ? '−' + v.toFixed(1) + '%' : '0.0%');
        }

        /* ---- Win Rate + Resolved Trades: derived from the live rows ----
           These two are computed here rather than read from the marketing-stats
           RPC on purpose. The RPC's tp1_hit_rate counts any tp1_at/tp2_at stamp,
           including stamps that contradict the trade's own close verdict, so it
           reported a materially higher win rate than the ledger and the
           per-ticker cards on this same page were showing.

           Computing from _allRows means one rule (isWinner) produces the
           headline, the Wins/Losses filter, and every per-ticker card, so they
           cannot drift apart, and the number moves with the 90s refresh instead
           of waiting on a database deploy. Denominator is the terminal-exit set,
           identical to renderPerTicker(), so the per-ticker counts sum to the
           Resolved Trades figure exactly. */
        function outcomeTotals() {
            const withTerminalExit = _allRows.filter(
                r => TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason)));
            const wins = withTerminalExit.filter(hasTp1Hit).length;
            return { resolved: withTerminalExit.length, wins };
        }
        function renderOutcomeTiles() {
            const { resolved, wins } = outcomeTotals();
            if (!resolved) {
                setStatText('trWin', '—');
                setStatText('trResolved', '—');
                return;
            }
            animateStatText('trWin', (wins / resolved) * 100, v => Math.round(v) + '%');
            animateStatText('trResolved', resolved, v => Math.round(v).toLocaleString());
        }

        /* ---- per-ticker breakdown ----
           Computed from the already-loaded closed-signal rows (no extra query).
           Only resolved trades (those with a recorded exit_reason) are counted,
           matching how the headline outcome metrics are measured. */
        const TR_BT_ORDER = ['SPY', 'TSLA', 'META', 'AAPL', 'NVDA', 'AMZN'];
        function renderPerTicker() {
            const host = document.getElementById('trByTicker');
            if (!host) return;
            const cards = TR_BT_ORDER.map(sym => {
                const resolved = _allRows.filter(r => r.stock === sym && isResolved(r));
                const n = resolved.length;
                if (!n) {
                    return '<div class="tr-bt-card"><div class="tr-bt-top">'
                        + '<span class="tr-bt-sym">' + sym + '</span>'
                        + '<span class="tr-bt-count">No closed data</span></div>'
                        + '<div class="tr-bt-metric"><div class="tr-bt-mval">—</div><div class="tr-bt-mlabel">Win Rate</div></div>'
                        + '</div>';
                }
                const withTerminalExit = resolved.filter(r => TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason)));
                const wins = withTerminalExit.filter(hasTp1Hit).length;
                const winPct = withTerminalExit.length > 0 ? Math.round((wins / withTerminalExit.length) * 100) : 0;
                return '<div class="tr-bt-card"><div class="tr-bt-top">'
                    + '<span class="tr-bt-sym">' + sym + '</span>'
                    + '<span class="tr-bt-count">' + n + ' closed</span></div>'
                    + '<div class="tr-bt-metric"><div class="tr-bt-mval gold">' + winPct + '%</div><div class="tr-bt-mlabel">Win Rate</div></div>'
                    + '</div>';
            }).join('');
            host.innerHTML = cards;
        }

        /* ---- filtering + table ---- */
        function filteredRows() {
            return _allRows.filter(r => {
                if (_filterTicker !== 'ALL' && r.stock !== _filterTicker) return false;
                if (_filterDir    !== 'ALL' && r.contract_type !== _filterDir) return false;
                if (_filterOutcome === 'WIN'  && !isWinner(r)) return false;
                if (_filterOutcome === 'LOSS' &&  isWinner(r)) return false;
                return true;
            });
        }

        function renderTable() {
            const tbody = document.getElementById('trBody');
            const counterEl = document.getElementById('trCounter');
            const loadMoreBtn = document.getElementById('trLoadMore');
            const rows = filteredRows();

            counterEl.innerHTML = '<b>' + rows.length + '</b> signals'
                + (rows.length !== _allRows.length ? ' <span class="tr-results-of">of ' + _allRows.length + '</span>' : '');

            if (!rows.length) {
                tbody.innerHTML = '<tr><td colspan="6" class="tr-state"><i class="fas fa-satellite-dish"></i> No closed signals match this filter.</td></tr>';
                loadMoreBtn.style.display = 'none';
                return;
            }

            const showing = rows.slice(0, _displayN);
            tbody.innerHTML = showing.map(r => {
                /* Entry / Exit feed the Stock Move cell's underlying-price subtext;
                   stockPnl is the measured direction-aware move. */
                const entry  = r.price != null ? Number(r.price) : null;
                const exit   = chooseExit(r);
                const pnl    = stockPnl(r);
                const winLoss = pnl != null && pnl >= 0 ? 'win' : 'loss';
                const dir    = (r.contract_type || 'Call').toLowerCase();
                const closedRel = relTime(chooseClosedAt(r));
                const strike = r.strike != null ? '$' + Number(r.strike).toFixed(2) : '—';
                return '<tr>'
                    + tradeCell(r, dir, strike)
                    + contractOpenCell(r)
                    + stockMoveCell(r, entry, exit, pnl, winLoss)
                    + potentialReturnCell(r)
                    + '<td class="tr-exit-reason" data-label="Exit">' + (r.exit_reason || '—') + '</td>'
                    + '<td class="tr-closed-time" data-label="Closed">' + closedRel + '</td>'
                    + '</tr>';
            }).join('');

            if (rows.length > _displayN) {
                loadMoreBtn.style.display = 'block';
                loadMoreBtn.textContent = 'Show all ' + rows.length + ' closed trades';
                loadMoreBtn.disabled = false;
            } else {
                loadMoreBtn.style.display = 'none';
            }
        }

        /* ---- wiring ---- */
        /* Each filter is a native select, so the rail stays compact and the
           keyboard, screen-reader and mobile-picker behaviour comes for free.
           Same pattern as the signal-history filter bar. */
        function wireSelect(selectId, onChange) {
            const el = document.getElementById(selectId);
            if (!el) return;
            el.addEventListener('change', () => {
                onChange(el.value);
                _displayN = PAGE_SIZE;
                renderTable();
            });
        }

        function wireLoadMore() {
            const btn = document.getElementById('trLoadMore');
            btn.addEventListener('click', () => {
                _displayN = Number.MAX_SAFE_INTEGER;
                renderTable();
            });
        }

        /* ================================================================
           POTENTIAL RETURN MODEL
           Runs the shared replay engine (/assets/js/bcs-replay.mjs) over the
           resolved-signal history and maps each trade's modeled dollar P&L
           onto its table row. Account size is the only variable; all
           other assumptions stay at the engine defaults. Zero math lives here.
           ================================================================ */
        /* Slider stops — account sizes that drive the model. The range input
           value (0–4) indexes into this list. */
        const TR_ACCOUNTS = [1000, 5000, 10000, 50000, 100000];
        let _modelAccount  = 10000;
        let _replayMap     = new Map();
        let _replaySummary = null;
        let _modeledCur    = 0;
        let _modelDebounce = null;

        const mdlEl = id => document.getElementById(id);
        function fmtSignedMoney0(v) {
            if (v == null || !Number.isFinite(v)) return '\u2014';
            return (v < 0 ? '\u2212$' : '+$') + Math.abs(Math.round(v)).toLocaleString();
        }
        function replayKey(entryAt, ticker, contractType, contractCost) {
            return [entryAt, String(ticker || '').toUpperCase(),
                    String(contractType || '').toLowerCase(),
                    Math.round(Number(contractCost) || 0)].join('|');
        }

        /* Build the per-trade replay once for the current account size. Only
           resolved signals (those with a confirmed exit_reason) are modeled. */
        function buildReplayMap() {
            _replayMap = new Map();
            _replaySummary = null;
            const resolved = _allRows.filter(r => r.exit_reason != null && String(r.exit_reason).trim() !== '');
            const trades = filterReplayTradesByTicker(normalizeSignals(resolved), _filterTicker);
            if (!trades.length) { updateModeledReadout(); return; }
            const result = runReplay(trades, {
                startingAccount: Math.max(1, _modelAccount),
                contractPricing: true,
                timeDecay: true,
            });
            _replaySummary = result.summary;
            for (const row of result.rows) {
                _replayMap.set(
                    replayKey(row.entry_at, row.ticker, row.contract_type, row.contractCost),
                    { pnl: row.pnl, contracts: row.contracts, accepted: row.accepted, blockReason: row.blockReason }
                );
            }
            updateModeledReadout();
        }

        /* Headline modeled figure in the deck: the replay's portfolio total
           (ending − starting equity) at the current account size. Counts up to
           the new value on the site reveal curve. Engine-derived, not recomputed. */
        function tweenMoney(el, from, to, dur) {
            if (reduceMotion) { el.textContent = fmtSignedMoney0(to); return; }
            if (el._trMoneyFrame) cancelAnimationFrame(el._trMoneyFrame);
            const t0 = performance.now();
            (function step(now) {
                let p = Math.min(1, (now - t0) / dur);
                p = 1 - Math.pow(1 - p, 5); /* easeOutQuint ~ cubic-bezier(0.12,1,0.28,1) */
                el.textContent = fmtSignedMoney0(from + (to - from) * p);
                el._trMoneyFrame = p < 1 ? requestAnimationFrame(step) : null;
            })(t0);
        }
        function updateModeledReadout() {
            const el = mdlEl('trModeledAmt');
            if (!el) return;
            const scopeEl = mdlEl('trModeledCap');
            if (scopeEl) scopeEl.textContent = (_filterTicker === 'ALL' ? 'All Tickers' : _filterTicker + ' Only') + ' · 10% Base Risk';
            if (!_replaySummary) {
                if (el._trMoneyFrame) cancelAnimationFrame(el._trMoneyFrame);
                el.textContent = '—';
                el.classList.remove('loss');
                _modeledCur = 0;
                return;
            }
            const gross = _replaySummary.endingEquity - _replaySummary.startingEquity;
            el.classList.toggle('loss', gross < 0);
            tweenMoney(el, _modeledCur, gross, 520);
            _modeledCur = gross;
        }

        /* Cost to open one contract: the entry premium times 100. */
        function contractOpenCell(r) {
            const premium = r.premium == null ? null : Number(r.premium);
            if (premium == null || !(premium > 0)) {
                return '<td class="col-right tr-pr" data-label="Contract"><span class="tr-pr-na">—</span></td>';
            }
            return '<td class="col-right tr-pr" data-label="Contract">$' + Math.round(premium * 100).toLocaleString()
                + '<span class="tr-pr-sub">$' + premium.toFixed(2) + ' premium</span></td>';
        }

        /* Merged trade-identity cell: ticker + direction pill on top, strike and
           expiry as the subtext beneath. Replaces four separate columns. */
        function tradeCell(r, dir, strike) {
            const sub = [];
            if (strike && strike !== '—') sub.push(strike + ' strike');
            if (r.expiration) sub.push(r.expiration);
            return '<td class="tr-trade">'
                + '<div class="tr-trade-top">'
                + '<span class="tr-ticker">' + (r.stock || '—') + '</span>'
                + '<span class="tr-dir-pill ' + dir + '">' + dir.toUpperCase() + '</span>'
                + '</div>'
                + (sub.length ? '<div class="tr-trade-sub">' + sub.join(' · ') + '</div>' : '')
                + '</td>';
        }

        /* Measured stock-movement outcome: direction-aware P/L percent with the
           underlying entry → exit prices folded in as subtext. A trade can hit
           TP1 and still close below entry (trailing exits); it stays a win in
           the outcome filter, so say why or the red percent reads as a bug. */
        function stockMoveCell(r, entry, exit, pnl, winLoss) {
            if (pnl == null) {
                return '<td class="col-right tr-pnl" data-label="Outcome"><span class="tr-pr-na">—</span></td>';
            }
            const flow = (entry != null && exit != null)
                ? '<span class="tr-pnl-sub">' + fmtMoney(entry) + ' → ' + fmtMoney(exit) + '</span>'
                : '';
            const tpNote = (pnl < 0 && isWinner(r))
                ? '<span class="tr-pnl-sub tr-pnl-tpnote">TP1 hit before exit</span>'
                : '';
            return '<td class="col-right tr-pnl ' + winLoss + '" data-label="Outcome">' + fmtPnl(pnl) + flow + tpNote + '</td>';
        }

        /* Render the Potential Return <td> for one raw signal row. This is the
           fenced "modeled" column: account-scaled, driven by the model bar. */
        function potentialReturnCell(r) {
            const premium = r.premium == null ? null : Number(r.premium);
            if (premium == null || !(premium > 0)) {
                return '<td class="col-right tr-pr tr-modeled" data-label="Modeled"><span class="tr-pr-na">\u2014</span></td>';
            }
            const rep = _replayMap.get(replayKey(r.timestamp, r.stock, r.contract_type || 'Call', premium * 100));
            if (!rep) {
                return '<td class="col-right tr-pr tr-modeled" data-label="Modeled"><span class="tr-pr-na">\u2014</span></td>';
            }
            if (!rep.accepted) {
                return '<td class="col-right tr-pr tr-modeled" data-label="Modeled"><span class="tr-pr-skip">Skipped</span>'
                    + '<span class="tr-pr-sub">' + (rep.blockReason || 'not sized in') + '</span></td>';
            }
            const cls = rep.pnl >= 0 ? 'win' : 'loss';
            const sub = rep.contracts + (rep.contracts === 1 ? ' contract' : ' contracts');
            return '<td class="col-right tr-pr tr-modeled ' + cls + '" data-label="Modeled">' + fmtSignedMoney0(rep.pnl)
                + '<span class="tr-pr-sub">' + sub + '</span></td>';
        }

        function refreshModel() {
            buildReplayMap();
            renderTable();
        }
        function refreshModelDebounced() {
            clearTimeout(_modelDebounce);
            _modelDebounce = setTimeout(refreshModel, 140);
        }
        /* Paint the slider fill, handle and value to the current stop. The CSS
           transitions glide them on the site reveal curve. */
        function paintSlider() {
            const input = mdlEl('trModelAccount');
            const fill = mdlEl('trSliderFill');
            const handle = mdlEl('trSliderHandle');
            const val = mdlEl('trSliderVal');
            if (!input) return;
            const i = Number(input.value);
            const pct = (i / (TR_ACCOUNTS.length - 1)) * 100;
            if (fill)   fill.style.width = pct + '%';
            if (handle) handle.style.left = pct + '%';
            if (val) {
                val.style.left = pct + '%';
                val.textContent = '$' + TR_ACCOUNTS[i].toLocaleString();
            }
        }
        function setupSlider() {
            const input = mdlEl('trModelAccount');
            if (!input) return;
            input.addEventListener('input', () => {
                _modelAccount = TR_ACCOUNTS[Number(input.value)] || 10000;
                paintSlider();
                refreshModelDebounced();
            });
            paintSlider();
        }

        /* ---- boot ---- */
        (async function init() {
            wireSelect('trTickerSelect',  v => { _filterTicker = v; buildReplayMap(); });
            wireSelect('trDirSelect',     v => _filterDir     = v);
            wireSelect('trOutcomeSelect', v => _filterOutcome = v);
            wireLoadMore();
            setupSlider();

            const [rows, stats] = await Promise.all([
                loadClosedSignals(),
                fetchMarketingStats()
            ]);

            /* Scoreboard reflects the whole-system stats from the RPC regardless
               of the per-row filters below — keeps the headline numbers identical
               to the homepage and prevents the user from "filtering away" the
               edge metrics. */
            renderStats(stats);

            if (rows == null) {
                document.getElementById('trBody').innerHTML =
                    '<tr><td colspan="6" class="tr-state error"><i class="fas fa-circle-exclamation"></i> Couldn\'t load signals. Please try refreshing.</td></tr>';
                document.getElementById('trCounter').textContent = '';
                return;
            }

            _allRows = rows;
            buildReplayMap();
            renderTable();
            renderPerTicker();
            renderOutcomeTiles();

            /* Keep the dataset live: re-fetch closed signals on an interval so a
               newly closed trade joins the table and the model without a reload.
               Current filters, sort, and model account are preserved. */
            setInterval(async () => {
                const fresh = await loadClosedSignals();
                if (fresh == null) return; // keep showing existing data on a transient failure
                _allRows = fresh;
                buildReplayMap();
                renderTable();
                renderPerTicker();
                renderOutcomeTiles();
            }, 90 * 1000);
        })();
