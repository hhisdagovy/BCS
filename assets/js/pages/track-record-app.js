        import { ledgerModel, ledgerKey } from '../public-ledger.mjs';
        // Our own API first, plain PostgREST second, and no third-party
        // client library anywhere on the path: the esm.sh import behind
        // supabase-browser.js left this ledger dead in shielded
        // browsers, the same failure the homepage simulator had.
        import { snapshot } from '../public-snapshot.mjs?v=20261225-history';
        import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, supabaseRestReady } from '../supabase-config.mjs?v=20261225-rest';
        import { aggregateModeledContractEdge, CONTRACT_MULTIPLIER } from '../bcs-replay.mjs';
        import { loadClosedSignalsRest, fetchMarketingStatsRest, publicTrades, terminalSignals, formatReplayGain } from '../public-replay.mjs?v=20261226-numbers';

        const restConfig = () => ({ url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY });

        const PAGE_SIZE = 50;
        let _allRows  = [];
        let _filterTicker  = 'ALL';
        let _filterDir     = 'ALL';
        let _filterOutcome = 'ALL';
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        /* ---- helpers ---- */
        function fmtMoney(v) {
            if (v == null || isNaN(v)) return '—';
            return '$' + Number(v).toFixed(2);
        }
        /* SPCX is SpaceX everywhere else on the site; the filter value and
           the row data keep SPCX, only what a person reads changes. */
        function displayTicker(sym) { return sym === 'SPCX' ? 'SpaceX' : sym; }
        /* Half-cent premiums keep their third decimal ($2.885 each) so the
           contract count multiplies to the cost shown; rounding to $2.89
           would overstate the recorded premium. */
        function fmtEach(v) {
            const cents = v * 100;
            return '$' + v.toFixed(Math.abs(cents - Math.round(cents)) > 1e-6 ? 3 : 2);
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
            const value = Number(target);
            if (!Number.isFinite(value)) return;
            const format = typeof formatter === 'function'
                ? formatter
                : v => Math.round(v).toLocaleString();
            setStatText(id, format(value));
        }
        function setStatText(id, text) {
            const el = document.getElementById(id);
            if (!el) return;
            el.textContent = text;
        }
        // Reuse the same formatters for all rows and filter changes.
        const localDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        const easternTime = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric',
            hour: 'numeric', minute: '2-digit', hour12: true
        });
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
            return localDate.format(then);
        }
        function formatEntered(iso, withYear = true) {
            const date = new Date(iso);
            if (isNaN(date.getTime())) return null;
            const parts = easternTime.formatToParts(date);
            const get = type => parts.find(part => part.type === type)?.value;
            const day = Number(get('day'));
            const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th'
                : day % 10 === 1 ? 'st' : day % 10 === 2 ? 'nd' : day % 10 === 3 ? 'rd' : 'th';
            return get('month') + ' ' + day + suffix + (withYear ? ', ' + get('year') : '')
                + ' · ' + get('hour') + ':' + get('minute') + ' ' + get('dayPeriod') + ' ET';
        }
        function formatExpiration(expiration) {
            const match = String(expiration || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
            return match ? match[2] + '/' + match[3] + '/' + match[1] : (expiration || '—');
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
        /* Stock-movement P/L from underlying entry → exit price, direction-aware.
           Returns null when the exit price is implausible as an underlying
           price (some rows stored the option exit premium in exit_price,
           e.g. 2.45 for an AAPL put entered at 328.62; treating that as the
           spot fabricates a -99.8% "move" and crushes the profit factor). */
        function stockPnl(r) {
            const entry = r.price != null ? Number(r.price) : null;
            const exit  = chooseExit(r);
            if (entry == null || exit == null || entry <= 0) return null;
            if (exit < entry * 0.5 || exit > entry * 2) return null;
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

        /* Win = the trade crossed TP1. That is the only test.
           Evidence of a TP1 cross (keep in sync with signal-history-app.js):
           - corroborated TP1 stamp (touch time + touch price), or
           - a later target was hit (implies TP1 was passed), or
           - exit/status explicitly records a TP1+ outcome.
           Not P&L. Not exit reason alone. Not "setup failed" carve-outs. */
        function hasTp2Hit(r) {
            const reason = normalizeExitReason(r.exit_reason);
            const status = String(r.status || '').trim().toLowerCase();
            return (r.tp2_at != null && r.tp2_price != null) || status === 'tp2'
                || reason === 'tp2 hit' || reason === 'tp3 final target';
        }
        function hasTp1Hit(r) {
            const reason = normalizeExitReason(r.exit_reason);
            const status = String(r.status || '').trim().toLowerCase();
            return (r.tp1_at != null && r.tp1_price != null) || hasTp2Hit(r)
                || status === 'tp1' || reason === 'tp1 hit';
        }
        function isResolved(r) {
            if (hasTp1Hit(r) || hasTp2Hit(r)) return true;
            return TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason));
        }

        /* Win = crossed TP1. Full stop. */
        function isWinner(r) {
            return hasTp1Hit(r);
        }
        function exitTone(reason) {
            const text = normalizeExitReason(reason);
            if (text.includes('target') || text.includes('tp1') || text.includes('tp2')) return 'target';
            if (text.includes('stop') || text.includes('failed')) return 'risk';
            if (text.includes('trailing') || text.includes('force close') || text.includes('end of day')) return 'managed';
            return 'neutral';
        }

        /* Marketing stats RPC — same source of truth used by the homepage. */
        async function fetchMarketingStats() {
            try {
                if (!supabaseRestReady()) return null;
                return await fetchMarketingStatsRest(restConfig()) || null;
            } catch (err) {
                console.warn('[BCS Track Record] marketing stats fetch failed', err);
                return null;
            }
        }

        /* One complete ledger per refresh, from the first source that
           answers: the history snapshot on our own API, then direct
           PostgREST. Either path returns the identical rows under the
           same completeness contract, so the ledger, its filters and
           the headline cannot drift apart by source. Stats ride along
           when the snapshot carries them; otherwise the RPC runs
           behind the rows, never in front of them. */
        async function loadHistory() {
            const snap = await snapshot('history', 6000);
            if (snap) {
                return snap.stats || !mdlEl('trHero')
                    ? { rows: snap.rows, stats: snap.stats || null }
                    : { rows: snap.rows, stats: null, statsPromise: fetchMarketingStats() };
            }
            if (!supabaseRestReady()) throw new Error('Public data configuration unavailable');
            const statsPromise = mdlEl('trHero') ? fetchMarketingStats() : null;
            const rows = await loadClosedSignalsRest(restConfig());
            return { rows, stats: null, statsPromise };
        }

        function renderStats(stats, rows) {
            /* Win rate and resolved trades come from renderOutcomeTiles(). */
            const statIds = ['trHero', 'trPF'];
            if (!stats) {
                statIds.forEach(id => setStatText(id, '—'));
            } else {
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

                // PF from the same terminal rows as win rate/cards, stock-move
                // basis (footnote 2). The RPC denominator was any exit_reason.
                const pf = tickerProfitFactor(terminalSignals(rows || []));
                if (pf == null) setStatText('trPF', '—');
                else animateStatText('trPF', pf, v => v.toFixed(2));
            }

            const resolvedRows = terminalSignals(rows || []);
            const edgeSummary = aggregateModeledContractEdge(publicTrades(resolvedRows));
            if (edgeSummary.edge == null) {
                setStatText('trEdge', '—');
                setStatText('trEdgeScope', 'Contract return · no priced closes');
            } else {
                animateStatText('trEdge', edgeSummary.edge * 100,
                    v => (v >= 0 ? '+' : '') + v.toFixed(2) + '%');
                setStatText('trEdgeScope', edgeSummary.modeledCount + ' priced / '
                    + resolvedRows.length + ' resolved');
            }
        }

        /* ---- Win Rate + Resolved Trades: derived from the live rows ----
           One rule only: win = crossed TP1 (hasTp1Hit). Same rule for the
           headline, Wins/Losses filter, and every per-ticker card. Denominator
           is terminal-exit closed trades (resolved set). */
        function outcomeTotals() {
            const withTerminalExit = _allRows.filter(
                r => TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason)));
            const wins = withTerminalExit.filter(isWinner).length;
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
        const TR_BT_ORDER = ['SPY', 'TSLA', 'META', 'AAPL', 'AMZN', 'CRM', 'SPCX', 'MSFT', 'GOOGL', 'TSM', 'AMD'];
        function tickerProfitFactor(rows) {
            const moves = rows.map(stockPnl).filter(v => Number.isFinite(v));
            const grossWins = moves.filter(v => v > 0).reduce((sum, v) => sum + v, 0);
            const grossLosses = Math.abs(moves.filter(v => v < 0).reduce((sum, v) => sum + v, 0));
            return grossLosses > 0 ? grossWins / grossLosses : null;
        }
        function renderPerTicker() {
            const host = document.getElementById('trByTicker');
            if (!host) return;
            const present = [...new Set(terminalSignals(_allRows)
                .map(r => String(r.stock || '').toUpperCase()).filter(Boolean))];
            const order = [...TR_BT_ORDER, ...present.filter(t => !TR_BT_ORDER.includes(t)).sort()];
            const cards = order.map(sym => {
                const resolved = terminalSignals(_allRows).filter(r => r.stock === sym);
                const n = resolved.length;
                if (!n) {
                    return '<div class="tr-bt-card"><div class="tr-bt-top">'
                        + '<span class="tr-bt-sym">' + displayTicker(sym) + '</span>'
                        + '<span class="tr-bt-count">No closed data</span></div>'
                        + '<div class="tr-bt-metric"><div class="tr-bt-mval">—</div><div class="tr-bt-mlabel">Win Rate</div><div class="tr-bt-pf"><span class="tr-bt-pf-value">—</span><span class="tr-bt-pf-label">PF</span></div></div>'
                        + '</div>';
                }
                const withTerminalExit = resolved.filter(r => TERMINAL_EXIT_REASONS.has(normalizeExitReason(r.exit_reason)));
                const wins = withTerminalExit.filter(isWinner).length;
                const winPct = withTerminalExit.length > 0 ? Math.round((wins / withTerminalExit.length) * 100) : 0;
                const pf = tickerProfitFactor(withTerminalExit);
                const pfText = pf == null ? '—' : pf.toFixed(2) + 'x';
                return '<div class="tr-bt-card"><div class="tr-bt-top">'
                    + '<span class="tr-bt-sym">' + displayTicker(sym) + '</span>'
                    + '<span class="tr-bt-count">' + n + ' resolved</span></div>'
                    + '<div class="tr-bt-metric"><div class="tr-bt-mval gold">' + winPct + '%</div><div class="tr-bt-mlabel">Win Rate</div><div class="tr-bt-pf"><span class="tr-bt-pf-value">' + pfText + '</span><span class="tr-bt-pf-label">PF</span></div></div>'
                    + '</div>';
            }).join('');
            host.innerHTML = cards;
        }

        /* The ticker filter must cover every ticker in the latest-50 table.
           Rebuild it from those rows so a new live name cannot be missing. */
        function populateTickerFilter() {
            const select = document.getElementById('trTickerSelect');
            if (!select) return;
            const present = [...new Set(_allRows.slice(0, PAGE_SIZE)
                .map(row => String(row.stock || '').trim().toUpperCase()).filter(Boolean))];
            const ordered = [...TR_BT_ORDER.filter(ticker => present.includes(ticker)),
                ...present.filter(ticker => !TR_BT_ORDER.includes(ticker)).sort()];
            const current = _filterTicker;
            select.replaceChildren(new Option('All', 'ALL'),
                ...ordered.map(ticker => new Option(displayTicker(ticker), ticker)));
            _filterTicker = ordered.includes(current) ? current : 'ALL';
            select.value = _filterTicker;
        }

        /* ---- filtering + table ---- */
        function filteredRows() {
            // Limit the public window before filtering; filters cannot reveal older trades.
            return _allRows.slice(0, PAGE_SIZE).filter(r => {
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
            const rows = filteredRows();

            counterEl.innerHTML = '<b>' + rows.length + '</b> trades'
                + ' <span class="tr-results-of">from the latest ' + Math.min(PAGE_SIZE, _allRows.length) + ' closed trades</span>';

            if (!rows.length) {
                tbody.innerHTML = '<tr><td colspan="6" class="tr-state"><i class="fas fa-satellite-dish"></i> No closed signals match this filter.</td></tr>';
                return;
            }

            tbody.innerHTML = rows.map(r => {
                /* Entry / Exit remain visible beneath the projected contract return
                   so the modeled percentage keeps its underlying-price context. */
                const entry  = r.price != null ? Number(r.price) : null;
                const exit   = chooseExit(r);
                const dir    = (r.contract_type || 'Call').toLowerCase();
                const closedAt = chooseClosedAt(r);
                const closedExact = formatEntered(closedAt, false);
                const closedRel = relTime(closedAt);
                /* Header and mobile label already say Closed, so the cell
                   doesn't repeat it. The relative time is its own stamp,
                   pinned to the row's bottom right in CSS. */
                const closedCell = closedExact
                    ? '<span class="tr-closed-exact">' + closedExact + '</span>'
                        + '<span class="tr-rel">' + closedRel + '</span>'
                    : closedRel;
                const strike = r.strike != null ? '$' + Number(r.strike).toFixed(2) : '—';
                return '<tr>'
                    + tradeCell(r, dir, strike)
                    + contractOpenCell(r)
                    + projectedContractReturnCell(r, entry, exit)
                    + potentialReturnCell(r)
                    + '<td class="tr-exit-reason" data-label="Exit"><span class="tr-exit-chip ' + exitTone(r.exit_reason) + '">' + (r.exit_reason || '—') + '</span></td>'
                    + '<td class="tr-closed-time" data-label="Closed">' + closedCell + '</td>'
                    + '</tr>';
            }).join('');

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
                renderTable();
            });
        }


        /* ================================================================
           POTENTIAL RETURN MODEL
           Runs the shared replay engine (/assets/js/bcs-replay.mjs) over the
           resolved-signal history and maps each trade's modeled dollar P&L
           onto its table row. Ticker and account size scope the full replay.
           Direction and outcome affect the ledger only.
           ================================================================ */
        /* The slider is the account itself: one position per dollar from
           $1,000 to $100,000, on a straight line. It used to index five
           preset stops spaced evenly across the track, which parked
           $10,000 at the halfway mark and $5,000 a quarter across, so the
           knob never said what the number said. Linear means small
           accounts live in the first tenth of the track, the same
           trade-off the homepage slider already makes. */
        const TR_ACCOUNT_MIN = 1000;
        const TR_ACCOUNT_MAX = 100000;
        let _modelAccount  = 10000;
        let _replayMap     = new Map();
        let _replaySummary = null;
        let _modeledCur    = 0;
        let _modelDebounce = null;

        const mdlEl = id => document.getElementById(id);
        function buildReplayMap() {
            if (preview) {
                _replayMap.clear();
                _replaySummary = null;
                updateModeledReadout();
                return refreshPreview();
            }
            const model = ledgerModel(_allRows, _filterTicker, _modelAccount);
            _replayMap = model.map;
            _replaySummary = model.summary;
            updateModeledReadout();
        }

        /* Headline modeled figure in the deck: the replay's portfolio total
           (ending − starting equity) at the current account size. Counts up to
           the new value on the site reveal curve. Engine-derived, not recomputed. */
        function tweenMoney(el, from, to, dur) {
            if (reduceMotion) { el.textContent = formatReplayGain(to); return; }
            if (el._trMoneyFrame) cancelAnimationFrame(el._trMoneyFrame);
            const t0 = performance.now();
            (function step(now) {
                let p = Math.min(1, (now - t0) / dur);
                p = 1 - Math.pow(1 - p, 5); /* easeOutQuint ~ cubic-bezier(0.12,1,0.28,1) */
                el.textContent = formatReplayGain(from + (to - from) * p);
                el._trMoneyFrame = p < 1 ? requestAnimationFrame(step) : null;
            })(t0);
        }
        function updateModeledReadout() {
            const el = mdlEl('trModeledAmt');
            if (!el) return;
            const scopeEl = mdlEl('trModeledCap');
            if (scopeEl) scopeEl.textContent = (_filterTicker === 'ALL' ? 'All Tickers' : displayTicker(_filterTicker) + ' Only') + ' · All time · 10% base risk' + ' · All directions, wins and losses';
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

        /* Opening capital: entry premium × 100 × the replay's sized contract
           count. This keeps the displayed cost on the same account model as
           the Potential Return column. */
        function contractOpenCell(r) {
            const premium = r.premium == null ? null : Number(r.premium);
            if (premium == null || !(premium > 0)) {
                return '<td class="col-right tr-pr" data-label="Total Cost"><span class="tr-pr-na">—</span></td>';
            }
            const oneContract = premium * CONTRACT_MULTIPLIER;
            const rep = _replayMap.get(ledgerKey(r));
            if (!rep || !rep.accepted) {
                return '<td class="col-right tr-pr" data-label="Total Cost"><span class="tr-pr-skip">Skipped</span>'
                    + '<span class="tr-pr-sub">' + ((rep && rep.blockReason) || 'not sized in') + '</span></td>';
            }
            const modelContractCost = Number.isFinite(rep.contractCost) ? rep.contractCost : oneContract;
            const cost = Number.isFinite(rep.deployed) ? rep.deployed : modelContractCost * rep.contracts;
            const count = rep.contracts + (rep.contracts === 1 ? ' contract' : ' contracts');
            return '<td class="col-right tr-pr" data-label="Total Cost">$' + Math.round(cost).toLocaleString()
                + '<span class="tr-pr-sub">' + count + ' · ' + fmtEach(modelContractCost / CONTRACT_MULTIPLIER) + ' each</span></td>';
        }

        /* Merged trade-identity cell: ticker + direction pill on top, strike and
           expiry as the subtext beneath. Replaces four separate columns. */
        function tradeCell(r, dir, strike) {
            const sub = [];
            if (strike && strike !== '—') sub.push(strike + ' strike');
            if (r.expiration) sub.push(formatExpiration(r.expiration));
            const enteredAt = formatEntered(r.timestamp);
            const entered = enteredAt ? 'Entered ' + enteredAt : null;
            /* Two lines, not three: strike and expiry ride beside the
               ticker, entered keeps the quiet second line to itself. */
            return '<td class="tr-trade">'
                + '<div class="tr-trade-top">'
                + '<span class="tr-ticker">' + displayTicker(r.stock || '—') + '</span>'
                + '<span class="tr-dir-pill ' + dir + '">' + dir.toUpperCase() + '</span>'
                + (sub.length ? '<span class="tr-trade-meta">' + sub.join(' · ') + '</span>' : '')
                + '</div>'
                + (entered ? '<div class="tr-trade-sub tr-entered">' + entered + '</div>' : '')
                + '</td>'
                /* Phones get entered as a real cell, not display:contents
                   on the trade cell. Safari has a long history of dropping
                   or misplacing grid items around contents table cells,
                   which is exactly how a row can lose its exit on a phone
                   while Chromium renders all 50 perfectly. Desktop hides
                   this cell; phones hide the copy inside the trade cell. */
                + (entered ? '<td class="tr-entered-cell" aria-hidden="true"><div class="tr-trade-sub tr-entered">' + entered + '</div></td>' : '');
        }

        /* Projected option-contract return comes directly from the replay's
           per-contract model, so portfolio sizing cannot hide a valid return. */
        /* Projected option-contract return: modeled P/L divided by deployed
           contract capital. Underlying entry → exit stays as context only. */
        function contractModelNote(rep) {
            const flag = rep?.contractFlag;
            const labels = {
                'missing-inputs': 'Excluded · missing model inputs',
                'bad-expiration': 'Excluded · invalid expiration',
                'premium-below-intrinsic': 'Excluded · entry IV unavailable',
                'iv-unsolvable': 'Excluded · entry IV unsolvable',
                'dte-out-of-range': 'Excluded · outside model window',
                'iv-floor': 'Excluded · degenerate IV',
            };
            if (flag === 'intrinsic-basis' && Number.isFinite(rep.entryBasis)
                && Number.isFinite(rep.exitBasis)) {
                return '<span class="tr-pnl-sub tr-pnl-model-note">Intrinsic basis · '
                    + fmtMoney(rep.entryBasis * CONTRACT_MULTIPLIER) + ' → '
                    + fmtMoney(rep.exitBasis * CONTRACT_MULTIPLIER) + ' per contract</span>';
            }
            return '<span class="tr-pnl-sub tr-pnl-model-note">'
                + (labels[flag] || 'Excluded · contract model unavailable') + '</span>';
        }
        function projectedContractReturnCell(r, entry, exit) {
            const premium = r.premium == null ? null : Number(r.premium);
            const rep = premium > 0
                ? _replayMap.get(ledgerKey(r))
                : null;
            /* Rows whose exit_price actually holds the option exit premium (not
               the underlying spot) show the premium flow instead, so the
               sub-line never reads like a 99% stock collapse. */
            const flowInner = rep && ['recorded-exit-premium', 'actual-premiums'].includes(rep.contractFlag)
                && Number.isFinite(rep.entryBasis) && Number.isFinite(rep.exitBasis)
                ? fmtMoney(rep.entryBasis) + ' → ' + fmtMoney(rep.exitBasis)
                    + ' <span class="tr-pnl-model-note">premium</span>'
                : (entry != null && exit != null)
                    ? '<span class="tr-pnl-model-note">stock</span> ' + fmtMoney(entry) + ' → ' + fmtMoney(exit)
                    : '';
            const flow = flowInner ? '<span class="tr-pnl-sub">' + flowInner + '</span>' : '';
            const flowInline = flowInner ? '<span class="tr-flow-inline">' + flowInner + '</span> ' : '';
            if (!rep || rep.contractReturn == null) {
                /* The dash alone doesn't deserve a line, so the price flow
                   shares its line and the excluded note gets the second. */
                return '<td class="col-right tr-pnl" data-label="Projected Contract Return">' + flowInline + '<span class="tr-pr-na">—</span>'
                    + contractModelNote(rep) + '</td>';
            }
            const projectedPct = rep.contractReturn * 100;
            const winLoss = projectedPct >= 0 ? 'win' : 'loss';
            /* The TP1 note sits left of the figure instead of under it, so
               the percentage keeps its right edge and the row stays at
               two lines. */
            const tpNote = (projectedPct < 0 && isWinner(r))
                ? '<span class="tr-tp-inline">TP1 hit before exit</span> '
                : '';
            const basisNote = rep.contractFlag === 'intrinsic-basis' ? contractModelNote(rep) : '';
            return '<td class="col-right tr-pnl ' + winLoss + '" data-label="Projected Contract Return">'
                + (basisNote ? flowInline + tpNote + fmtPnl(projectedPct) + basisNote
                             : tpNote + fmtPnl(projectedPct) + flow)
                + '</td>';
        }

        /* Render the Potential Return <td> for one raw signal row. This is the
           fenced "modeled" column: account-scaled, driven by the model bar. */
        function potentialReturnCell(r) {
            const premium = r.premium == null ? null : Number(r.premium);
            if (premium == null || !(premium > 0)) {
                return '<td class="col-right tr-pr tr-modeled" data-label="Total Return"><span class="tr-pr-na">\u2014</span></td>';
            }
            const rep = _replayMap.get(ledgerKey(r));
            if (!rep) {
                return '<td class="col-right tr-pr tr-modeled" data-label="Total Return"><span class="tr-pr-na">\u2014</span></td>';
            }
            if (rep.contractReturn == null) {
                return '<td class="col-right tr-pr tr-modeled" data-label="Total Return"><span class="tr-pr-na">\u2014</span>'
                    + contractModelNote(rep) + '</td>';
            }
            if (!rep.accepted) {
                return '<td class="col-right tr-pr tr-modeled" data-label="Total Return"><span class="tr-pr-skip">Skipped</span>'
                    + '<span class="tr-pr-sub">' + (rep.blockReason || 'not sized in') + '</span></td>';
            }
            const cls = rep.pnl >= 0 ? 'win' : 'loss';
            const sub = rep.contracts + (rep.contracts === 1 ? ' contract' : ' contracts');
            /* The intrinsic-basis note already sits in the contract
               return column; repeating it here only thickened the row. */
            return '<td class="col-right tr-pr tr-modeled ' + cls + '" data-label="Total Return">' + formatReplayGain(rep.pnl)
                + '<span class="tr-pr-sub">' + sub + '</span>' + '</td>';
        }

        function refreshModel() {
            buildReplayMap();
            renderTable();
        }
        /* A dollar slider fires constantly under a finger, so the replay
           runs at most every 160ms during a drag and once more when the
           finger stops. A plain debounce froze the figure for the whole
           drag, which read as the slider not doing anything. */
        let _modelRanAt = 0;
        function refreshModelDebounced() {
            const wait = 160 - (Date.now() - _modelRanAt);
            clearTimeout(_modelDebounce);
            if (wait <= 0) { _modelRanAt = Date.now(); refreshModel(); }
            else _modelDebounce = setTimeout(() => { _modelRanAt = Date.now(); refreshModel(); }, wait);
        }
        /* Paint the fill, handle and figure straight from the dollars.
           No transition on any of them: the knob sits under the finger,
           not gliding toward it a third of a second late. */
        function paintSlider() {
            const input = mdlEl('trModelAccount');
            if (!input) return;
            const dollars = Math.min(TR_ACCOUNT_MAX, Math.max(TR_ACCOUNT_MIN, Number(input.value) || 10000));
            const pct = ((dollars - TR_ACCOUNT_MIN) / (TR_ACCOUNT_MAX - TR_ACCOUNT_MIN)) * 100;
            const fill = mdlEl('trSliderFill');
            const handle = mdlEl('trSliderHandle');
            const val = mdlEl('trSliderVal');
            if (fill) fill.style.width = pct + '%';
            if (handle) handle.style.left = pct + '%';
            if (val) val.textContent = '$' + dollars.toLocaleString();
            return dollars;
        }
        function setupSlider() {
            const input = mdlEl('trModelAccount');
            if (!input) return;
            // A tick you can feel at every thousand, same as the homepage
            // slider. iOS has no vibration API, but its switch control
            // gives a real haptic, so a hidden one carries the tick there
            // while Android uses navigator.vibrate.
            const tickSwitch = document.createElement('input');
            tickSwitch.type = 'checkbox';
            tickSwitch.setAttribute('switch', '');
            tickSwitch.setAttribute('aria-hidden', 'true');
            tickSwitch.tabIndex = -1;
            tickSwitch.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';
            input.parentElement.append(tickSwitch);
            let lastThousand = Math.floor((Number(input.value) || 10000) / 1000);
            input.addEventListener('input', () => {
                _modelAccount = paintSlider();
                const thousand = Math.floor(_modelAccount / 1000);
                if (thousand !== lastThousand) {
                    lastThousand = thousand;
                    if (navigator.vibrate) navigator.vibrate(3);
                    else tickSwitch.click();
                }
                // The first move off the snapshot pulls the full history
                // once; moves during that fetch only repaint the knob.
                if (preview) { if (!fetching) refreshModel(); }
                else refreshModelDebounced();
            });
            paintSlider();
        }

        /* The visible ledger and its all-time gain change together. A refresh
           must not replace a valid history with a partial page. */
        let loaded = false;
        async function refreshLedger() {
            if (fetching) return;
            fetching = true;
            try {
                if (loaded && !preview && document.hidden) return;
                const { rows, stats, statsPromise } = await loadHistory();
                if (mdlEl('trHero')) {
                    if (statsPromise) statsPromise.then(late => renderStats(late, rows));
                    else renderStats(stats, rows);
                }
                mdlEl('trRefreshStatus').textContent = '';
                if (loaded && !preview && JSON.stringify(rows) === JSON.stringify(_allRows)) return;
                preview = false;
                _allRows = rows;
                loaded = true;
                populateTickerFilter();
                buildReplayMap();
                renderTable();
                renderPerTicker();
                renderOutcomeTiles();
            } catch (error) {
                console.error('[BCS Track Record]', error);
                mdlEl('trRefreshStatus').textContent = preview && !_replaySummary
                    ? 'History unavailable. Change the account or ticker to retry.'
                    : loaded
                    ? 'Refresh failed. Showing the last complete ledger.'
                    : 'Could not load signals. Retrying shortly.';
                if (!loaded) {
                    mdlEl('trBody').replaceChildren();
                    mdlEl('trCounter').textContent = '';
                }
            } finally {
                fetching = false;
                previewTimer = setTimeout(refreshLedger, 90000);
            }
        }

        wireSelect('trTickerSelect', v => { _filterTicker = v; buildReplayMap(); });
        wireSelect('trDirSelect', v => _filterDir = v);
        wireSelect('trOutcomeSelect', v => _filterOutcome = v);
        setupSlider();
        let preview = false, fetching = false;
        function refreshPreview() {
            if (fetching) return;
            clearTimeout(previewTimer);
            mdlEl('trRefreshStatus').textContent = 'Loading complete history…';
            refreshLedger();
        }
        let previewTimer;
        async function startLedger() {
            const data = await snapshot('ledger');
            if (!data || _modelAccount !== 10000 || _filterTicker !== 'ALL') return refreshLedger();
            preview = true;
            _allRows = data.rows;
            _replayMap = new Map(data.models);
            _replaySummary = data.summary;
            loaded = true;
            populateTickerFilter();
            updateModeledReadout();
            renderTable();
            previewTimer = setTimeout(refreshPreview, Math.max(0, 90000 - (Date.now() - data.asOf)));
        }
        startLedger();
