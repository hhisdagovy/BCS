        import { getSupabase } from '/src/lib/supabase-browser.js';
        import { ensureDemoData } from '/assets/js/load-demo-data.js';
        import { checkPageMaintenance,
            redirectToAccountIssue,
            redirectToInactiveAccount,
            fetchMemberState,
            evaluateMemberStateAccess,
            isStaffUser, redirectToLogin, performSupabaseLogout } from '/assets/js/supabase-auth-check.js';
        import { initDeskPlanner, prefillDeskPlanFromSignal, startPlanFromHistory } from './trade-desk-planner.js?v=20261219-loading';
        import { signalHistoryHref } from './trade-desk-signal-source.mjs';
        import { deskViewAccess, initialDeskView } from './trade-desk-access.mjs?v=connections';
        import { dashboardAccess } from '/assets/js/channel-access.js?v=20261219-lockedcard';
        import { loadingGate, loadingMarkup, loadingError } from '/assets/js/member-loading.mjs';
        import { holdRegion } from '/assets/js/member-loading-region.mjs';

        const embeddedDesk = document.getElementById('dd-embedded-desk');
        const deskRoot = embeddedDesk || document.body;
        const requestedDeskView = () => embeddedDesk
            ? new URLSearchParams(location.search).get('desk') || 'history'
            : location.hash.slice(1);
        // Standalone, the auth shell covers everything until the first
        // tab is ready, which meant "Checking membership" was the whole
        // loading state for a direct visit. The shell wears the desk
        // skeleton instead, through the same gate, so a fast session
        // still just lands. Embedded, the dashboard owns that moment.
        if (!embeddedDesk) loadingGate(() => {
            const shell = document.getElementById('desk-auth-shell');
            if (!shell || !document.documentElement.classList.contains('bcs-auth-pending')) return;
            shell.innerHTML = '<div style="width:min(920px,92vw);text-align:left">'
                + loadingMarkup('desk', { active: requestedDeskView() || 'overview' }) + '</div>';
        });
        function onDeskReady(fn) {
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, {once:true});
            else queueMicrotask(fn);
        }

        // Trading Journal Application
        let trades = [];
        // False until a load actually lands, cached trades included.
        // Every renderer that can say "nothing here" checks it first,
        // because an empty array before the fetch and an empty journal
        // after it are not the same fact, and the desk used to print
        // the second one while the first was still true.
        let journalLoaded = false;
        let editingTradeId = null;
        let formPlanSnapshot = null;
        let deskRecordingExit = false;
        let charts = {};
        let currentUserId = null;
        let fpTradeDate, fpClosedDate, fpExpirationDate, fpEquityDay;
        let equityPeriod = 'ALL';
        let equityDay    = new Date();

        // ── Lazy library loaders ──────────────────────────────────────────────
        // Heavy CDN libs are injected on first need instead of on page load, then
        // cached as a single promise so every call site shares one fetch/parse.
        function loadScriptOnce(src) {
            return new Promise((resolve, reject) => {
                const existing = document.querySelector(`script[data-lazy-src="${src}"]`);
                if (existing) {
                    if (existing.dataset.loaded === '1') return resolve();
                    existing.addEventListener('load', () => resolve());
                    existing.addEventListener('error', () => reject(new Error('Failed to load ' + src)));
                    return;
                }
                const s = document.createElement('script');
                s.src = src;
                s.dataset.lazySrc = src;
                s.addEventListener('load', () => { s.dataset.loaded = '1'; resolve(); });
                s.addEventListener('error', () => reject(new Error('Failed to load ' + src)));
                document.head.appendChild(s);
            });
        }

        function loadStyleOnce(href) {
            if (document.querySelector(`link[data-lazy-href="${href}"]`)) return;
            const l = document.createElement('link');
            l.rel = 'stylesheet';
            l.href = href;
            l.dataset.lazyHref = href;
            document.head.appendChild(l);
        }

        let _chartLibsPromise = null;
        // chart.js + its date adapter (adapter depends on chart.js) and lightweight-charts.
        function ensureChartLibs() {
            if (_chartLibsPromise) return _chartLibsPromise;
            _chartLibsPromise = (async () => {
                // The adapter needs Chart.js first, but lightweight-charts
                // needs neither, so it shouldn't wait behind both.
                await Promise.all([
                    loadScriptOnce('https://cdn.jsdelivr.net/npm/chart.js')
                        .then(() => loadScriptOnce('https://cdn.jsdelivr.net/npm/chartjs-adapter-date-fns')),
                    loadScriptOnce('https://unpkg.com/lightweight-charts@5.2.0/dist/lightweight-charts.standalone.production.js'),
                ]);
            })();
            return _chartLibsPromise;
        }

        let _flatpickrPromise = null;
        function ensureFlatpickr() {
            if (_flatpickrPromise) return _flatpickrPromise;
            loadStyleOnce('https://cdn.jsdelivr.net/npm/flatpickr/dist/themes/dark.css');
            _flatpickrPromise = loadScriptOnce('https://cdn.jsdelivr.net/npm/flatpickr');
            return _flatpickrPromise;
        }

        // Charts only render once their section is reached. Data-driven calls before
        // that just mark the charts dirty; the trigger (scroll-into-view / analytics tab)
        // does the first render and then every later data change re-renders normally.
        let chartsActivated = false;
        function requestChartRender() {
            if (chartsActivated) { renderCharts(); return; }
            // not yet revealed — first reveal will call renderCharts() against fresh data
        }
        function activateCharts() {
            if (chartsActivated) return Promise.resolve();
            chartsActivated = true;
            return renderCharts();
        }
        function observeChartContainer() {
            const target = document.querySelector('#tab-overview .chart-container');
            if (!target || !('IntersectionObserver' in window)) { activateCharts(); return; }
            const io = new IntersectionObserver((entries, obs) => {
                if (entries.some(e => e.isIntersecting)) { obs.disconnect(); activateCharts(); }
            }, { rootMargin: '200px' });
            io.observe(target);
        }

        function formatTradeDateTime(iso) {
            if (!iso) return '—';
            try {
                const d = new Date(iso);
                if (isNaN(d.getTime())) return '—';
                return d.toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit'
                });
            } catch (_) {
                return '—';
            }
        }

        /** For charts: prefer exit time when set so P&L aligns with when the trade closed. */
        function effectiveChartDate(trade) {
            if (trade.status === 'Closed' && trade.exitPrice && trade.closedDate) {
                return trade.closedDate;
            }
            return trade.date;
        }

        function normalizeExitRows(trade) {
            const exits = Array.isArray(trade.exits) ? trade.exits : [];
            const normalized = exits.map(exit => ({
                qty: parseFloat(exit.qty),
                price: parseFloat(exit.price)
            })).filter(exit => exit.qty > 0 && exit.price > 0);

            if (normalized.length > 0) return normalized;

            const exitPrice = parseFloat(trade.exitPrice);
            const qty = (trade.tradeType || 'Stock') === 'Option'
                ? parseFloat(trade.contracts)
                : parseFloat(trade.shares);

            return qty > 0 && exitPrice > 0 ? [{ qty, price: exitPrice }] : [];
        }

        function getWeightedExitPrice(exits) {
            const totalQty = exits.reduce((s, e) => s + e.qty, 0);
            return totalQty > 0
                ? exits.reduce((s, e) => s + e.price * e.qty, 0) / totalQty
                : null;
        }

        function getPriceDiffForReturn(tradeType, direction, entryPrice, exitPrice) {
            if (tradeType === 'Option') {
                return exitPrice - entryPrice;
            }

            return direction === 'Short'
                ? entryPrice - exitPrice
                : exitPrice - entryPrice;
        }

        function calculateReturnPct(tradeType, direction, entryPrice, exits) {
            const entry = parseFloat(entryPrice);
            if (!entry || !exits || exits.length === 0) return null;

            const weightedExit = getWeightedExitPrice(exits);
            if (weightedExit == null) return null;

            const priceDiff = getPriceDiffForReturn(tradeType, direction, entry, weightedExit);
            return (priceDiff / entry) * 100;
        }

        function calculateTradePnl(tradeType, direction, entryPrice, exits) {
            const entry = parseFloat(entryPrice);
            if (!entry || !exits || exits.length === 0) return 0;

            return exits.reduce((total, exit) => {
                if (tradeType === 'Option') {
                    return total + (exit.price - entry) * exit.qty * 100;
                }

                return direction === 'Short'
                    ? total + (entry - exit.price) * exit.qty
                    : total + (exit.price - entry) * exit.qty;
            }, 0);
        }

        function initEquityPeriodBar() {
            document.querySelectorAll('.equity-period-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    document.querySelectorAll('.equity-period-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                    const changed = equityPeriod !== btn.dataset.period;
                    equityPeriod = btn.dataset.period;
                    const pickerWrap = document.getElementById('equityDayPickerWrap');
                    if (pickerWrap) pickerWrap.style.display = equityPeriod === '1D' ? 'flex' : 'none';
                    renderEquityCurve().then(() => {
                        if (changed) animateJournal(document.querySelector('.jn-equity-plot'), 'journal-range', [
                            { opacity: 0.43 }, { opacity: 1 }
                        ], 290);
                    });
                });
            });

        }

        // Date pickers are attached lazily — flatpickr is only fetched on the first
        // focus/click of a date field (or when prefill needs to set a date), not on load.
        let _datePickersReady = null;
        async function setupDatePickers() {
            if (_datePickersReady) return _datePickersReady;
            _datePickersReady = (async () => {
                await ensureFlatpickr();
                fpTradeDate = flatpickr('#tradeDate', {
                    enableTime: true,
                    altInput: true,
                    altFormat: 'M j, Y \\a\\t h:i K',
                    dateFormat: 'Y-m-dTH:i',
                    defaultDate: 'today'
                });
                fpClosedDate = flatpickr('#closedDate', {
                    enableTime: true,
                    altInput: true,
                    altFormat: 'M j, Y \\a\\t h:i K',
                    dateFormat: 'Y-m-dTH:i'
                });
                fpExpirationDate = flatpickr('#expirationDate', {
                    altInput: true,
                    altFormat: 'M j, Y',
                    dateFormat: 'Y-m-d'
                });
                fpEquityDay = flatpickr('#equityDayInput', {
                    dateFormat: 'M j, Y',
                    defaultDate: new Date(),
                    maxDate: 'today',
                    disableMobile: true,
                    onChange([date]) {
                        if (date) { equityDay = date; renderEquityCurve(); }
                    }
                });
            })();
            return _datePickersReady;
        }

        // First interaction with any date field triggers the flatpickr load, then opens
        // the picker via its instance (altInput fields hide the original input, so refocus
        // would not open it).
        function bindLazyDatePickers() {
            const instById = { tradeDate: () => fpTradeDate, closedDate: () => fpClosedDate,
                expirationDate: () => fpExpirationDate, equityDayInput: () => fpEquityDay };
            Object.keys(instById).forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                const trigger = () => {
                    setupDatePickers().then(() => {
                        const inst = instById[id]();
                        if (inst && typeof inst.open === 'function') { try { inst.open(); } catch (_) {} }
                    });
                };
                el.addEventListener('focus', trigger, { once: true });
                el.addEventListener('click', trigger, { once: true });
            });
        }

        // Initialize
        onDeskReady(function() {
            initEquityPeriodBar();
            bindLazyDatePickers();
            renderExitRows(null);
            // No first paint of the journal here. The load that brings
            // the trades paints it, and the skeleton holds the tab
            // until then. The chart observer still runs, since warming
            // the libraries while the data is on the way costs nothing.
            observeChartContainer();

        });

        // Pre-fill trade form from Trade Planner "Push to Journal" flow
        window.addEventListener('trade-desk-log-plan', ({detail}) => {
            if (currentUserId && detail) prefillFromPlanner(detail);
        });
        async function prefillFromPlanner(pending) {
            if (!pending) return;
            // Prefill programmatically sets dates on the flatpickr instances, so the
            // pickers must be attached first (they are otherwise lazy on focus).
            try {
                await setupDatePickers();

                const linked = pending.planSnapshot && window.tradeDeskFindLinkedTrade(pending.planSnapshot.planId);
                if (linked) { openJournalTrades(linked.id); return; }
                resetForm();
                setFormPlanSnapshot(pending.planSnapshot || null);
                // Set trade type and direction
                document.getElementById('tradeType').value = pending.tradeType || 'Stock';
                toggleTradeTypeFields();
                document.getElementById('ticker').value = (pending.ticker || '').toUpperCase();
                // Only set direction for stock trades
                if ((pending.tradeType || 'Stock') === 'Stock' && pending.direction) {
                    document.getElementById('direction').value = pending.direction;
                    syncToggle('direction', pending.direction);
                }

                if (pending.tradeType === 'Option' && pending.optionType) {
                    const option = /^(call|put)$/i.test(pending.optionType) ? pending.optionType[0].toUpperCase() + pending.optionType.slice(1).toLowerCase() : '';
                    document.getElementById('optionType').value = option;
                    syncToggle('optionType', option);
                }

                if (pending.entryPrice) {
                    document.getElementById('entryPrice').value = pending.entryPrice;
                }

                if (pending.notes) {
                    document.getElementById('entryReason').value = pending.notes;
                }

                if (pending.strikePrice)    document.getElementById('strikePrice').value = pending.strikePrice;
                if (pending.expirationDate) fpExpirationDate.setDate(pending.expirationDate, true);
                if (pending.contracts)      document.getElementById('contracts').value = pending.contracts;
                if (pending.date)           fpTradeDate.setDate(pending.date, true);

                document.getElementById('modalTitle').textContent =
                    pending.source === 'signal' ? 'Log Trade (from Signal)' : 'New Trade (from Planner)';
                openTradeModal();

                // Switch to the Trades tab so it's visible when the modal closes
                const tradesTabBtn = document.querySelector('[data-journal-tab=trades]');
                if (tradesTabBtn && !(pending.source === 'signal' && deskRoot.dataset.deskView === 'history')) switchTab('trades', tradesTabBtn);
            } catch (err) {
                console.error('Error prefilling from planner:', err);
                return false;
            }
            return true;
        }

        // Exit level helpers
        function updateLiveReturn() {
            const el = document.getElementById('liveReturn');
            if (!el) return;
            const entryPrice = parseFloat(document.getElementById('entryPrice').value);
            const tradeType = document.getElementById('tradeType').value;
            const direction  = document.querySelector('[data-field="direction"] .toggle-btn.active')?.dataset.value || 'Long';
            const exits = [...document.querySelectorAll('#exitRowsContainer .exit-row')].map(row => ({
                price: parseFloat(row.querySelector('.exit-price').value) || 0,
                qty:   parseFloat(row.querySelector('.exit-qty').value)   || 0
            })).filter(e => e.price > 0 && e.qty > 0);

            if (!entryPrice || exits.length === 0) {
                el.textContent = '—';
                el.className = 'live-return-val';
                return;
            }
            const pct = calculateReturnPct(tradeType, direction, entryPrice, exits);
            if (pct == null) {
                el.textContent = '—';
                el.className = 'live-return-val';
                return;
            }
            el.textContent = (pct >= 0 ? '+' : '') + pct.toFixed(1) + '%';
            el.className = 'live-return-val ' + (pct > 0 ? 'positive' : pct < 0 ? 'negative' : '');
        }

        onDeskReady(() => {
            document.getElementById('entryPrice').addEventListener('input', updateLiveReturn);
            document.getElementById('exitRowsContainer').addEventListener('input', updateLiveReturn);
        });

        window.addExitRow = function(qty = '', price = '') {
            const qtyLabel = document.getElementById('tradeType').value === 'Option' ? 'Contracts' : 'Shares';
            const row = document.createElement('div');
            row.className = 'exit-row';
            row.innerHTML = `
                <input type="number" class="exit-qty"   placeholder="${qtyLabel}" step="1"    min="0" value="${qty}">
                <input type="number" class="exit-price" placeholder="Price ($)"   step="0.01" min="0" value="${price}">
                <button type="button" class="exit-remove-btn" onclick="removeExitRow(this)" title="Remove"><i class="fas fa-times"></i></button>`;
            document.getElementById('exitRowsContainer').appendChild(row);
            updateLiveReturn();
        };

        window.removeExitRow = function(btn) {
            const rows = document.querySelectorAll('#exitRowsContainer .exit-row');
            if (rows.length > 1) btn.closest('.exit-row').remove();
        };

        function renderExitRows(exits) {
            document.getElementById('exitRowsContainer').innerHTML = '';
            if (exits && exits.length > 0) {
                exits.forEach(e => addExitRow(e.qty, e.price));
            } else {
                addExitRow();
            }
        }

        // Toggle button helpers
        window.setToggle = function(fieldId, value, btn) {
            document.getElementById(fieldId).value = value;
            btn.closest('.toggle-group').querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            updateLiveReturn();
        };

        function syncToggle(fieldId, value) {
            const group = document.querySelector(`.toggle-group[data-field="${fieldId}"]`);
            if (!group) return;
            group.querySelectorAll('.toggle-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.value === value);
            });
        }

        // Toggle trade type fields
        window.toggleTradeTypeFields = function() {
            const tradeType = document.getElementById('tradeType').value;
            const optionFields = document.querySelectorAll('.option-field');
            const stockFields = document.querySelectorAll('.stock-field');
            const directionField = document.querySelector('.direction-field');
            const directionSelect = document.getElementById('direction');

            if (tradeType === 'Option') {
                optionFields.forEach(field => {
                    field.style.display = 'flex';
                    const input = field.querySelector('input, select');
                    if (input) input.required = true;
                });
                stockFields.forEach(field => {
                    field.style.display = 'none';
                    const input = field.querySelector('input, select');
                    if (input) input.required = false;
                });
                // Hide direction for options -  it's implied by Call/Put
                if (directionField) directionField.style.display = 'none';
                if (directionSelect) directionSelect.required = false;
                document.getElementById('entryPriceLabel').textContent = 'Entry Premium ($)';
            } else {
                optionFields.forEach(field => {
                    field.style.display = 'none';
                    const input = field.querySelector('input, select');
                    if (input) input.required = false;
                });
                stockFields.forEach(field => {
                    field.style.display = 'flex';
                    const input = field.querySelector('input, select');
                    if (input) input.required = true;
                });
                // Show direction for stocks
                if (directionField) directionField.style.display = 'flex';
                if (directionSelect) directionSelect.required = true;
                document.getElementById('entryPriceLabel').textContent = 'Entry Price ($)';
            }
            // Refresh exit qty placeholder to match trade type
            const qtyLabel = tradeType === 'Option' ? 'Contracts' : 'Shares';
            document.querySelectorAll('#exitRowsContainer .exit-qty').forEach(input => {
                input.placeholder = qtyLabel;
            });
            updateLiveReturn();
        };

        // Form Submit
        document.getElementById('tradeForm').addEventListener('submit', function(e) {
            e.preventDefault();

            const tradeType = document.getElementById('tradeType').value;

            // For options, keep the badge direction as bullish/bearish: Call = Long, Put = Short.
            const optType = tradeType === 'Option' ? document.getElementById('optionType').value : null;
            const direction = tradeType === 'Option'
                ? (optType === 'Call' ? 'Long' : optType === 'Put' ? 'Short' : '')
                : document.getElementById('direction').value;

            // Manual validation for toggle fields
            if (tradeType === 'Stock' && !direction) {
                alert('Please select a Direction (Long or Short).'); return;
            }
            if (tradeType === 'Option' && !optType) {
                alert('Please select an Option Type (Call or Put).'); return;
            }

            const statusVal = document.getElementById('status').value;
            const closedRaw = document.getElementById('closedDate').value;

            // Collect exit levels
            const exits = [];
            document.querySelectorAll('#exitRowsContainer .exit-row').forEach(row => {
                const qty   = parseFloat(row.querySelector('.exit-qty').value);
                const price = parseFloat(row.querySelector('.exit-price').value);
                if (!isNaN(qty) && qty > 0 && !isNaN(price) && price > 0) {
                    exits.push({ qty, price });
                }
            });

            // Weighted-average exit price for legacy compat
            const weightedExitPrice = getWeightedExitPrice(exits);

            const trade = {
                id: editingTradeId || Date.now().toString(),
                tradeType: tradeType,
                date: document.getElementById('tradeDate').value,
                closedDate: statusVal === 'Closed' && closedRaw ? closedRaw : null,
                ticker: document.getElementById('ticker').value.trim().toUpperCase(),
                direction: direction,
                strategy: document.getElementById('strategy').value,
                entryPrice: parseFloat(document.getElementById('entryPrice').value),
                exitPrice: weightedExitPrice,
                exits: exits,
                status: statusVal,
                entryReason: document.getElementById('entryReason').value,
                exitReason: document.getElementById('exitReason').value,
                notes: document.getElementById('notes').value
            };

            if (tradeType === 'Option') {
                trade.optionType = document.getElementById('optionType').value;
                trade.strikePrice = parseFloat(document.getElementById('strikePrice').value);
                trade.expirationDate = document.getElementById('expirationDate').value;
                trade.contracts = parseFloat(document.getElementById('contracts').value);
            } else {
                trade.shares = parseFloat(document.getElementById('shares').value);
            }

            if (formPlanSnapshot) {
                const snapshot = formPlanSnapshot;
                const sameInstrument = trade.ticker === snapshot.ticker && trade.tradeType === snapshot.tradeType &&
                    (tradeType !== 'Option' || (
                        (!snapshot.optionType || trade.optionType.toLowerCase() === snapshot.optionType.toLowerCase()) &&
                        (snapshot.strikePrice == null || trade.strikePrice === Number(snapshot.strikePrice)) &&
                        (!snapshot.expirationDate || trade.expirationDate === snapshot.expirationDate)));
                if (!sameInstrument) {
                    setFormPlanSnapshot(snapshot, 'The symbol or contract doesn’t match the linked plan. Restore those fields or log it as a separate trade.');
                    return;
                }
                if (trades.some(t => t.id !== editingTradeId && t.planSnapshot?.planId === snapshot.planId)) {
                    setFormPlanSnapshot(snapshot, 'This plan already has a journal trade. Open it from the Plan tab to make changes.');
                    return;
                }
                trade.planSnapshot = snapshot;
                trade.planAdherence = document.getElementById('desk-adherence').value || null;
            }

            if (deskRecordingExit || formPlanSnapshot) {
                const opened = tradeType === 'Option' ? trade.contracts : trade.shares;
                const exited = exits.reduce((sum, exit) => sum + exit.qty, 0);
                if (exited > opened) { alert('Exit size can’t exceed the original position.'); return; }
                if (deskRecordingExit) {
                    if (!exits.length) { alert('Enter an exit quantity and price.'); return; }
                    trade.status = exited === opened ? 'Closed' : 'Open';
                    if (trade.status === 'Closed' && !closedRaw) fpClosedDate.setDate(new Date(), false);
                    trade.closedDate = trade.status === 'Closed' ? document.getElementById('closedDate').value : null;
                }
            }

            // Calculate P&L across all exit levels
            if (exits.length > 0) {
                trade.pnl = calculateTradePnl(tradeType, trade.direction, trade.entryPrice, exits);
                trade.returnPct = calculateReturnPct(tradeType, trade.direction, trade.entryPrice, exits);
            } else {
                trade.pnl = 0;
                trade.returnPct = null;
            }

            if (editingTradeId) {
                const index = trades.findIndex(t => t.id === editingTradeId);
                trades[index] = trade;
                editingTradeId = null;
            } else {
                trades.unshift(trade);
            }

            saveTrades();
            const linkedSave = Boolean(trade.planSnapshot);
            resetForm();
            closeTradeModal();
            renderTradesList();
            updateStats();
            requestChartRender(); renderHeatmap();
            if (linkedSave) openJournalTrades(trade.id);
        });

        async function saveTrades() {
            if (!currentUserId) {
                console.error('No user logged in');
                return;
            }
            try {
                const supabase = await getSupabase();
                const { error } = await supabase.from('bcs_member_app_state').upsert(
                    {
                        user_id: currentUserId,
                        journal_trades: trades,
                        journal_last_updated: new Date().toISOString(),
                        updated_at: new Date().toISOString()
                    },
                    { onConflict: 'user_id' }
                );
                if (error) throw error;
            } catch (error) {
                console.error('Error saving trades:', error);
                localStorage.setItem('bluechip_trades:' + currentUserId, JSON.stringify(trades));
            }
        }

        function readCachedJournalTrades() {
            const raw = localStorage.getItem('bluechip_trades:' + currentUserId);
            const entries = JSON.parse(raw ?? localStorage.getItem('bluechip_trades') ?? '[]');
            if (!Array.isArray(entries)) return [];
            return raw == null ? entries.map(trade => {
                if (!trade.planSnapshot) return trade;
                const {signalSource, ...planSnapshot} = trade.planSnapshot;
                return {...trade, planSnapshot};
            }) : entries;
        }

        async function loadTrades() {
            if (!currentUserId) return false;
            try {
                const supabase = await getSupabase();
                const { data, error } = await supabase
                    .from('bcs_member_app_state')
                    .select('journal_trades')
                    .eq('user_id', currentUserId)
                    .maybeSingle();

                if (error) throw error;
                if (Array.isArray(data?.journal_trades)) {
                    trades = data.journal_trades;
                } else {
                    trades = [];
                    const localTrades = readCachedJournalTrades();
                    if (localTrades.length > 0) {
                        trades = localTrades;
                        await saveTrades();
                        localStorage.removeItem('bluechip_trades');
                    }
                }

                journalLoaded = true;
                backfillReturnPct();
                renderTradesList();
                updateStats();
                requestChartRender(); renderHeatmap();
                return true;
            } catch (error) {
                console.error('Error loading trades:', error);
                // Cached trades are real trades, so a dead fetch with a
                // cache still opens the journal. A dead fetch without
                // one knows nothing, and saying "no trades yet" there
                // would be inventing an empty account. The caller puts
                // an error card in the skeleton's place instead.
                let cached = [];
                try { cached = readCachedJournalTrades(); } catch (_) {}
                if (!cached.length) return false;
                trades = cached;
                journalLoaded = true;
                backfillReturnPct();
                renderTradesList();
                updateStats();
                requestChartRender(); renderHeatmap();
                return true;
            }
        }

        function backfillReturnPct() {
            let dirty = false;
            trades.forEach(trade => {
                if (trade.status !== 'Closed') return;
                const exits = normalizeExitRows(trade);
                if (exits.length === 0) return;

                const returnPct = calculateReturnPct(
                    trade.tradeType || 'Stock',
                    trade.direction || 'Long',
                    trade.entryPrice,
                    exits
                );
                if (returnPct == null) return;

                const oldReturnPct = parseFloat(trade.returnPct);
                if (trade.returnPct == null || isNaN(oldReturnPct) || Math.abs(oldReturnPct - returnPct) > 0.0001) {
                    trade.returnPct = returnPct;
                    dirty = true;
                }

                const oldPnl = parseFloat(trade.pnl);
                if (trade.pnl == null || isNaN(oldPnl)) {
                    trade.pnl = calculateTradePnl(
                        trade.tradeType || 'Stock',
                        trade.direction || 'Long',
                        trade.entryPrice,
                        exits
                    );
                    dirty = true;
                }
            });
            if (dirty) saveTrades();
        }

        function setFormPlanSnapshot(snapshot, error = '') {
            formPlanSnapshot = snapshot;
            const banner = document.getElementById('desk-plan-context');
            if (!banner) return;
            banner.hidden = !snapshot;
            document.getElementById('desk-adherence-group').hidden = !snapshot;
            banner.classList.toggle('desk-context-error', Boolean(error));
            banner.textContent = !snapshot ? '' : error || ('Linked to the original ' + snapshot.ticker + ' plan. Record the actual fill below.');
        }

        // Reset form
        function resetForm() {
            document.getElementById('tradeForm').reset();
            setFormPlanSnapshot(null);
            document.getElementById('ticker').value = '';
            fpTradeDate.setDate(new Date(), true);
            fpClosedDate.clear();
            if (fpExpirationDate) fpExpirationDate.clear();
            document.getElementById('tradeType').value = 'Stock';
            // Reset hidden selects
            document.getElementById('direction').value = '';
            document.getElementById('status').value = 'Open';
            document.getElementById('optionType').value = '';
            // Sync toggle buttons
            syncToggle('direction', '');
            syncToggle('status', 'Open');
            syncToggle('optionType', '');
            toggleTradeTypeFields();
            renderExitRows(null);
            editingTradeId = null;
            deskRecordingExit = false;
            document.getElementById('submitBtnText').textContent = 'Save Trade';
            document.getElementById('modalTitle').textContent = 'Add New Trade';
        }

        // Edit trade
        window.editTrade = async function(id) {
            await setupDatePickers();
            deskRecordingExit = false;
            const trade = trades.find(t => t.id === id);
            if (!trade) return;

            document.getElementById('tradeType').value = trade.tradeType || 'Stock';
            toggleTradeTypeFields();
            fpTradeDate.setDate(trade.date || '', true);
            fpClosedDate.setDate(trade.closedDate || '', true);
            document.getElementById('ticker').value = trade.ticker || '';
            // Only set direction for stock trades; options derive it from optionType
            if ((trade.tradeType || 'Stock') === 'Stock') {
                document.getElementById('direction').value = trade.direction || '';
                syncToggle('direction', trade.direction || '');
            }
            document.getElementById('strategy').value = trade.strategy || '';
            document.getElementById('entryPrice').value = trade.entryPrice;
            document.getElementById('status').value = trade.status || 'Open';
            syncToggle('status', trade.status || 'Open');
            document.getElementById('entryReason').value = trade.entryReason || '';
            document.getElementById('exitReason').value = trade.exitReason || '';
            document.getElementById('notes').value = trade.notes || '';

            if (trade.tradeType === 'Option') {
                const option = /^(call|put)$/i.test(trade.optionType || '') ? trade.optionType[0].toUpperCase() + trade.optionType.slice(1).toLowerCase() : '';
                document.getElementById('optionType').value = option;
                syncToggle('optionType', option);
                document.getElementById('strikePrice').value = trade.strikePrice || '';
                fpExpirationDate.setDate(trade.expirationDate || '', true);
                document.getElementById('contracts').value = trade.contracts || '';
            } else {
                document.getElementById('shares').value = trade.shares || '';
            }

            // Populate exit rows — migrate legacy single-exit trades gracefully
            if (trade.exits && trade.exits.length > 0) {
                renderExitRows(trade.exits);
            } else if (trade.exitPrice) {
                const legacyQty = trade.tradeType === 'Option' ? trade.contracts : trade.shares;
                renderExitRows([{ qty: legacyQty, price: trade.exitPrice }]);
            } else {
                renderExitRows(null);
            }

            editingTradeId = id;
            setFormPlanSnapshot(trade.planSnapshot || null);
            document.getElementById('desk-adherence').value = trade.planAdherence || '';
            document.getElementById('submitBtnText').textContent = 'Update Trade';
            document.getElementById('modalTitle').textContent = 'Edit Trade';
            openTradeModal();
        };

        // Delete trade
        window.deleteTrade = async function(id) {
            if (confirm('Are you sure you want to delete this trade?')) {
                trades = trades.filter(t => t.id !== id);
                await saveTrades();
                renderTradesList();
                updateStats();
                requestChartRender(); renderHeatmap();
            }
        };

        // Clear all trades
        window.clearAllTrades = async function() {
            if (confirm('Are you sure you want to delete ALL trades? This cannot be undone!')) {
                trades = [];
                await saveTrades();
                renderTradesList();
                updateStats();
                requestChartRender(); renderHeatmap();
            }
        };

        // Filter trades
        const mobileFilters = document.getElementById('desk-filter-toggle');
        const filterFields = ['filterTradeType','filterStatus','filterStrategy'];
        const syncMobileFiltersLabel = () => {
            if (!mobileFilters) return;
            const count = filterFields.filter(id => document.getElementById(id).value).length;
            mobileFilters.textContent = count ? `Filters (${count})` : 'Filters';
        };
        mobileFilters?.addEventListener('click', () => {
            const open = mobileFilters.getAttribute('aria-expanded') !== 'true';
            mobileFilters.setAttribute('aria-expanded',String(open));
            mobileFilters.closest('.filter-bar').classList.toggle('desk-filters-open', open);
        });

        window.filterTrades = function() {
            syncMobileFiltersLabel();
            const tradeType = document.getElementById('filterTradeType').value;
            const ticker = document.getElementById('filterTicker').value;
            const status = document.getElementById('filterStatus').value;
            const strategy = document.getElementById('filterStrategy').value;

            let filtered = [...trades];
            if (tradeType) filtered = filtered.filter(t => (t.tradeType || 'Stock') === tradeType);
            if (ticker) filtered = filtered.filter(t => t.ticker && t.ticker.toUpperCase().includes(ticker.toUpperCase()));
            if (status) filtered = filtered.filter(t => t.status === status);
            if (strategy) filtered = filtered.filter(t => t.strategy === strategy);

            renderTradesList(filtered);
        };

        // Ticker color map
        const TICKER_COLORS = {
            SPY: 'spy', TSLA: 'tsla', META: 'meta',
            AAPL: 'aapl', NVDA: 'nvda', AMZN: 'amzn',
            CRM: 'crm', SPCX: 'spcx', MSFT: 'msft', GOOGL: 'googl'
        };

        // Render trades as compact rows
        function renderTradesList(tradesToRender = trades) {
            if (!journalLoaded) return;
            const container = document.getElementById('tradesListContainer');

            if (tradesToRender.length === 0) {
                container.innerHTML = `
                    <div class="empty-state">
                        <i class="fas fa-inbox"></i>
                        <p>No trades yet. Click <strong>Add Trade</strong> to get started!</p>
                    </div>
                `;
                return;
            }

            const rows = tradesToRender.map(trade => {
                const colorClass = TICKER_COLORS[trade.ticker] || 'other';
                const isOption = trade.tradeType === 'Option';
                const pnlSign = trade.pnl > 0 ? '+' : '';
                const pnlClass = trade.pnl > 0 ? 'positive' : trade.pnl < 0 ? 'negative' : 'neutral';
                const returnPct = (trade.status === 'Closed' && trade.returnPct != null)
                    ? (trade.returnPct >= 0 ? '+' : '') + trade.returnPct.toFixed(1) + '%'
                    : '—';
                const openTimeStr = formatTradeDateTime(trade.date);
                const details = isOption
                    ? `${trade.optionType || ''} $${trade.strikePrice || ''} | ${trade.contracts || ''}C`
                    : `${trade.shares || ''} shares`;
                const entryLabel = `$${(trade.entryPrice || 0).toFixed(2)}`;
                const exitLabel = (trade.exits && trade.exits.length > 1)
                    ? trade.exits.map(e => `${e.qty}× @ $${Number(e.price).toFixed(2)}`).join('<br>')
                    : (trade.exitPrice ? `$${Number(trade.exitPrice).toFixed(2)}` : '—');
                const notesHTML = (trade.entryReason || trade.exitReason || trade.notes)
                    ? `<div class="trade-detail-notes">${[trade.entryReason && `<strong>Entry:</strong> ${deskText(trade.entryReason)}`, trade.exitReason && `<strong>Exit:</strong> ${deskText(trade.exitReason)}`, trade.notes && `<strong>Notes:</strong> ${deskText(trade.notes)}`].filter(Boolean).join('<br>')}</div>`
                    : '';

                return `
                <div class="trade-row" id="trade-${trade.id}">
                    <div class="trade-row-main" role="button" tabindex="0" aria-expanded="false" onclick="toggleTradeRow('${trade.id}')">
                        <div class="trade-ticker-icon ${colorClass}">${deskText(trade.ticker)}</div>
                        <div class="trade-info">
                            <div class="trade-ticker-name">${deskText(trade.ticker)}</div>
                            <div class="trade-datetimes">
                                <div class="trade-date">Open: ${openTimeStr}</div>
                                <div class="trade-date desk-phone-only">${trade.date && Number.isFinite(Date.parse(trade.date)) ? journalDate.format(new Date(trade.date)) : "—"}</div>
                                ${trade.status === 'Closed' ? `<div class="trade-date trade-date-closed">Closed: ${formatTradeDateTime(trade.closedDate)}</div>` : ''}
                            </div>
                        </div>
                        <span class="trade-badge ${trade.direction.toLowerCase()}">${trade.direction}</span>
                        <span class="trade-badge ${isOption ? 'option' : 'stock'}">${trade.tradeType || 'Stock'}</span>
                        <div class="trade-pnl">
                            <div class="trade-pnl-amount ${pnlClass}">${pnlSign}$${Math.abs(trade.pnl).toFixed(2)}</div>
                            <div class="trade-pnl-pct ${pnlClass}">${returnPct}</div>
                        </div>
                        <span class="trade-status-badge ${trade.status.toLowerCase()}">${trade.status}</span>
                        <i class="fas fa-chevron-down trade-chevron"></i>
                    </div>
                    <div class="trade-row-detail">
                        <div class="trade-detail-grid">
                            <div>
                                <div class="trade-detail-label">Open time</div>
                                <div class="trade-detail-value">${openTimeStr}</div>
                            </div>
                            <div>
                                <div class="trade-detail-label">Closed time</div>
                                <div class="trade-detail-value">${trade.status === 'Closed' ? formatTradeDateTime(trade.closedDate) : '—'}</div>
                            </div>
                            <div>
                                <div class="trade-detail-label">Entry</div>
                                <div class="trade-detail-value">${entryLabel}</div>
                            </div>
                            <div>
                                <div class="trade-detail-label">Exit</div>
                                <div class="trade-detail-value">${exitLabel}</div>
                            </div>
                            <div>
                                <div class="trade-detail-label">Size</div>
                                <div class="trade-detail-value">${details}</div>
                            </div>
                            <div>
                                <div class="trade-detail-label">Strategy</div>
                                <div class="trade-detail-value">${deskText(trade.strategy || '-')}</div>
                            </div>
                            <div>
                                <div class="trade-detail-label">Return</div>
                                <div class="trade-detail-value ${pnlClass}">${returnPct}</div>
                            </div>
                        </div>
                        ${renderDeskPlanReview(trade)}
                        ${notesHTML}
                        <div class="trade-detail-actions">
                            <button class="btn btn-secondary btn-sm" onclick="editTrade('${trade.id}')">
                                <i class="fas fa-edit"></i> Edit
                            </button>
                            <button class="btn btn-danger btn-sm" onclick="deleteTrade('${trade.id}')">
                                <i class="fas fa-trash"></i> Delete
                            </button>
                        </div>
                    </div>
                </div>`;
            }).join('');

            container.innerHTML = rows;
            container.querySelectorAll('.trade-ticker-icon').forEach(el => paintJournalLogo(el, el.textContent.trim()));
            container.querySelectorAll('.trade-row-main').forEach(el => el.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); el.click(); }
            }));
        }

        const journalMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        const journalAnimations = new WeakMap();
        const JOURNAL_TICKER_LOGOS = new Map([
            ['SPY','SPY.png'],['TSLA','TSLA.svg'],['META','META.svg'],['AAPL','AAPL.svg'],
            ['NVDA','NVDA.png'],['AMZN','AMZN.png'],['CRM','CRM.svg'],['SPCX','SPCX.png'],
            ['MSFT','MSFT.svg'],['GOOGL','GOOGL.svg'],['TSM','TSM.svg'],['BABA','BABA.png'],
            ['NFLX','NFLX.svg'],['AMD','AMD.svg'],['QQQ','QQQ.png'],['AVGO','AVGO.png'],
            ['PLTR','PLTR.png'],['COIN','COIN.png'],['JPM','JPM.png'],['ORCL','ORCL.png']
        ]);
        function paintJournalLogo(container, ticker) {
            const symbol = String(ticker || '').trim().toUpperCase();
            const file = JOURNAL_TICKER_LOGOS.get(symbol);
            if (!file || !container) return;
            const glyph = document.createElement('img');
            glyph.className = 'jn-stock-logo' + (symbol === 'AAPL' ? ' jn-stock-logo-invert' : symbol === 'SPY' ? ' jn-stock-logo-native' : '');
            glyph.alt = '';
            glyph.width = 24; glyph.height = 24;
            glyph.addEventListener('error', () => glyph.remove(), { once: true });
            glyph.addEventListener('load', () => container.classList.add('jn-has-stock-logo'), { once: true });
            glyph.src = '/assets/logos/' + file;
            container.appendChild(glyph);
        }

        function animateJournal(element, name, frames, duration) {
            if (element) journalAnimations.get(element)?.cancel();
            if (!element?.animate || journalMotion.matches) return null;
            const animation = element.animate(frames, { duration, easing: 'cubic-bezier(.2,.75,.2,1)' });
            animation.id = name;
            journalAnimations.set(element, animation);
            return animation;
        }

        function setJournalTradeExpanded(row, expand) {
            if (!row) return;
            row.querySelector('.trade-row-main')?.setAttribute('aria-expanded', String(expand));
            const detail = row.querySelector('.trade-row-detail');
            if (!detail) { row.classList.toggle('expanded', expand); return; }
            if (expand) {
                row.classList.add('expanded');
                const height = detail.getBoundingClientRect().height;
                animateJournal(detail, 'journal-detail', [{height:'0px',opacity:0.25,overflow:'hidden'}, {height:height+'px',opacity:1,overflow:'hidden'}], 265);
            } else {
                const height = detail.getBoundingClientRect().height;
                const animation = animateJournal(detail, 'journal-detail', [{height:height+'px',opacity:1,overflow:'hidden'}, {height:'0px',opacity:0.25,overflow:'hidden'}], 215);
                if (!animation) row.classList.remove('expanded');
                else animation.finished.then(() => {
                    if (journalAnimations.get(detail) === animation) row.classList.remove('expanded');
                }, () => {});
            }
        }
        window.toggleTradeRow = function(id) {
            const row = document.getElementById('trade-' + id);
            if (row) setJournalTradeExpanded(row, row.querySelector('.trade-row-main')?.getAttribute('aria-expanded') !== 'true');
        };

        const journalMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', signDisplay: 'exceptZero' });
        const journalDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

        const deskMoney = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
        const deskQty = new Intl.NumberFormat('en-US', {maximumFractionDigits:6});
        function deskText(value) { const node = document.createElement('span'); node.textContent = String(value ?? ''); return node.innerHTML; }
        function deskPrice(value) { return value != null && value !== '' && Number.isFinite(Number(value)) ? deskMoney.format(value) : '—'; }
        function deskPosition(trade) {
            const isOption = trade.tradeType === 'Option';
            const opened = Number(isOption ? trade.contracts : trade.shares);
            const exited = normalizeExitRows(trade).reduce((sum, row) => sum + row.qty, 0);
            const known = opened > 0 && Number.isFinite(opened);
            return {opened: known ? opened : null, exited, remaining: known ? Math.max(0, opened - exited) : null, isOption};
        }
        function deskRisk(trade, qty) {
            const snapshot = trade.planSnapshot;
            if (!snapshot || !(qty > 0) || snapshot.entryPrice == null || snapshot.stopPrice == null) return null;
            const distance = Math.abs(Number(snapshot.entryPrice) - Number(snapshot.stopPrice));
            return Number.isFinite(distance) && distance > 0 ? distance * qty * (trade.tradeType === 'Option' ? 100 : 1) : null;
        }
        function renderDeskPlanReview(trade) {
            const snap = trade.planSnapshot;
            if (!snap) return '';
            const pos = deskPosition(trade);
            const fullExit = trade.status === 'Closed' && pos.opened != null && Math.abs(pos.exited - pos.opened) < 1e-6;
            const risk = deskRisk(trade, pos.opened);
            const ratio = fullExit && risk != null && trade.pnl != null && Number.isFinite(Number(trade.pnl)) ? Number(trade.pnl) / risk : null;
            const badge = {yes:'Followed', partly:'Partly followed', no:'Not followed'}[trade.planAdherence] || 'Not reviewed';
            const cells = [ ['Planned entry', deskPrice(snap.entryPrice)], ['Actual entry', deskPrice(trade.entryPrice)],
                ['Planned stop', deskPrice(snap.stopPrice)], ['Planned target', deskPrice(snap.targetPrice)],
                ['Average recorded exit', deskPrice(trade.exitPrice)], ['Planned risk at filled size', deskPrice(risk)],
                ['Final result / planned risk', ratio == null ? '—' : ((ratio > 0 ? '+' : '') + ratio.toFixed(2) + 'R')], ['Plan adherence', badge] ];
            const sourceHref = signalHistoryHref(snap.signalSource?.id);
            return '<section class="desk-review" aria-label="Plan versus actual"><h3>Plan vs. actual</h3><dl>' + cells.map(([key, value]) => '<div><dt>' + deskText(key) + '</dt><dd>' + deskText(value) + '</dd></div>').join('') + '</dl>' +
                (snap.thesis ? '<p><strong>Original thesis:</strong> ' + deskText(snap.thesis) + '</p>' : '') +
                (sourceHref ? '<p><a href="' + sourceHref + '">View source signal</a></p>' : '') + '</section>';
        }
        function renderDeskPositions() {
            const list = document.getElementById('desk-positions-list');
            if (!list) return;
            const positions = trades.filter(t => t.status === 'Open');
            if (!positions.length) { list.textContent = 'No open positions.'; return; }
            list.replaceChildren(...positions.map(trade => {
                const p = deskPosition(trade), el = document.createElement('div'); el.className = 'desk-position-line';
                const title = document.createElement('strong'); title.textContent = trade.ticker;
                const size = document.createElement('span'); size.textContent = p.remaining == null ? 'Size not recorded' : deskQty.format(p.remaining) + (p.isOption ? (p.remaining === 1 ? ' contract left' : ' contracts left') : (p.remaining === 1 ? ' share left' : ' shares left'));
                const risk = document.createElement('span'); const amount = deskRisk(trade, p.remaining); risk.textContent = amount == null ? 'Remaining planned risk: —' : 'Remaining planned risk: ' + deskMoney.format(amount);
                const action = document.createElement('button'); action.type = 'button'; action.className = 'jn-text-btn'; action.textContent = 'Record exit'; action.setAttribute('aria-label', 'Record exit for ' + trade.ticker);
                action.addEventListener('click', async () => { await window.editTrade(trade.id); deskRecordingExit = true; const blank = [...document.querySelectorAll('#exitRowsContainer .exit-qty')].find(el => !el.value); if (!blank) window.addExitRow(); document.querySelector('#exitRowsContainer .exit-row:last-child .exit-qty')?.focus(); });
                el.append(title, size, risk, action); return el;
            }));
        }

        window.tradeDeskFindLinkedTrade = id => trades.find(t => t.planSnapshot?.planId === String(id));
        window.tradeDeskViewTrade = id => openJournalTrades(id);
        function openJournalTrades(id) {
            const tab = document.querySelector('[data-journal-tab="trades"]');
            if (!tab) return;
            if (id != null) {
                for (const name of ['filterTradeType', 'filterTicker', 'filterStatus', 'filterStrategy']) {
                    const field = document.getElementById(name);
                    if (field) field.value = '';
                }
                window.filterTrades();
            }
            window.switchTab('trades', tab);
            if (id == null) { tab.focus(); return; }
            const row = document.getElementById('trade-' + id);
            if (row) {
                setJournalTradeExpanded(row, true);
                row.tabIndex = -1;
                row.focus({ preventScroll: true });
                row.scrollIntoView({ block: 'nearest' });
            }
        }
        document.getElementById('jn-view-trades')?.addEventListener('click', () => openJournalTrades());

        function renderRecentJournalTrades() {
            const list = document.getElementById('jn-recent-list');
            if (!list) return;
            const sorted = [...trades].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0)).slice(0, 5);
            function node(tag, className, value) {
                const el = document.createElement(tag);
                el.className = className;
                el.textContent = value;
                return el;
            }
            if (!sorted.length) {
                list.replaceChildren(node('p', 'jn-recent-empty', 'Add a trade to start your ledger.'));
                return;
            }
            list.replaceChildren(...sorted.map(trade => {
                const button = node('button', 'jn-recent-row', '');
                button.type = 'button';
                button.addEventListener('click', () => openJournalTrades(trade.id));
                const key = node('span', 'jn-recent-key', String(trade.ticker || '').substring(0, 2) || '—');
                key.setAttribute('aria-hidden', 'true');
                paintJournalLogo(key, trade.ticker);
                const name = node('span', 'jn-recent-name', '');
                const date = new Date(trade.date);
                name.append(node('strong', '', trade.ticker || 'Trade'),
                    node('small', '', (trade.strategy || trade.tradeType || 'Trade') +
                        (Number.isFinite(date.getTime()) ? ' / ' + journalDate.format(date) : '')));
                const pnl = Number(trade.pnl);
                const closed = trade.status === 'Closed' && trade.pnl != null && Number.isFinite(pnl);
                const outcome = closed ? journalMoney.format(pnl) : trade.status === 'Open' ? 'Open' : '—';
                button.append(key, name, node('span', 'jn-recent-result' +
                    (closed && pnl !== 0 ? (pnl > 0 ? ' positive' : ' negative') : ''), outcome));
                return button;
            }));
        }

        // Update stats
        function updateStats() {
            if (!journalLoaded) return;
            renderRecentJournalTrades();
            renderDeskPositions();
            window.dispatchEvent(new Event('trade-desk-trades-changed'));
            const closedTrades = trades.filter(t => t.status === 'Closed' && t.exitPrice);
            const totalPnL = trades.reduce((sum, t) => {
                if (t.status === 'Closed' && t.exitPrice) return sum + (Number(t.pnl) || 0);
                const entry = Number(t.entryPrice);
                const exits = normalizeExitRows(t);
                return sum + (entry > 0 && exits.length ? calculateTradePnl(t.tradeType, t.direction, entry, exits) : 0);
            }, 0);
            const winningTrades = closedTrades.filter(t => t.pnl > 0);
            const winRate = closedTrades.length > 0 ? (winningTrades.length / closedTrades.length * 100) : 0;
            const bestTrade = closedTrades.length > 0 ? Math.max(...closedTrades.map(t => t.pnl)) : 0;
            const openTrades = trades.filter(t => t.status === 'Open').length;

            const formattedPnL = journalMoney.format(totalPnL);
            const formattedBest = journalMoney.format(bestTrade);

            // Hero P&L
            const heroPnLEl = document.getElementById('heroPnL');
            if (heroPnLEl) {
                heroPnLEl.textContent = formattedPnL;
                heroPnLEl.className = 'hero-pnl-number' + (totalPnL > 0 ? ' positive' : totalPnL < 0 ? ' negative' : '');
            }

            // Stats row
            const totalTradesEl = document.getElementById('totalTrades');
            if (totalTradesEl) totalTradesEl.textContent = trades.length;
            const winRateEl = document.getElementById('winRate');
            if (winRateEl) winRateEl.textContent = winRate.toFixed(1) + '%';
            const bestTradeEl = document.getElementById('bestTrade');
            if (bestTradeEl) bestTradeEl.textContent = formattedBest;
            const openPositionsEl = document.getElementById('openPositions');
            if (openPositionsEl) openPositionsEl.textContent = openTrades;

            // Overview insight cards
            const insightTotal = document.getElementById('insightTotalPnL');
            if (insightTotal) insightTotal.textContent = formattedPnL;
            const insightWin = document.getElementById('insightWinRate');
            if (insightWin) insightWin.textContent = winRate.toFixed(1) + '%';
            const winProgress = document.getElementById('winRateProgress');
            if (winProgress) winProgress.style.width = Math.min(Math.max(winRate, 0), 100) + '%';
            const openInsight = document.getElementById('openTradesInsight');
            if (openInsight) openInsight.textContent = openTrades;

            // Analytics KPI tiles
            const losingTrades = closedTrades.filter(t => t.pnl < 0);
            const avgWin = winningTrades.length > 0
                ? winningTrades.reduce((s, t) => s + t.pnl, 0) / winningTrades.length : null;
            const avgLoss = losingTrades.length > 0
                ? losingTrades.reduce((s, t) => s + t.pnl, 0) / losingTrades.length : null;
            const totalGains = winningTrades.reduce((s, t) => s + t.pnl, 0);
            const totalLossAbs = Math.abs(losingTrades.reduce((s, t) => s + t.pnl, 0));
            const profitFactor = totalLossAbs > 0 ? (totalGains / totalLossAbs) : null;

            // Best ticker by total P&L
            const pnlByTkr = {};
            closedTrades.forEach(t => { pnlByTkr[t.ticker] = (pnlByTkr[t.ticker] || 0) + t.pnl; });
            const bestTicker = Object.entries(pnlByTkr).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

            // Current win/loss streak (most-recent trade first)
            const sorted = [...closedTrades].sort((a, b) => new Date(effectiveChartDate(b)) - new Date(effectiveChartDate(a)));
            let streak = 0, streakWin = null;
            for (const t of sorted) {
                const w = t.pnl > 0;
                if (streakWin === null) { streakWin = w; streak = 1; }
                else if (w === streakWin) streak++;
                else break;
            }
            const streakStr = streakWin === null ? '—' : streak + (streakWin ? 'W' : 'L');

            const fmtKpi = v => (v >= 0 ? '+$' : '-$') + Math.abs(v).toFixed(0);
            const setKpi = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
            setKpi('kpiAvgWin',       avgWin !== null       ? fmtKpi(avgWin)                : '—');
            setKpi('kpiAvgLoss',      avgLoss !== null      ? fmtKpi(avgLoss)               : '—');
            setKpi('kpiProfitFactor', profitFactor !== null ? profitFactor.toFixed(2) + 'x' : '—');
            setKpi('kpiWins',         winningTrades.length  > 0 ? winningTrades.length      : '—');
            setKpi('kpiLosses',       losingTrades.length   > 0 ? losingTrades.length       : '—');
            setKpi('kpiBestTicker',   bestTicker || '—');
            if (bestTicker) paintJournalLogo(document.getElementById('kpiBestTicker'), bestTicker);
            const streakEl = document.getElementById('kpiStreak');
            if (streakEl) {
                streakEl.textContent = streakStr;
                streakEl.className = 'analytics-kpi-value' + (streakWin === null ? '' : streakWin ? ' kpi-streak-w' : ' kpi-streak-l');
            }
        }

        // Trading Activity Heatmap
        const calendarDialog = document.getElementById('desk-calendar-dialog');
        let calendarOpener, calendarBackdropDown = false;
        function isCalendarBackdrop(e) {
            if (e.target !== calendarDialog) return false;
            const {left,right,top,bottom} = calendarDialog.getBoundingClientRect();
            return e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom;
        }
        calendarDialog?.addEventListener('pointerdown', e => { calendarBackdropDown = isCalendarBackdrop(e); });
        calendarDialog?.addEventListener('click', e => {
            if (calendarBackdropDown && isCalendarBackdrop(e)) calendarDialog.close();
            calendarBackdropDown = false;
        });
        document.getElementById('desk-calendar-close')?.addEventListener('click', () => calendarDialog.close());
        calendarDialog?.addEventListener('close', () => {
            calendarBackdropDown = false;
            const active = document.activeElement;
            if ((active === document.body || calendarDialog.contains(active)) && calendarOpener?.isConnected) calendarOpener.focus();
        });
        const calendarDate = key => new Date(key + 'T12:00:00Z');
        const calendarDay = new Intl.DateTimeFormat('en-US', {timeZone:'UTC', weekday:'short', month:'short', day:'numeric'});
        const calendarShort = new Intl.DateTimeFormat('en-US', {timeZone:'UTC', month:'short', day:'numeric'});
        const countLabel = count => count + (count === 1 ? ' trade' : ' trades');

        function openCalendarTrades(title, days, tradesByDate, opener) {
            if (!calendarDialog) return;
            calendarOpener = opener;
            document.getElementById('hm-tooltip')?.classList.remove('visible');
            document.getElementById('desk-calendar-detail-title').textContent = title;
            const list = document.getElementById('desk-calendar-trades');
            const rows = days.flatMap(day => (tradesByDate[day] || []).map(trade => {
                const button = document.createElement('button');
                const ticker = document.createElement('strong');
                const meta = document.createElement('span');
                const arrow = document.createElement('span');
                button.type = 'button';
                ticker.textContent = trade.ticker;
                meta.textContent = [days.length > 1 ? calendarShort.format(calendarDate(day)) : '', trade.tradeType, trade.status].filter(Boolean).join(' · ');
                arrow.textContent = '›';
                arrow.setAttribute('aria-hidden','true');
                button.append(ticker,meta,arrow);
                button.addEventListener('click', () => {
                    calendarDialog.close();
                    openJournalTrades(trade.id);
                });
                return button;
            }));
            list.replaceChildren(...rows);
            list.scrollTop = 0;
            document.getElementById('desk-calendar-detail-count').textContent = countLabel(rows.length);
            calendarDialog.showModal();
        }

        function renderHeatmap() {
            if (!journalLoaded) return;
            const body   = document.getElementById('jn-heatmap-body');
            const yrBadge = document.getElementById('hm-year-badge');
            if (!body) return;

            // Ensure tooltip div exists
            let hmTip = document.getElementById('hm-tooltip');
            if (!hmTip) {
                hmTip = document.createElement('div');
                hmTip.id = 'hm-tooltip';
                deskRoot.appendChild(hmTip);
            }

            const now  = new Date();
            const year = now.getFullYear();
            if (yrBadge) yrBadge.textContent = year;

            // Build map of dateStr → { count, netPnl, tradeList }
            const counts = {};
            const tradesByDate = {};
            trades.forEach(function(t) {
                const raw = t.date || t.closedDate || t.entryDate;
                if (!raw) return;
                const d = new Date(raw);
                if (isNaN(d) || d.getUTCFullYear() !== year) return;
                const key = d.toISOString().slice(0, 10);
                counts[key] = (counts[key] || 0) + 1;
                if (!tradesByDate[key]) tradesByDate[key] = [];
                tradesByDate[key].push(t);
            });

            if (Object.keys(counts).length === 0) {
                body.innerHTML = '<div class="jn-heatmap-empty">'
                    + '<i class="fas fa-calendar-days"></i>'
                    + '<strong>Your trading activity will appear here.</strong><br>'
                    + 'Log your first trade to see your streak.'
                    + '</div>';
                return;
            }

            // SVG GitHub-style grid — matches signal-history sizing
            const CELL = 13, GAP = 3, STEP = CELL + GAP, TOP = 18;
            const jan1 = Date.UTC(year, 0, 1);
            const startDow = new Date(jan1).getUTCDay();
            const daysInYear = (Date.UTC(year + 1, 0, 1) - jan1) / 86400000;
            const cols = Math.ceil((daysInYear + startDow) / 7);
            const activeCells = [];
            const W     = cols * STEP + 28; // +28 for day-label left margin
            const H     = 7 * STEP + TOP - GAP;

            const COLORS = ['#20232a', '#665941', '#9f8760', '#cbb491', '#ead9bd'];
            const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
            const DAYS   = ['S','M','T','W','T','F','S'];

            const NS = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(NS, 'svg');
            svg.setAttribute('width', '100%');
            svg.setAttribute('height', H);
            svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);

            // Day labels — vertically centered on each row
            [1,3,5].forEach(function(d) {
                const t = document.createElementNS(NS, 'text');
                t.setAttribute('x', 0);
                t.setAttribute('y', TOP + d * STEP + Math.floor(CELL / 2));
                t.setAttribute('dominant-baseline', 'central');
                t.setAttribute('font-size', '9');
                t.setAttribute('fill', '#a0a0a0');
                t.setAttribute('font-family', 'monospace');
                t.textContent = DAYS[d];
                svg.appendChild(t);
            });

            // Cells
            let lastMonth = -1;
            for (let col = 0; col < cols; col++) {
                for (let dow = 0; dow < 7; dow++) {
                    const dayOffset = col * 7 + dow - startDow;
                    if (dayOffset < 0 || dayOffset >= daysInYear) continue;
                    const date = new Date(jan1 + dayOffset * 86400000);

                    const key  = date.toISOString().slice(0, 10);
                    const cnt  = counts[key] || 0;
                    const lvl  = cnt === 0 ? 0 : cnt === 1 ? 1 : cnt === 2 ? 2 : cnt <= 4 ? 3 : 4;

                    const rect = document.createElementNS(NS, 'rect');
                    rect.setAttribute('x',      28 + col * STEP);
                    rect.setAttribute('y',      TOP + dow * STEP);
                    rect.setAttribute('width',  CELL);
                    rect.setAttribute('height', CELL);
                    rect.setAttribute('rx',     3);
                    rect.setAttribute('fill',   COLORS[lvl]);
                    rect.setAttribute('class',  'heat-cell');
                    rect.setAttribute('data-date', key);
                    rect.setAttribute('data-count', cnt);
                    rect.style.cursor = cnt > 0 ? 'pointer' : 'default';

                    if (cnt > 0) {
                        const label = calendarDay.format(date);
                        activeCells.push(rect);
                        rect.setAttribute('role','button');
                        rect.setAttribute('tabindex','-1');
                        rect.setAttribute('aria-label',label + ', ' + countLabel(cnt));
                        const open = () => openCalendarTrades(label, [key], tradesByDate, rect);
                        rect.addEventListener('click',open);
                        rect.addEventListener('focus',() => {
                            activeCells.forEach(cell => cell.setAttribute('tabindex',cell === rect ? '0' : '-1'));
                            rect.scrollIntoView({block:'nearest',inline:'nearest'});
                        });
                        rect.addEventListener('keydown', e => {
                            const i = activeCells.indexOf(rect);
                            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); return; }
                            const next = {ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:activeCells.length-1}[e.key];
                            if (next !== undefined) {
                                e.preventDefault();
                                activeCells[Math.min(activeCells.length-1,Math.max(0,next))]?.focus();
                            }
                        });
                        rect.addEventListener('mouseover', e => {
                            const header = document.createElement('div');
                            header.className = 'hm-tt-header';
                            header.textContent = label + ' · ' + countLabel(cnt);
                            hmTip.replaceChildren(header);
                            hmTip.style.left = Math.max(8,Math.min(e.clientX+9,window.innerWidth-200)) + 'px';
                            hmTip.style.top = Math.max(8,e.clientY-46) + 'px';
                            hmTip.classList.add('visible');
                        });
                        rect.addEventListener('mouseleave',() => hmTip.classList.remove('visible'));
                    }
                    svg.appendChild(rect);

                    // Month label at first cell of each month
                    const mo = date.getUTCMonth();
                    if (dow === 0 && mo !== lastMonth) {
                        lastMonth = mo;
                        const ml = document.createElementNS(NS, 'text');
                        ml.setAttribute('x',         28 + col * STEP);
                        ml.setAttribute('y',         10);
                        ml.setAttribute('font-size', '9.5');
                        ml.setAttribute('fill',      '#a0a0a0');
                        ml.setAttribute('font-family', 'sans-serif');
                        ml.textContent = MONTHS[mo];
                        svg.appendChild(ml);
                    }
                }
            }

            activeCells.at(-1)?.setAttribute('tabindex','0');
            const tradingDays = Object.keys(counts).length;
            const maxDay = Object.entries(counts).sort((a,b) => b[1]-a[1])[0];
            const weeks = new Map();
            for (const [key,count] of Object.entries(counts).sort((a,b) => a[0].localeCompare(b[0]))) {
                const offset = (Date.parse(key) - jan1) / 86400000;
                const week = Math.floor((offset + startDow) / 7);
                if (!weeks.has(week)) weeks.set(week,{count:0,days:[]});
                const group = weeks.get(week);
                group.count += count;
                group.days.push(key);
            }
            const busiestWeek = [...weeks.entries()].sort((a,b) => b[1].count-a[1].count)[0];

            const wrap = document.createElement('div');
            wrap.className = 'desk-calendar-layout';
            const graphic = document.createElement('div');
            graphic.className = 'desk-calendar-graphic';
            wrap.appendChild(graphic);

            const scrollDiv = document.createElement('div');
            scrollDiv.className = 'heatmap-scroll';
            scrollDiv.tabIndex = 0;
            scrollDiv.setAttribute('role','region');
            scrollDiv.setAttribute('aria-label','Trading activity by date. Select a highlighted day to see its trades.');
            scrollDiv.appendChild(svg);
            graphic.appendChild(scrollDiv);

            // Legend
            const leg = document.createElement('div');
            leg.className = 'heatmap-legend';
            leg.innerHTML = 'Less'
                + '<div class="heatmap-legend-cells">'
                + COLORS.map(function(c) {
                    return '<div class="hm-legend-cell" style="background:' + c + '"></div>';
                }).join('')
                + '</div> More';
            graphic.appendChild(leg);

            // Footer
            const footer = document.createElement('div');
            footer.className = 'heatmap-footer';
            function metric(label, value, action) {
                const node = document.createElement(action ? 'button' : 'div');
                node.className = 'hm-stat';
                const heading = document.createElement('span');
                heading.className = 'hm-stat-label';
                heading.textContent = label;
                const total = document.createElement('span');
                total.className = 'hm-stat-value' + (action ? '' : ' hm-highlight');
                total.textContent = value;
                node.append(heading,total);
                if (action) {
                    node.type = 'button';
                    node.setAttribute('aria-haspopup','dialog');
                    const arrow = document.createElement('span');
                    arrow.textContent = ' ›';
                    arrow.setAttribute('aria-hidden','true');
                    total.append(arrow);
                    node.addEventListener('click',() => action(node));
                }
                return node;
            }
            const [weekIndex, week] = busiestWeek;
            const weekStart = new Date(jan1 + (weekIndex * 7 - startDow) * 86400000);
            footer.append(
                metric('Trading Days',tradingDays),
                metric('Busiest Day',countLabel(maxDay[1]),node => openCalendarTrades(calendarDay.format(calendarDate(maxDay[0])),[maxDay[0]],tradesByDate,node)),
                metric('Busiest Week',countLabel(week.count),node => openCalendarTrades('Week of ' + calendarShort.format(weekStart),week.days,tradesByDate,node))
            );
            wrap.appendChild(footer);

            const previousScroll = body.querySelector('.heatmap-scroll')?.scrollLeft;
            body.replaceChildren(wrap);
            if (previousScroll != null) scrollDiv.scrollLeft = previousScroll;
            else if (scrollDiv.scrollWidth > scrollDiv.clientWidth) {
                const latest = Object.keys(counts).filter(day => day.startsWith(String(year) + '-')).sort().pop();
                if (latest) {
                    const [y, m, d] = latest.split('-').map(Number);
                    const offset = (Date.UTC(y, m - 1, d) - Date.UTC(year, 0, 1)) / 86400000;
                    const cellX = 28 + Math.floor((offset + startDow) / 7) * STEP;
                    scrollDiv.scrollLeft = Math.max(0, cellX * svg.getBoundingClientRect().width / W - scrollDiv.clientWidth * 0.76);
                }
            }
        }

        // Render charts
        // Guard: never call a charting API before the libs are present, and
        // never paint a chart before the journal lands. The scroll observer
        // can fire while the fetch is still out, and the old code answered
        // that with "Add closed trades" over an account it hadn't read yet.
        // The libraries still warm up in parallel. Only the paint waits.
        let chartRenderSeq = 0;
        async function renderCharts() {
            const seq = ++chartRenderSeq;
            const gate = loadingGate(() => { if (seq === chartRenderSeq) paintChartSkeleton(); });
            try {
                await ensureChartLibs();
            } catch (e) {
                console.error('Chart libraries failed to load:', e);
                // A cached rejection can never succeed on retry, and a script
                // tag that already errored won't fire again. Clear both, or
                // the retry button below is decoration.
                _chartLibsPromise = null;
                document.querySelectorAll('script[data-lazy-src]:not([data-loaded])')
                    .forEach(el => el.remove());
                await gate.done();
                if (seq === chartRenderSeq) paintChartError();
                return;
            }
            await gate.done();
            if (seq !== chartRenderSeq) return;
            clearChartSlot();
            if (!journalLoaded) return;
            [renderEquityCurve, renderPnLByTicker, renderWinRate, renderMonthlyPnL, renderPnLByStrategy]
                .forEach(fn => { try { fn(); } catch(e) { console.error('Chart render error:', fn.name, e); } });
        }

        // The equity plot holds the wait for every chart on the tab. Its
        // height is fixed, so the skeleton is the shared chart shape at
        // that height rather than a whole sheet dropped into the plot.
        function chartSlot() {
            const emptyState = document.getElementById('equityCurveEmpty');
            if (emptyState && !emptyState.dataset.origHtml) {
                emptyState.dataset.origHtml = emptyState.innerHTML;
            }
            return emptyState;
        }
        function paintChartSkeleton() {
            const emptyState = chartSlot();
            if (!emptyState) return;
            emptyState.innerHTML = '<div class="bcs-load" style="width:100%;height:100%" role="status" aria-label="Loading charts">'
                + '<div class="bcs-load-chart" style="height:100%" aria-hidden="true">'
                + '<i class="bcs-skeleton"></i>'.repeat(5) + '</div></div>';
            emptyState.style.display = 'flex';
            const canvasEl = document.getElementById('equityCurveChart');
            if (canvasEl) canvasEl.style.display = 'none';
        }
        function paintChartError() {
            const emptyState = chartSlot();
            if (!emptyState) return;
            emptyState.innerHTML = loadingError('The charts could not load.', {
                detail: 'Your trades are here. Only the chart libraries missed.',
                retry: 'Try again',
            });
            emptyState.style.display = 'flex';
            emptyState.querySelector('[data-bcs-retry]')
                ?.addEventListener('click', () => { void renderCharts(); }, { once: true });
        }
        function clearChartSlot() {
            const emptyState = document.getElementById('equityCurveEmpty');
            if (!emptyState?.dataset.origHtml) return;
            emptyState.innerHTML = emptyState.dataset.origHtml;
            delete emptyState.dataset.origHtml;
            emptyState.style.display = 'none';
        }

        // The equity tooltip is a fixed-position div appended to body. Chart.js only
        // hides it through the external tooltip callback, which never fires once the
        // chart is destroyed or the user scrolls away on touch, so a shown tooltip
        // would stay glued to the viewport over unrelated content. Hide it whenever
        // the chart re-renders, and on scroll.
        let _equityTipScrollBound = false;
        function hideEquityTooltip() {
            const tip = document.getElementById('equity-tooltip');
            if (tip) tip.style.opacity = '0';
        }

        // Equity Curve. Always guard the lib in case this is called outside renderCharts
        // (period buttons, the 1D date picker). ensureChartLibs() is a cached promise.
        async function renderEquityCurve() {
            if (!journalLoaded) return;
            try { await ensureChartLibs(); } catch (_) { return; }
            hideEquityTooltip();
            if (!_equityTipScrollBound) {
                _equityTipScrollBound = true;
                window.addEventListener('scroll', hideEquityTooltip, { passive: true });
            }
            const canvasEl = document.getElementById('equityCurveChart');
            const emptyState = document.getElementById('equityCurveEmpty');
            if (charts.equityCurve) charts.equityCurve.destroy();

            const closedTrades = trades.filter(t => t.status === 'Closed' && t.exitPrice)
                .sort((a, b) => new Date(effectiveChartDate(a)) - new Date(effectiveChartDate(b)));

            // Compute window bounds from selected period
            const now      = new Date();
            const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
            let windowStart, windowEnd = todayEnd;

            switch (equityPeriod) {
                case '1D':
                    windowStart = new Date(equityDay.getFullYear(), equityDay.getMonth(), equityDay.getDate());
                    windowEnd   = new Date(equityDay.getFullYear(), equityDay.getMonth(), equityDay.getDate(), 23, 59, 59, 999);
                    break;
                case '1W':  windowStart = new Date(now - 7   * 86400000); break;
                case '1M':  windowStart = new Date(now - 30  * 86400000); break;
                case '3M':  windowStart = new Date(now - 90  * 86400000); break;
                case 'YTD': windowStart = new Date(now.getFullYear(), 0, 1); break;
                case '1Y':  windowStart = new Date(now - 365 * 86400000); break;
                default: // ALL
                    windowStart = closedTrades.length > 0
                        ? new Date(new Date(effectiveChartDate(closedTrades[0])).setHours(0, 0, 0, 0))
                        : new Date(now.getFullYear(), 0, 1);
            }

            // Build trade points filtered to window
            let tradePoints;
            if (equityPeriod === '1D') {
                // Individual trades by time for intra-day granularity
                const dayTrades = closedTrades.filter(t => {
                    const d = new Date(effectiveChartDate(t));
                    return d >= windowStart && d <= windowEnd;
                });
                let cum = 0;
                tradePoints = dayTrades.map(t => {
                    cum += t.pnl;
                    return { x: new Date(effectiveChartDate(t)), y: cum, pnl: t.pnl, ticker: t.ticker };
                });
            } else {
                const filtered = closedTrades.filter(t => {
                    const d = new Date(effectiveChartDate(t));
                    return d >= windowStart && d <= windowEnd;
                });
                const dailyMap = {};
                filtered.forEach(trade => {
                    const d = new Date(effectiveChartDate(trade));
                    const key = d.toISOString().slice(0, 10);
                    if (!dailyMap[key]) dailyMap[key] = { date: d, pnl: 0, tickers: [] };
                    dailyMap[key].pnl += trade.pnl;
                    if (!dailyMap[key].tickers.includes(trade.ticker)) dailyMap[key].tickers.push(trade.ticker);
                });
                let cum = 0;
                tradePoints = Object.keys(dailyMap).sort().map(key => {
                    const day = dailyMap[key];
                    cum += day.pnl;
                    return { x: day.date, y: cum, pnl: day.pnl, ticker: day.tickers.join(', ') };
                });
            }

            if (closedTrades.length === 0 || tradePoints.length === 0) {
                canvasEl.style.display = 'none';
                emptyState.style.display = 'flex';
                return;
            }

            canvasEl.style.display = 'block';
            emptyState.style.display = 'none';

            const cx = canvasEl.getContext('2d');
            const chartH = canvasEl.height || 300;
            const gradFill = cx.createLinearGradient(0, 0, 0, chartH);
            gradFill.addColorStop(0, 'rgba(179, 161, 125, 0.21)');
            gradFill.addColorStop(1, 'rgba(179, 161, 125, 0.01)');

            charts.equityCurve = new Chart(canvasEl, {
                type: 'line',
                data: {
                    datasets: [{
                        label: 'Cumulative P&L',
                        data: tradePoints,
                        borderColor: '#d6bb8d',
                        backgroundColor: gradFill,
                        tension: 0.4,
                        cubicInterpolationMode: 'monotone',
                        fill: true,
                        borderWidth: 2,
                        pointRadius: tradePoints.length > 16 ? 0 : 2.5,
                        pointHoverRadius: 8,
                        pointBackgroundColor: '#d6bb8d',
                        pointBorderColor: '#0a0d14',
                        pointBorderWidth: 1.5,
                        pointHoverBackgroundColor: '#ffffff',
                        pointHoverBorderColor: '#d6bb8d',
                        pointHoverBorderWidth: 2.5
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            enabled: false,
                            external(context) {
                                let tip = document.getElementById('equity-tooltip');
                                if (!tip) {
                                    tip = document.createElement('div');
                                    tip.id = 'equity-tooltip';
                                    tip.style.cssText = 'position:fixed;z-index:9000;background:rgba(9,12,20,0.97);border:1px solid rgba(201,176,55,0.4);border-radius:12px;padding:0.75rem 1rem;pointer-events:none;font-size:0.78rem;box-shadow:0 16px 48px rgba(0,0,0,0.7);transition:opacity 0.12s;min-width:160px;';
                                    deskRoot.appendChild(tip);
                                }
                                const { chart, tooltip } = context;
                                if (tooltip.opacity === 0) { tip.style.opacity = '0'; return; }
                                const dp = tooltip.dataPoints?.[0];
                                if (!dp) return;
                                const pt = tradePoints[dp.dataIndex];
                                const date = new Date(pt.x).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                                const cumFmt = (pt.y >= 0 ? '+$' : '-$') + Math.abs(pt.y).toFixed(2);
                                const pnlFmt = (pt.pnl >= 0 ? '+$' : '-$') + Math.abs(pt.pnl).toFixed(2);
                                const pnlColor = pt.pnl >= 0 ? '#4ade80' : '#ef4444';
                                const cumColor = pt.y >= 0 ? '#4ade80' : '#ef4444';
                                tip.innerHTML = `<div style="color:rgba(201,176,55,0.9);font-size:0.68rem;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:0.5rem;">${date}</div>`
                                    + (pt.ticker ? `<div style="display:inline-block;background:rgba(201,176,55,0.1);border:1px solid rgba(201,176,55,0.2);border-radius:4px;padding:0.1rem 0.4rem;font-size:0.68rem;font-weight:700;color:var(--light-text);margin-bottom:0.45rem;">${pt.ticker}</div>` : '')
                                    + `<div style="display:flex;justify-content:space-between;gap:1.25rem;margin-bottom:0.2rem;"><span style="color:rgba(255,255,255,0.38);">Trade P&L</span><span style="color:${pnlColor};font-weight:700;">${pnlFmt}</span></div>`
                                    + `<div style="margin-top:0.35rem;padding-top:0.35rem;border-top:1px solid rgba(255,255,255,0.06);display:flex;justify-content:space-between;gap:1.25rem;"><span style="color:rgba(255,255,255,0.38);">Cumulative</span><span style="color:${cumColor};font-weight:800;">${cumFmt}</span></div>`;
                                const { left, top } = chart.canvas.getBoundingClientRect();
                                tip.style.left = (left + tooltip.caretX + 14) + 'px';
                                tip.style.top  = (top  + tooltip.caretY - 20) + 'px';
                                tip.style.opacity = '1';
                            }
                        }
                    },
                    scales: {
                        x: {
                            type: 'time',
                            time: {
                                unit: equityPeriod === '1D' ? 'hour' : 'day',
                                displayFormats: { hour: 'h:mm a', day: 'MMM d' }
                            },
                            min: windowStart,
                            max: windowEnd,
                            offset: false,
                            border: { display: false },
                            grid: { display: false },
                            ticks: { color: '#b1ada5', font: { size: 11 }, maxRotation: 0, maxTicksLimit: 7 }
                        },
                        y: {
                            border: { display: false },
                            grid: {
                                drawBorder: false,
                                color(ctx) {
                                    return ctx.tick.value === 0
                                        ? '#6b6050'
                                        : '#292a2a';
                                }
                            },
                            ticks: {
                                color: '#b1ada5',
                                font: { size: 11 }, maxTicksLimit: 6,
                                callback: value => value === 0 ? '$0' : (value >= 0 ? '$' : '-$') + Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 0 })
                            }
                        }
                    }
                }
            });


        }

        // ── Lightweight-charts helpers (analytics cards) ──
        const LWC_GREEN = '#10b981', LWC_RED = '#ef4444', LWC_GOLD = '#d8b958';

        function lwcPriceFmt(v) {
            return (v >= 0 ? '+$' : '-$') + Math.abs(Math.round(v)).toLocaleString();
        }

        function lwcCountUp(el, to, dur, suffix) {
            if (!el) return;
            suffix = suffix || '';
            const start = performance.now();
            (function step(t) {
                const k = Math.min(1, (t - start) / dur);
                el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))) + suffix;
                if (k < 1) requestAnimationFrame(step);
            })(start);
        }

        function lwcBaseTheme() {
            return {
                layout: {
                    background: { type: 'solid', color: 'rgba(0,0,0,0)' },
                    textColor: 'rgba(255,255,255,0.4)',
                    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                    attributionLogo: false
                },
                grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(201,176,55,0.06)' } },
                rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.22, bottom: 0.16 } },
                timeScale: { borderVisible: false, visible: false, fixLeftEdge: true, fixRightEdge: true, lockVisibleTimeRangeOnResize: true },
                crosshair: {
                    mode: LightweightCharts.CrosshairMode.Magnet,
                    vertLine: { color: 'rgba(201,176,55,0.25)', width: 1, style: 0, labelVisible: false },
                    horzLine: { color: 'rgba(201,176,55,0.18)', style: 0, labelVisible: false }
                },
                handleScroll: false,
                handleScale: false
            };
        }

        // Map ordered [label, value] pairs onto a synthetic daily time axis so
        // lightweight-charts (a time-series library) can render categorical bars.
        function lwcCats(entries) {
            const base = Math.floor(Date.UTC(2001, 0, 1) / 1000);
            const map = {};
            const data = entries.map(([label, value], i) => {
                const time = base + i * 86400;
                map[time] = { label, value };
                return { time, value, label };
            });
            return { data, map };
        }

        function lwcMake(host, map, o) {
            o = o || {};
            host.innerHTML = '';
            const theme = lwcBaseTheme();
            if (o.gridColor) theme.grid.horzLines.color = o.gridColor;
            if (o.crossColor) { theme.crosshair.vertLine.color = o.crossColor; theme.crosshair.horzLine.color = o.crossColor; }
            if (o.priceScaleVisible === false) theme.rightPriceScale.visible = false;
            const chart = LightweightCharts.createChart(host, Object.assign(
                { width: host.clientWidth || 460, height: host.clientHeight || 264 },
                theme,
                { localization: { priceFormatter: lwcPriceFmt, timeFormatter: t => (map[t] ? map[t].label : '') } }
            ));
            chart.__relayouts = [];
            const fire = () => { chart.__relayouts.forEach(fn => { try { fn(); } catch (_) {} }); };
            const ro = new ResizeObserver(() => {
                const w = host.clientWidth;
                if (w > 0) {
                    chart.applyOptions({ width: w, height: host.clientHeight || 264 });
                    chart.timeScale().fitContent();
                    requestAnimationFrame(fire);
                }
            });
            ro.observe(host);
            chart.__ro = ro;
            chart.__host = host;
            chart.__fire = fire;
            return chart;
        }

        // Categorical x-axis labels drawn as HTML aligned to each bar
        function lwcXLabels(chart, host, data) {
            let layer = host.querySelector('.lwc-xlabels');
            if (!layer) { layer = document.createElement('div'); layer.className = 'lwc-xlabels'; host.appendChild(layer); }
            const place = () => {
                const ts = chart.timeScale();
                layer.innerHTML = '';
                data.forEach(d => {
                    const x = ts.timeToCoordinate(d.time);
                    if (x == null) return;
                    const el = document.createElement('div');
                    el.className = 'lwc-xlabel';
                    el.textContent = d.label;
                    el.style.left = x + 'px';
                    layer.appendChild(el);
                });
            };
            chart.__relayouts.push(place);
            requestAnimationFrame(place);
        }

        // Value labels above/below each bar (leaderboard)
        function lwcVLabels(chart, host, series, data) {
            let layer = host.querySelector('.lwc-vlabels');
            if (!layer) { layer = document.createElement('div'); layer.className = 'lwc-vlabels'; host.appendChild(layer); }
            const place = () => {
                const ts = chart.timeScale();
                layer.innerHTML = '';
                data.forEach(d => {
                    const x = ts.timeToCoordinate(d.time);
                    const y = series.priceToCoordinate(d.value);
                    if (x == null || y == null) return;
                    const el = document.createElement('div');
                    el.className = 'lwc-vlabel ' + (d.value >= 0 ? 'pos' : 'neg');
                    el.textContent = lwcPriceFmt(d.value);
                    el.style.left = x + 'px';
                    if (d.value >= 0) { el.style.top = (y - 5) + 'px'; el.style.transform = 'translate(-50%,-100%)'; }
                    else { el.style.top = (y + 5) + 'px'; el.style.transform = 'translate(-50%,0)'; }
                    layer.appendChild(el);
                });
            };
            chart.__relayouts.push(place);
            requestAnimationFrame(place);
        }

        function lwcDestroy(key) {
            const c = charts[key];
            if (c && c.remove) {
                try { if (c.__ro) c.__ro.disconnect(); c.remove(); } catch (_) {}
            }
            charts[key] = null;
        }

        // Floating crosshair tooltip; getRow(time) -> { html } or null
        function lwcTooltip(chart, host, getRow) {
            let tip = host.querySelector('.lwc-tip');
            if (!tip) { tip = document.createElement('div'); tip.className = 'lwc-tip'; host.appendChild(tip); }
            chart.subscribeCrosshairMove(param => {
                if (!param.time || !param.point || param.point.x < 0 || param.point.y < 0) { tip.style.opacity = '0'; return; }
                const row = getRow(param.time);
                if (!row) { tip.style.opacity = '0'; return; }
                tip.innerHTML = row.html;
                tip.style.opacity = '1';
                let x = param.point.x + 16, y = param.point.y - 10;
                if (x + tip.offsetWidth > host.clientWidth) x = param.point.x - tip.offsetWidth - 16;
                if (x < 0) x = 4;
                if (y + tip.offsetHeight > host.clientHeight) y = host.clientHeight - tip.offsetHeight - 4;
                if (y < 0) y = 4;
                tip.style.left = x + 'px';
                tip.style.top = y + 'px';
            });
        }

        // Refit LWC charts after their tab becomes visible (created while display:none has width 0)
        function resizeLwcCharts() {
            ['pnlByTicker', 'monthlyPnL'].forEach(key => {
                const c = charts[key];
                if (!c || !c.applyOptions || !c.__host) return;
                if (c.__host.clientWidth > 0) {
                    c.applyOptions({ width: c.__host.clientWidth, height: c.__host.clientHeight || 264 });
                    c.timeScale().fitContent();
                    if (c.__fire) requestAnimationFrame(c.__fire);
                }
            });
        }

        // ===== P&L by Ticker — Performance Leaderboard =====
        function renderPnLByTicker() {
            const host = document.getElementById('pnlByTickerChart');
            const emptyState = document.getElementById('pnlByTickerEmpty');
            const badge = document.getElementById('badgeTicker');
            lwcDestroy('pnlByTicker');

            const closedTrades = trades.filter(t => t.status === 'Closed' && t.exitPrice);
            if (closedTrades.length === 0) {
                host.style.display = 'none';
                emptyState.style.display = 'flex';
                if (badge) badge.textContent = '—';
                return;
            }
            host.style.display = 'block';
            emptyState.style.display = 'none';

            const pnl = {}, count = {};
            closedTrades.forEach(t => {
                pnl[t.ticker] = (pnl[t.ticker] || 0) + t.pnl;
                count[t.ticker] = (count[t.ticker] || 0) + 1;
            });
            const sorted = Object.entries(pnl).sort((a, b) => b[1] - a[1]);
            const net = sorted.reduce((s, e) => s + e[1], 0);
            if (badge) badge.textContent = lwcPriceFmt(net) + ' · ' + sorted.length + ' tickers';
            const { data, map } = lwcCats(sorted);

            const chart = lwcMake(host, map, { priceScaleVisible: false, gridColor: 'rgba(231,212,171,0.07)', crossColor: 'rgba(231,212,171,0.3)' });
            const series = chart.addSeries(LightweightCharts.HistogramSeries, { base: 0, priceLineVisible: false, lastValueVisible: false });
            series.setData(data.map(d => ({ time: d.time, value: d.value, color: d.value >= 0 ? LWC_GREEN : LWC_RED })));
            chart.timeScale().fitContent();
            lwcXLabels(chart, host, data);
            lwcVLabels(chart, host, series, data);
            lwcTooltip(chart, host, t => {
                const r = map[t];
                if (!r) return null;
                const c = r.value >= 0 ? '#4ade80' : '#ef4444';
                return { html: `<div class="lwc-tip-h">${r.label}</div>`
                    + `<div class="lwc-tip-r"><span>P&amp;L</span><b style="color:${c}">${lwcPriceFmt(r.value)}</b></div>`
                    + `<div class="lwc-tip-r"><span>Trades</span><b>${count[r.label] || 0}</b></div>` };
            });
            charts.pnlByTicker = chart;
        }

        // ===== Win / Loss — Win-Rate Gauge =====
        function renderWinRate() {
            const panel = document.getElementById('winSplitPanel');
            const emptyEl = document.getElementById('winRateEmpty');
            const badge = document.getElementById('badgeWin');
            if (!panel) return;

            const closedTrades = trades.filter(t => t.status === 'Closed' && t.exitPrice);
            const wins      = closedTrades.filter(t => t.pnl > 0);
            const losses    = closedTrades.filter(t => t.pnl < 0);
            const breakeven = closedTrades.filter(t => t.pnl === 0);
            const total     = closedTrades.length;

            if (total === 0) {
                panel.style.display = 'none';
                if (emptyEl) emptyEl.style.display = 'flex';
                if (badge) badge.textContent = '—';
                return;
            }
            panel.style.display = 'block';
            if (emptyEl) emptyEl.style.display = 'none';

            const winPct  = Math.round((wins.length / total) * 100);
            const lossPct = Math.round((losses.length / total) * 100);
            const bePct   = Math.max(0, 100 - winPct - lossPct);
            const totalWinPnl  = wins.reduce((s, t) => s + t.pnl, 0);
            const totalLossPnl = losses.reduce((s, t) => s + t.pnl, 0);
            const profitFactor = totalLossPnl !== 0 ? totalWinPnl / Math.abs(totalLossPnl) : null;
            if (badge) badge.textContent = (profitFactor === null ? '∞' : profitFactor.toFixed(2)) + ' PF';

            const R = 82, C = 2 * Math.PI * R, CX = 100;
            const seg = (cls, color, pct, startPct) => {
                if (pct <= 0) return '';
                const len = (pct / 100) * C;
                return `<circle class="${cls}" cx="${CX}" cy="${CX}" r="${R}" fill="none" stroke="${color}" stroke-width="16" `
                    + `stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-(startPct / 100) * C).toFixed(2)}"></circle>`;
            };
            // tick ring (24 dashes)
            const tickLen = (C / 48).toFixed(2);
            const ticks = `<circle class="win-gauge-ticks" cx="${CX}" cy="${CX}" r="${R + 14}" fill="none" stroke-width="2" stroke-dasharray="2 ${(C * (R + 14) / R / 24 - 2).toFixed(2)}"></circle>`;

            // last 10 closed trades, oldest -> newest
            const recent = closedTrades.slice()
                .sort((a, b) => new Date(effectiveChartDate(a)) - new Date(effectiveChartDate(b)))
                .slice(-10);
            const ribbon = recent.map((t, i) =>
                `<span class="win-dot ${t.pnl >= 0 ? 'w' : 'l'}" style="animation-delay:${0.4 + i * 0.05}s"></span>`).join('');

            panel.innerHTML = `
                <div class="win-redux">
                    <div class="win-gauge">
                        <svg class="win-gauge-svg" viewBox="0 0 200 200">
                            <defs>
                                <linearGradient id="winArcGrad" x1="0" y1="0" x2="1" y2="1">
                                    <stop offset="0%" stop-color="#f3da86"></stop>
                                    <stop offset="100%" stop-color="#d8b958"></stop>
                                </linearGradient>
                            </defs>
                            ${ticks}
                            <g transform="rotate(-90 100 100)">
                                <circle class="win-gauge-track" cx="${CX}" cy="${CX}" r="${R}" fill="none" stroke-width="16"></circle>
                                ${seg('win-loss-arc', '#ef4444', lossPct, winPct)}
                                ${seg('win-loss-arc', 'rgba(255,255,255,0.22)', bePct, winPct + lossPct)}
                                ${seg('win-arc', 'url(#winArcGrad)', winPct, 0)}
                            </g>
                        </svg>
                        <div class="win-gauge-center">
                            <div class="win-ring-pct" id="winPctNum">0%</div>
                            <div class="win-ring-sub">Win Rate</div>
                        </div>
                    </div>
                    <div class="win-side">
                        <div class="win-legend">
                            <div class="win-legend-row">
                                <span class="win-legend-dot" style="background:linear-gradient(160deg,#f3da86,#d8b958)"></span>
                                <span class="win-legend-name">Wins</span>
                                <span class="win-legend-val">${wins.length}</span>
                                <span class="win-legend-pct">${winPct}%</span>
                            </div>
                            <div class="win-legend-row">
                                <span class="win-legend-dot" style="background:#ef4444"></span>
                                <span class="win-legend-name">Losses</span>
                                <span class="win-legend-val">${losses.length}</span>
                                <span class="win-legend-pct">${lossPct}%</span>
                            </div>
                        </div>
                        <div>
                            <div class="win-ribbon-label">Last ${recent.length}</div>
                            <div class="win-ribbon">${ribbon}</div>
                        </div>
                    </div>
                </div>`;
            lwcCountUp(document.getElementById('winPctNum'), winPct, 950, '%');
        }

        // ===== Monthly Performance — Equity Momentum area =====
        function renderMonthlyPnL() {
            const host = document.getElementById('monthlyPnLChart');
            const emptyState = document.getElementById('monthlyPnLEmpty');
            const badge = document.getElementById('badgeMonthly');
            lwcDestroy('monthlyPnL');

            const closedTrades = trades.filter(t => t.status === 'Closed' && t.exitPrice);
            if (closedTrades.length === 0) {
                host.style.display = 'none';
                emptyState.style.display = 'flex';
                if (badge) badge.textContent = '—';
                return;
            }
            host.style.display = 'block';
            emptyState.style.display = 'none';

            const monthlyMap = {};
            closedTrades.forEach(trade => {
                const d = new Date(effectiveChartDate(trade));
                const sortKey = d.getFullYear() * 100 + d.getMonth();
                const label   = d.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
                if (!monthlyMap[sortKey]) monthlyMap[sortKey] = { label, pnl: 0 };
                monthlyMap[sortKey].pnl += trade.pnl;
            });
            const months = Object.keys(monthlyMap).sort((a, b) => Number(a) - Number(b)).map(k => monthlyMap[k]);
            const { data, map } = lwcCats(months.map(m => [m.label, m.pnl]));
            const avg = months.map((_, i) => {
                const w = months.slice(Math.max(0, i - 2), i + 1);
                return w.reduce((s, m) => s + m.pnl, 0) / w.length;
            });
            const bestMonth = months.reduce((b, m) => m.pnl > b.pnl ? m : b, months[0]);
            if (badge) badge.textContent = '▲ ' + bestMonth.label.replace(/ \d+/, '') + ' ' + lwcPriceFmt(bestMonth.pnl);

            const chart = lwcMake(host, map, { gridColor: 'rgba(214,131,72,0.08)', crossColor: 'rgba(242,162,104,0.35)' });
            const area = chart.addSeries(LightweightCharts.BaselineSeries, {
                baseValue: { type: 'price', price: 0 },
                topLineColor: 'rgba(16,185,129,0.95)',
                topFillColor1: 'rgba(16,185,129,0.4)',
                topFillColor2: 'rgba(16,185,129,0.04)',
                bottomLineColor: 'rgba(239,68,68,0.95)',
                bottomFillColor1: 'rgba(239,68,68,0.05)',
                bottomFillColor2: 'rgba(239,68,68,0.4)',
                lineWidth: 2,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerRadius: 5,
                crosshairMarkerBorderColor: '#f2a268',
                crosshairMarkerBackgroundColor: '#d68348'
            });
            area.setData(data.map(d => ({ time: d.time, value: d.value })));
            const line = chart.addSeries(LightweightCharts.LineSeries, {
                color: 'rgba(242,162,104,0.85)', lineWidth: 2, lineStyle: 2,
                priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false
            });
            line.setData(data.map((d, i) => ({ time: d.time, value: avg[i] })));
            chart.timeScale().fitContent();
            lwcXLabels(chart, host, data);
            lwcTooltip(chart, host, t => {
                const r = map[t];
                if (!r) return null;
                const idx = data.findIndex(d => d.time === t);
                const c = r.value >= 0 ? '#4ade80' : '#ef4444';
                return { html: `<div class="lwc-tip-h">${r.label}</div>`
                    + `<div class="lwc-tip-r"><span>P&amp;L</span><b style="color:${c}">${lwcPriceFmt(r.value)}</b></div>`
                    + `<div class="lwc-tip-r"><span>3-mo Avg</span><b style="color:#f2a268">${lwcPriceFmt(avg[idx] || 0)}</b></div>` };
            });
            charts.monthlyPnL = chart;
        }

        // ===== P&L by Strategy — Edge Breakdown =====
        function renderPnLByStrategy() {
            const wrap = document.getElementById('strategyEdge');
            const emptyState = document.getElementById('strategyPnLEmpty');
            const badge = document.getElementById('badgeStrategy');
            if (!wrap) return;

            const closedTrades = trades.filter(t => t.status === 'Closed' && t.exitPrice && t.strategy);
            if (closedTrades.length === 0) {
                wrap.style.display = 'none';
                emptyState.style.display = 'flex';
                if (badge) badge.textContent = '—';
                return;
            }
            wrap.style.display = 'flex';
            emptyState.style.display = 'none';

            const agg = {};
            closedTrades.forEach(t => {
                const s = t.strategy || 'Other';
                if (!agg[s]) agg[s] = { pnl: 0, count: 0, wins: 0 };
                agg[s].pnl += t.pnl;
                agg[s].count += 1;
                if (t.pnl > 0) agg[s].wins += 1;
            });
            const sorted = Object.entries(agg).sort((a, b) => b[1].pnl - a[1].pnl);
            const maxAbs = Math.max(...sorted.map(e => Math.abs(e[1].pnl)), 1);
            if (badge) badge.textContent = 'Top: ' + sorted[0][0];

            wrap.innerHTML = sorted.map(([name, s], i) => {
                const pct = Math.max(4, Math.round(Math.abs(s.pnl) / maxAbs * 100));
                const wr = Math.round(s.wins / s.count * 100);
                const neg = s.pnl < 0;
                return `
                    <div class="edge-row ${i === 0 ? 'top' : ''}">
                        <div class="edge-name">
                            <span class="edge-rank">${i + 1}</span>
                            <span class="nm">${name}</span>
                        </div>
                        <div class="edge-track"><div class="edge-fill ${neg ? 'neg' : ''}" data-w="${pct}"></div></div>
                        <div class="edge-meta">
                            <div class="edge-val ${neg ? 'neg' : ''}">${lwcPriceFmt(s.pnl)}${i === 0 ? '<span class="edge-tag">Edge</span>' : ''}</div>
                            <div class="edge-sub">${wr}% win · ${s.count} trade${s.count !== 1 ? 's' : ''}</div>
                        </div>
                    </div>`;
            }).join('');
            requestAnimationFrame(() => {
                wrap.querySelectorAll('.edge-fill').forEach(el => { el.style.width = el.dataset.w + '%'; });
            });
        }

        // Export to CSV
        window.exportTrades = function() {
            if (trades.length === 0) {
                alert('No trades to export!');
                return;
            }
            const headers = ['Date', 'Trade Type', 'Ticker', 'Direction', 'Strategy', 'Option Type', 'Strike Price', 'Expiration', 'Contracts', 'Shares', 'Entry Price', 'Exit Price', 'P&L', 'Status', 'Entry Reason', 'Exit Reason', 'Notes'];
            const rows = trades.map(t => [
                t.date, t.tradeType || 'Stock', t.ticker, t.direction, t.strategy,
                t.optionType || '', t.strikePrice || '', t.expirationDate || '', t.contracts || '',
                t.shares || '', t.entryPrice, t.exitPrice || '', t.pnl, t.status,
                t.entryReason || '', t.exitReason || '', t.notes || ''
            ]);

            let csv = headers.join(',') + '\n';
            rows.forEach(row => { csv += row.map(val => `"${val}"`).join(',') + '\n'; });

            const blob = new Blob([csv], { type: 'text/csv' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `bluechip-trades-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            window.URL.revokeObjectURL(url);
        };

        // Modal controls
        window.openTradeModal = function() {
            const modal = document.getElementById('tradeModal');
            modal.inert = false; modal.removeAttribute('aria-hidden'); modal.classList.add('active');
            document.body.style.overflow = 'hidden';
        };

        const newTradeBtn = document.querySelector('.jn-masthead .jn-add-btn:not(#desk-new-plan)');
        if (newTradeBtn) {
            newTradeBtn.removeAttribute('onclick');
            newTradeBtn.addEventListener('click', async () => { await setupDatePickers(); resetForm(); openTradeModal(); });
        }

        window.closeTradeModal = function() {
            const modal = document.getElementById('tradeModal');
            if (modal.contains(document.activeElement)) document.activeElement.blur();
            modal.inert = true; modal.setAttribute('aria-hidden', 'true'); modal.classList.remove('active');
            document.body.style.overflow = '';
        };

        // Close modal on backdrop click
        document.getElementById('tradeModal').addEventListener('click', function(e) {
            if (e.target === this) closeTradeModal();
        });

        let workspaceAccess = null;
        const workspaces = new Map();
        const workspaceRoutes = new Map();
        const researchRoute = view => {
            const params = new URLSearchParams(location.search);
            const keys = view==='activity' ? ['activity','fromSector'] : ['researchSector','researchTicker'];
            return keys.map(name=>params.get(name)||'').join('|');
        };
        const loadScript = src => new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = reject;
            document.head.append(script);
        });
        async function mountWorkspace(view) {
            if(view==='activity'||view==='sectors') workspaceRoutes.set(view,researchRoute(view));
            if (view === 'activity') {
                const app = await import('./dark-pool-app.js?v=20261219-loading');
                const params = new URLSearchParams(location.search);
                const etf = params.get('fromSector'), ticker = params.get('activity');
                const back = document.getElementById('desk-sector-summary-link');
                if (etf && ticker) {
                    back.href = '/trade-desk.html?' + new URLSearchParams({researchSector:etf,researchTicker:ticker}) + '#sectors';
                    back.hidden = false;
                }
                await app.initDarkPool({ onPlan: workspaceAccess.journal ? window.openDeskResearchPlan : null });
            } else if (view === 'sectors') {
                const app = await import('./sector-flow-app.js?v=20261219-loading');
                if (await app.initSectorFlow()) {
                    const research = await import('./trade-desk-sector-research.js?v=20261219-loading');
                    await research.mountSectorResearch({ canPlan: workspaceAccess.journal, engines: workspaceAccess.engines || [] });
                }
            } else if (view === 'history') {
                await loadScript('/assets/js/tv-chart.js');
                await loadScript('/assets/js/signal-replay.js');
                await loadScript('/assets/js/signal-play-chart.js?v=live-stop');
                await loadScript('/assets/js/signal-detail.js?v=live-stop');
                const app = await import('./signal-history-app.js?v=20261225-estlabel');
                await app.initSignalHistory();
                return app;
            }
        }
        // Activity and Sectors each mount once, and the mount is the long
        // part: the module import, the session check, then the data. The
        // panel skeleton has to cover all three, so it lives here rather
        // than in either app, and a cached tab never sees it again.
        // History keeps its own in-markup skeletons, now in the same
        // tone and on the same gate as the rest (December 19th, 2026).
        const workspaceHolds = new Map();
        const workspaceSkeleton = view => view === 'activity'
            ? loadingMarkup('statsRows', { note: 'Unusual activity' })
            : loadingMarkup('chart', { note: 'Sector rotation' }) + loadingMarkup('rows');
        function startWorkspace(view) {
            if (!['activity','sectors','history'].includes(view) || workspaces.has(view)) return;
            const panel = document.getElementById('tab-' + view);
            if (view === 'history' && panel) {
                panel.removeAttribute('data-history-load-failed');
                panel.querySelector('.desk-load-error')?.remove();
                panel.querySelectorAll('[aria-busy]').forEach(el => el.setAttribute('aria-busy','true'));
            }
            let hold = workspaceHolds.get(view);
            if (view !== 'history' && panel) {
                if (hold) hold.again();
                else {
                    hold = holdRegion([...panel.children], workspaceSkeleton(view));
                    workspaceHolds.set(view, hold);
                }
            }
            const task = mountWorkspace(view).then(async app => {
                if (hold) { workspaceHolds.delete(view); await hold.release(); }
                return app;
            }).catch(async error => {
                workspaces.delete(view);
                console.error('Trade Desk could not load ' + view, error);
                if (view === 'history' && panel) {
                    panel.setAttribute('data-history-load-failed', '');
                    panel.querySelectorAll('[aria-busy]').forEach(el => el.setAttribute('aria-busy','false'));
                }
                // The module itself missed, so the app never got the chance
                // to show its own error. This card is the whole tab.
                if (hold) {
                    await hold.fail(loadingError('This tab could not load.', {
                        detail: 'The rest of the desk still works.',
                        retry: 'Try again',
                    }), () => startWorkspace(view));
                    return;
                }
                if (panel && !panel.querySelector('.desk-load-error')) {
                    const card = document.createElement('div');
                    card.className = 'desk-load-error';
                    card.innerHTML = loadingError('This tab could not load.', {
                        detail: 'The rest of the desk still works.',
                        retry: 'Try again',
                    });
                    card.querySelector('[data-bcs-retry]')?.addEventListener('click',
                        () => startWorkspace(view), { once:true });
                    panel.prepend(card);
                }
            });
            workspaces.set(view, task);
        }

        // Overview and Trades read the same journal, so they wait together
        // and they fail together. The stat strip goes away with them,
        // because its skeleton shape is already in each panel and a row of
        // blanks above a skeleton helps nobody.
        let journalHolds = null;
        const journalStats = () => deskRoot.querySelector('.desk-journal-stats');
        function holdJournal() {
            if (journalHolds) { journalHolds.forEach(hold => hold.again()); return; }
            const stats = journalStats();
            if (stats) stats.style.display = 'none';
            journalHolds = [
                holdRegion([...document.getElementById('tab-overview').children],
                    loadingMarkup('statsRows', { note: 'Your journal' }) + loadingMarkup('chart')),
                holdRegion([...document.getElementById('tab-trades').children],
                    loadingMarkup('statsRows', { note: 'Trades and plans' })),
            ].filter(Boolean);
        }
        async function releaseJournal() {
            const holds = journalHolds;
            journalHolds = null;
            await Promise.all((holds || []).map(hold => hold.release()));
            const stats = journalStats();
            if (stats) stats.style.display = '';
            // The calendar scrolls itself to today and the charts measure
            // their hosts, and neither could measure a hidden panel.
            renderHeatmap();
            requestChartRender();
        }

        let privateDeskReady;
        async function ensurePrivateDesk() {
            if (!workspaceAccess?.journal) return false;
            if (!privateDeskReady) privateDeskReady = (async () => {
                if (!workspaceAccess.demo && !journalLoaded) holdJournal();
                if (!workspaceAccess.demo && await deskInMaintenance(workspaceAccess.staff)) return false;
                currentUserId = workspaceAccess.user.id;
                if (!workspaceAccess.demo && !await loadTrades()) {
                    await Promise.all((journalHolds || []).map(hold => hold.fail(
                        loadingError('Your journal could not load.', {
                            detail: 'Nothing is lost. The desk just could not read it this time.',
                            retry: 'Try again',
                        }),
                        () => { void ensurePrivateDesk().catch(e => console.error('Journal data unavailable', e)); })));
                    return false;
                }
                // The journal is in, so Overview opens now. The planner
                // reads on its own and holds only its own region of Trades.
                if (journalHolds) await releaseJournal();
                await initDeskPlanner(workspaceAccess.user);
                return true;
            })().then(ready => {
                // A failed load isn't a settled one. The next tab switch or
                // the retry button gets a real second attempt.
                if (!ready) privateDeskReady = null;
                return ready;
            }).catch(error => {
                privateDeskReady = null;
                throw error;
            });
            return privateDeskReady;
        }
        window.openDeskTradeFromSignal = async pending => {
            if (await ensurePrivateDesk()) return prefillFromPlanner(pending);
        };
        window.openDeskPlanFromHistory = async signal => {
            if (!workspaceAccess?.journal || !await ensurePrivateDesk() || !startPlanFromHistory(signal)) return false;
            window.switchTab('plan', document.querySelector('[data-journal-tab=plan]'));
            return true;
        };
        window.openDeskResearchPlan = async (ticker, notes = '') => {
            if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker) || !await ensurePrivateDesk()) return;
            window.switchTab('plan', document.querySelector('[data-journal-tab=plan]'));
            window.resetPlanForm();
            const picker = document.getElementById('planTicker');
            if (![...picker.options].some(o => o.value === ticker)) {
                picker.add(new Option(ticker, ticker));
            }
            picker.value = ticker;
            document.getElementById('planNotes').value = notes;
            document.getElementById('deskPlanModalTitle').textContent = 'New Trade Plan';
            window.togglePlanTradeType();
            window.openPlanModal();
        };

        // Analytics lives inside Overview, Plan inside Trades.
        const analyticsPanel = document.getElementById('tab-analytics');
        const overviewPanel = document.getElementById('tab-overview');
        if (analyticsPanel && overviewPanel) {
            analyticsPanel.classList.remove('tab-panel');
            overviewPanel.append(analyticsPanel);
        }
        const plannerPanel = document.getElementById('desk-planner');
        const tradesPanel = document.getElementById('tab-trades');
        if (plannerPanel && tradesPanel) tradesPanel.prepend(plannerPanel);

        // Tab switching
        window.switchTab = function(tabName, btnEl) {
            if (tabName === 'analytics') tabName = 'overview';
            if (tabName === 'plan') tabName = 'trades';
            if (!workspaceAccess?.views.includes(tabName)) return;
            const isPlan = tabName === 'trades';
            const planner = document.getElementById('desk-planner');
            const panel = document.getElementById('tab-' + tabName);
            deskRoot.dataset.deskView = tabName;
            planner.hidden = false;
            document.getElementById('desk-new-plan').hidden = tabName !== 'trades';
            document.getElementById('desk-log-trade').hidden = !['overview','trades'].includes(tabName);
            if (!panel) return;
            const changed = !panel.classList.contains('active');
            deskRoot.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
            deskRoot.querySelectorAll('.tab-btn').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
            panel.classList.add('active');
            const bar = document.querySelector('.tab-bar');
            if (bar) {
                const tabs = [...bar.querySelectorAll('[data-journal-tab]:not([hidden])')];
                bar.style.setProperty('--ledger-tab-index', Math.max(0,tabs.findIndex(tab => tab.dataset.journalTab === tabName)));
            }
            if (embeddedDesk) {
                const url = new URL(location.href);
                if (url.searchParams.get('workspace') === 'history' && url.searchParams.get('desk') !== tabName) {
                    url.searchParams.set('desk', tabName);
                    history.replaceState(history.state, '', url);
                }
            } else if (location.hash !== '#' + tabName) history.replaceState(null, '', location.pathname + location.search + '#' + tabName);
            startWorkspace(tabName);
            if (['overview','plan','trades','analytics'].includes(tabName)) {
                void ensurePrivateDesk().catch(error => console.error('Journal data unavailable',error));
            }
            if (embeddedDesk) document.dispatchEvent(new Event('bcs:workspace-deck-change'));
            if (changed && !document.getElementById('main')?.hasAttribute('data-workspace-moving')) animateJournal(panel, 'journal-tab', [
                { opacity: embeddedDesk ? 0.7 : 0.33, transform: 'translateY(' + (embeddedDesk ? 16 : 8) + 'px)' },
                { opacity: 1, transform: 'translateY(0)' }
            ], 260);
            if (btnEl) { btnEl.classList.add('active'); btnEl.setAttribute('aria-pressed', 'true'); }
            if (tabName === 'overview') {
                // Opening Analytics is a chart trigger: build the charts if scroll never reached
                // the Overview chart, then refit the now-visible lightweight-charts.
                if (!chartsActivated) {
                    activateCharts().then(() => requestAnimationFrame(resizeLwcCharts));
                } else {
                    requestAnimationFrame(resizeLwcCharts);
                }
            }
        };

        if (!embeddedDesk) window.logout = async function () {
            await performSupabaseLogout('index.html');
        };

        window.addEventListener('pageshow', async (e) => {
            if (!e.persisted) return;
            const supabase = await getSupabase();
            const { data } = await supabase.auth.getSession();
            if (!data?.session) { redirectToLogin('/login.html'); return; }
        });

        async function deskInMaintenance(staff) {
            return await checkPageMaintenance('trading-journal', '/maintenance.html', staff) ||
                   await checkPageMaintenance('trade-planner', '/maintenance.html', staff);
        }
        async function enableDesk(user, { demo = false, journal = true, staff = false, engines = [] } = {}) {
            const access = deskViewAccess(journal);
            const requested = requestedDeskView();
            const selected = initialDeskView(requested, access);
            if (!selected && !embeddedDesk) { location.href = '/upgrade.html'; return; }
            const view = selected || access.views[0];
            // Embedded in the dashboard, the dashboard's access answer wins,
            // so a staff view-as preview stays locked in here too.
            workspaceAccess = { ...access, staff, demo, user,
                engines: window.bcsDashboardAccess?.entitled || engines };
            if (['overview','plan','trades','analytics'].includes(view) && !await ensurePrivateDesk()) return;
            const bar = document.querySelector('.desk-nav .tab-bar');
            const tabs = [...bar.querySelectorAll('[data-journal-tab]')];
            for (const button of tabs) button.hidden = !access.views.includes(button.dataset.journalTab);
            bar.style.setProperty('--desk-tabs', tabs.filter(button => !button.hidden).length);
            deskRoot.classList.toggle('desk-research-only', !journal);
            window.switchTab(view, tabs.find(button => button.dataset.journalTab === view));
            if (!embeddedDesk) updateAuthButton();
            document.documentElement.classList.remove('bcs-auth-pending');
            if (!journal || !['overview','plan','trades'].includes(view)) return;
            if (prefillDeskPlanFromSignal()) return;
            try {
                const raw = localStorage.getItem('bcs_pending_journal_trade');
                if (raw && await prefillFromPlanner(JSON.parse(raw))) localStorage.removeItem('bcs_pending_journal_trade');
            } catch (error) {
                console.warn('Trade Desk could not restore the pending trade:', error);
            }
        }

        async function initTradingJournal() {
            const supabase = await getSupabase();
            const { data: sess } = await supabase.auth.getSession();
            const user = sess?.session?.user;
            if (!user) {
                redirectToLogin('/login.html');
                return;
            }
            try {
                let staff = false;
                try {
                    staff = await isStaffUser(supabase);
                } catch (_) {}

                if (user.user_metadata?.is_demo === true) {
                    await ensureDemoData();
                    trades = window.BCS_DEMO.TRADES.slice().map((t) => {
                        if (t.status === 'Closed' && t.exitPrice && !t.closedDate && t.date) {
                            const d = new Date(t.date);
                            if (!isNaN(d.getTime())) {
                                d.setHours(d.getHours() + 2);
                                const pad = (n) => String(n).padStart(2, '0');
                                const closedDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                                return { ...t, closedDate };
                            }
                        }
                        return t;
                    });
                    journalLoaded = true;
                    renderTradesList();
                    updateStats();
                    requestChartRender(); renderHeatmap();
                    window.BCS_DEMO.injectBanner();
                    await enableDesk(user, { demo:true });
                    return;
                }

                if (staff) {
                    if (!['activity','sectors','history'].includes(requestedDeskView()) && await deskInMaintenance(true)) return;
                    await enableDesk(user, { staff:true, engines: dashboardAccess({ isStaff:true, viewAs:new URLSearchParams(location.search).get('view') || '' }).entitled });
                    return;
                }

                const { state } = await fetchMemberState(supabase);
                const accessResult = evaluateMemberStateAccess(state, {
                    requireSetup: true,
                    planType: 'bundle'
                });

                if (['setup_incomplete','pending_channel_selection'].includes(accessResult.status)) {
                    window.location.href = '/welcome-setup.html';
                    return;
                }

                if (accessResult.status === 'inactive') {
                    await redirectToInactiveAccount('/login.html');
                    return;
                }
                if (accessResult.status === 'plan_mismatch') {
                    const researchAccess = evaluateMemberStateAccess(state, { requireSetup:true });
                    if (researchAccess.status !== 'ok') { window.location.href='/upgrade.html'; return; }
                    await enableDesk(user, { journal:false, engines: dashboardAccess({ plan:state?.plan, allowedTicker:state?.allowedTicker }).entitled });
                    return;
                }

                if (accessResult.status === 'missing_profile' || accessResult.status === 'account_issue') {
                    await redirectToAccountIssue('/login.html');
                    return;
                }

                if (!['activity','sectors','history'].includes(requestedDeskView()) && await deskInMaintenance(false)) return;
                if (accessResult.status !== 'ok') {
                    await redirectToAccountIssue('/login.html');
                    return;
                }
                await enableDesk(user, { engines: dashboardAccess({ plan:state?.plan, allowedTicker:state?.allowedTicker }).entitled });
            } catch (e) {
                console.error('Trade Desk initialization failed:', e);
                await redirectToAccountIssue('/login.html');
            }
        }

        const boot = () => initTradingJournal().catch(error => {
            console.error('Trade Desk session unavailable:', error);
            redirectToLogin('/login.html');
        });
        if (!embeddedDesk) void boot();
        export const startEmbeddedDesk = () => embeddedDesk ? boot() : Promise.resolve();
        export function selectEmbeddedDeskView(view) {
            if (!embeddedDesk || !workspaceAccess) return;
            if (deskRoot.dataset.deskView !== view) window.switchTab(view, deskRoot.querySelector('[data-journal-tab="' + view + '"]'));
            if(view==='history') void workspaces.get(view)?.then(app=>app?.syncEmbeddedHistoryRoute());
            if(view==='sectors'||view==='activity'){
                const key = researchRoute(view);
                if(key===workspaceRoutes.get(view))return;
                workspaceRoutes.set(view,key);
                void workspaces.get(view)?.then(async()=>{
                    if(view==='sectors'){
                        const research = await import('./trade-desk-sector-research.js?v=20261219-loading');
                        return research.mountSectorResearch({canPlan:workspaceAccess.journal,engines:workspaceAccess.engines||[]});
                    }
                    const params = new URLSearchParams(location.search);
                    const ticker = (params.get('activity') || '').toUpperCase();
                    const etf = params.get('fromSector');
                    const field = document.getElementById('dp-search');
                    field.value = /^[A-Z][A-Z0-9.-]{0,9}$/.test(ticker) ? ticker : '';
                    field.dispatchEvent(new Event('input'));
                    const back = document.getElementById('desk-sector-summary-link');
                    back.hidden = !(etf && ticker);
                    if (!back.hidden) back.href = '/trade-desk.html?' + new URLSearchParams({researchSector:etf,researchTicker:ticker}) + '#sectors';
                }).catch(()=>{});
            }
        }

        function updateAuthButton() {
            const authChip = document.querySelector('.nav-auth-chip');
            if (authChip && authChip.parentElement) {
                const logoutBtn = document.createElement('button');
                logoutBtn.className = 'nav-auth-chip';
                logoutBtn.innerHTML = '<span>Logout</span>';
                logoutBtn.onclick = window.logout;
                authChip.parentElement.replaceChild(logoutBtn, authChip);
            }
        }
