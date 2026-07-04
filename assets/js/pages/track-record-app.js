        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { runReplay, normalizeSignals } from '/assets/js/bcs-replay.mjs';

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

        function hasTp2Hit(r) {
            const reason = normalizeExitReason(r.exit_reason);
            const status = String(r.status || '').trim().toLowerCase();
            return r.tp2_at != null || status === 'tp2'
                || reason === 'tp2 hit' || reason === 'tp3 final target';
        }
        function hasTp1Hit(r) {
            const reason = normalizeExitReason(r.exit_reason);
            const status = String(r.status || '').trim().toLowerCase();
            return r.tp1_at != null || hasTp2Hit(r)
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

        /* ---- data ---- */
        async function loadClosedSignals() {
            try {
                const sb = await getSupabase();
                const { data, error } = await sb
                    .from('bcs_signals')
                    .select('id, stock, contract_type, signal_title, status, strike, expiration, premium, price, tp1_price, tp2_price, tp1_at, tp2_at, exit_price, exit_reason, closed_at, timestamp')
                    .eq('status', 'Closed')
                    .order('closed_at', { ascending: false, nullsFirst: false })
                    .limit(1000);
                if (error) throw error;
                return data || [];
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
            const statIds = ['trHero', 'trPF', 'trWlRatio', 'trEdge', 'trWin', 'trTp1', 'trAvgWin', 'trAvgLoss'];
            if (!stats) {
                statIds.forEach(id => setStatText(id, '—'));
                return;
            }

            const KNOWN_FLOOR = 713;
            const headline = stats && stats.total_alerts != null
                ? Math.max(Number(stats.total_alerts), KNOWN_FLOOR)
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

            /* Detail strip */
            render('trWin',     'win_rate',      v => Math.round(v) + '%');
            render('trTp1',     'tp1_hit_rate',  v => Math.round(v) + '%');
            render('trAvgWin',  'avg_win',       v => (v > 0 ? '+' : '') + v.toFixed(1) + '%');
            render('trAvgLoss', 'avg_loss',      v => v > 0 ? '−' + v.toFixed(1) + '%' : '0.0%');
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
                        + '<div class="tr-bt-metrics">'
                        + '<div class="tr-bt-metric"><div class="tr-bt-mval">—</div><div class="tr-bt-mlabel">Win Rate</div></div>'
                        + '<div class="tr-bt-metric"><div class="tr-bt-mval">—</div><div class="tr-bt-mlabel">TP1 Hit</div></div>'
                        + '<div class="tr-bt-metric"><div class="tr-bt-mval">—</div><div class="tr-bt-mlabel">Avg Move</div></div>'
                        + '</div></div>';
                }
                const withTerminalExit = resolved.filter(r => TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason)));
                const wins = withTerminalExit.filter(hasTp1Hit).length;
                const tp1  = resolved.filter(hasTp1Hit).length;
                const moves = resolved.map(stockPnl).filter(v => v != null);
                const avgMove = moves.length ? moves.reduce((a, b) => a + b, 0) / moves.length : null;
                const winPct = withTerminalExit.length > 0 ? Math.round((wins / withTerminalExit.length) * 100) : 0;
                const tp1Pct = n > 0 ? Math.round((tp1 / n) * 100) : 0;
                const avgCls = avgMove == null ? '' : (avgMove >= 0 ? 'win' : 'loss');
                const avgTxt = avgMove == null ? '—'
                    : (avgMove >= 0 ? '+' : '−') + Math.abs(avgMove).toFixed(1) + '%';
                return '<div class="tr-bt-card"><div class="tr-bt-top">'
                    + '<span class="tr-bt-sym">' + sym + '</span>'
                    + '<span class="tr-bt-count">' + n + ' closed</span></div>'
                    + '<div class="tr-bt-metrics">'
                    + '<div class="tr-bt-metric"><div class="tr-bt-mval gold">' + winPct + '%</div><div class="tr-bt-mlabel">Win Rate</div></div>'
                    + '<div class="tr-bt-metric"><div class="tr-bt-mval">' + tp1Pct + '%</div><div class="tr-bt-mlabel">TP1 Hit</div></div>'
                    + '<div class="tr-bt-metric"><div class="tr-bt-mval ' + avgCls + '">' + avgTxt + '</div><div class="tr-bt-mlabel">Avg Move</div></div>'
                    + '</div></div>';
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
                    + stockMoveCell(entry, exit, pnl, winLoss)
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
        const TAB_GROUP_IDS = ['trTickerTabs', 'trDirTabs', 'trOutcomeTabs'];

        /* Slide the gold underline to the active tab in a group. */
        function placeTabInd(wrap) {
            if (!wrap) return;
            const active = wrap.querySelector('.tr-tab.active');
            const ind = wrap.querySelector('.tr-tab-ind');
            if (active && ind) {
                ind.style.left = active.offsetLeft + 'px';
                ind.style.width = active.offsetWidth + 'px';
            }
        }
        function placeAllTabInds() {
            TAB_GROUP_IDS.forEach(id => placeTabInd(document.getElementById(id)));
        }

        function wireTabs(groupId, prop, onChange) {
            const wrap = document.getElementById(groupId);
            if (!wrap) return;
            placeTabInd(wrap);
            wrap.querySelectorAll('.tr-tab').forEach(btn => {
                btn.addEventListener('click', () => {
                    wrap.querySelectorAll('.tr-tab').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    placeTabInd(wrap);
                    onChange(btn.dataset[prop]);
                    _displayN = PAGE_SIZE;
                    renderTable();
                });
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
        /* Buyer-controlled cost assumption. Defaults are conservative, not a
           claim about any member's real broker. Commission is per contract per
           side; slippage is a percent of premium per side. */
        let _costComm      = 0.65;
        let _costSlipPct   = 2;
        let _replayTotalCost = 0;

        /* Modeled round-trip cost for one trade: commission per contract plus
           slippage as a percent of the premium, charged on entry and exit. An
           estimate the buyer dials in, never a measured fill. */
        function tradeCost(contracts, contractCost) {
            const n    = Number(contracts) || 0;
            const prem = Number(contractCost) || 0; /* premium × 100 = $ to open one contract */
            const perSide = _costComm + (_costSlipPct / 100) * prem;
            return n * 2 * perSide;
        }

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
            const trades = normalizeSignals(resolved);
            if (!trades.length) { updateModeledReadout(); return; }
            const result = runReplay(trades, {
                startingAccount: Math.max(1, _modelAccount),
                contractPricing: true,
                timeDecay: true,
            });
            _replaySummary = result.summary;
            _replayTotalCost = 0;
            for (const row of result.rows) {
                if (row.accepted) _replayTotalCost += tradeCost(row.contracts, row.contractCost);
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
            const netEl = mdlEl('trModeledNet');
            if (!el) return;
            if (!_replaySummary) {
                if (el._trMoneyFrame) cancelAnimationFrame(el._trMoneyFrame);
                el.textContent = '—';
                el.classList.remove('loss');
                if (netEl) { netEl.textContent = '—'; netEl.classList.remove('loss'); }
                _modeledCur = 0;
                return;
            }
            const gross = _replaySummary.endingEquity - _replaySummary.startingEquity;
            el.classList.toggle('loss', gross < 0);
            tweenMoney(el, _modeledCur, gross, 520);
            _modeledCur = gross;
            if (netEl) {
                const net = gross - _replayTotalCost;
                netEl.classList.toggle('loss', net < 0);
                netEl.textContent = fmtSignedMoney0(net);
            }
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
           underlying entry → exit prices folded in as subtext. */
        function stockMoveCell(entry, exit, pnl, winLoss) {
            if (pnl == null) {
                return '<td class="col-right tr-pnl" data-label="Outcome"><span class="tr-pr-na">—</span></td>';
            }
            const flow = (entry != null && exit != null)
                ? '<span class="tr-pnl-sub">' + fmtMoney(entry) + ' → ' + fmtMoney(exit) + '</span>'
                : '';
            return '<td class="col-right tr-pnl ' + winLoss + '" data-label="Outcome">' + fmtPnl(pnl) + flow + '</td>';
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

        /* Wire the commission + slippage inputs. Each change re-derives the
           modeled cost and net readout; the gross engine output is untouched. */
        function setupCostInputs() {
            const c = mdlEl('trCostComm');
            const s = mdlEl('trCostSlip');
            const onChange = () => {
                const cv = c ? parseFloat(c.value) : NaN;
                const sv = s ? parseFloat(s.value) : NaN;
                _costComm    = Number.isFinite(cv) && cv >= 0 ? cv : 0;
                _costSlipPct = Number.isFinite(sv) && sv >= 0 ? sv : 0;
                refreshModelDebounced();
            };
            if (c) c.addEventListener('input', onChange);
            if (s) s.addEventListener('input', onChange);
        }

        /* ---- boot ---- */
        (async function init() {
            wireTabs('trTickerTabs',   'ticker',  v => _filterTicker  = v);
            wireTabs('trDirTabs',      'dir',     v => _filterDir     = v);
            wireTabs('trOutcomeTabs',  'outcome', v => _filterOutcome = v);
            wireLoadMore();
            setupSlider();
            setupCostInputs();
            /* Reposition the underline indicators once fonts settle and on resize. */
            window.addEventListener('load', placeAllTabInds);
            window.addEventListener('resize', placeAllTabInds);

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
            }, 90 * 1000);
        })();
