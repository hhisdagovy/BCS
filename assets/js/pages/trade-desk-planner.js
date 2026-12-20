import { getSupabase } from '/src/lib/supabase-browser.js';
import { captureSignalSource, signalHistoryHref } from './trade-desk-signal-source.mjs';
import { loadingMarkup, loadingError } from '/assets/js/member-loading.mjs';
import { holdRegion } from '/assets/js/member-loading-region.mjs';


        const escapePlanNote = (value) => { const span = document.createElement('span'); span.textContent = value; return span.innerHTML; };
        let plans = [];
        // Until a load lands, the planner knows nothing, and its renderers
        // stay quiet. They used to run on DOMContentLoaded and again when
        // the journal announced its trades, so "No active plans yet" was
        // printed twice before anyone had asked for the plans.
        let plansLoaded = false;
        let plansHold = null;
        let editingPlanId = null;
        let planSignalSource = null;
        let currentUserId = null;
        let demoPlanner = false;

        const TICKER_COLORS = {
            SPY: 'spy', TSLA: 'tsla', META: 'meta',
            AAPL: 'aapl', NVDA: 'nvda', AMZN: 'amzn',
            CRM: 'crm', SPCX: 'spcx', MSFT: 'msft', GOOGL: 'googl'
        };

        export function prefillDeskPlanFromSignal() {
            var params = new URLSearchParams(window.location.search);
            if (!params.get('from_signal') && !params.get('ticker')) return false;
            window.switchTab('plan', document.querySelector('[data-journal-tab=plan]'));

            var ticker    = (params.get('ticker')    || '').toUpperCase();
            var direction = (params.get('direction') || '');
            var entry     = params.get('entry');
            var strike    = params.get('strike');
            var expiry    = params.get('expiry');

            var tickerEl = document.getElementById('planTicker');
            if (tickerEl && ticker) {
                // Select matching option, or leave as-is
                for (var i = 0; i < tickerEl.options.length; i++) {
                    if (tickerEl.options[i].value === ticker) { tickerEl.selectedIndex = i; break; }
                }
            }

            if (direction) {
                var typeEl = document.getElementById('planTradeType');
                if (typeEl) { typeEl.value = 'Option'; togglePlanTradeType(); }
                var dirEl = document.getElementById('planDirection');
                if (dirEl) dirEl.value = direction;
            }

            if (entry) {
                var entryEl = document.getElementById('planEntry');
                if (entryEl) entryEl.value = parseFloat(entry).toFixed(2);
            }
            if (strike) {
                var strikeEl = document.getElementById('planStrike');
                if (strikeEl) strikeEl.value = parseFloat(strike).toFixed(2);
            }
            if (expiry) {
                var expiryEl = document.getElementById('planExpiry');
                if (expiryEl) expiryEl.value = expiry;
            }

            updateLiveCalc();
            openPlanModal();

            // Scroll form into view
            var form = document.getElementById('plan-form') || document.querySelector('.plan-form-card');
            if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return true;
        }

        function setPlanSignalSource(snapshot) {
            planSignalSource = snapshot;
            const context = document.getElementById('desk-signal-context');
            context.hidden = !snapshot;
            context.textContent = snapshot
                ? 'Linked to the original ' + snapshot.ticker + ' ' + snapshot.optionType + ' signal. Enter your own planned premiums below.'
                : '';
        }

        export function startPlanFromHistory(signal) {
            const snapshot = captureSignalSource(signal);
            if (!snapshot) return false;
            resetPlanForm();
            const picker = document.getElementById('planTicker');
            if (![...picker.options].some(option => option.value === snapshot.ticker)) {
                picker.add(new Option(snapshot.ticker, snapshot.ticker));
            }
            picker.value = snapshot.ticker;
            document.getElementById('planTradeType').value = 'Option';
            document.getElementById('planOptionType').value = snapshot.optionType;
            document.getElementById('planStrike').value = snapshot.strike ?? '';
            document.getElementById('planExpiry').value = snapshot.expiration || '';
            setPlanSignalSource(snapshot);
            togglePlanTradeType();
            openPlanModal();
            return true;
        }

        /* ---- Trade Type Toggle ---- */
        window.togglePlanTradeType = function () {
            const isOption = document.getElementById('planTradeType').value === 'Option';
            document.querySelectorAll('.option-only').forEach(el => {
                el.style.display = isOption ? 'flex' : 'none';
            });
            document.getElementById('planEntryLabel').textContent  = isOption ? 'Entry Premium ($)' : 'Entry Price ($)';
            document.getElementById('planTargetLabel').textContent = isOption ? 'Target Premium ($)' : 'Target Price ($)';
            document.getElementById('planStopLabel').textContent   = isOption ? 'Stop Premium ($)'  : 'Stop Loss ($)';
            document.getElementById('calcPosLabel').textContent    = isOption ? 'Contracts'         : 'Position Size';
            updateLiveCalc();
        };

        /* ---- Live Calculations ---- */
        window.updateLiveCalc = function () {
            const entry       = parseFloat(document.getElementById('planEntry').value)       || 0;
            const target      = parseFloat(document.getElementById('planTarget').value)      || 0;
            const stop        = parseFloat(document.getElementById('planStop').value)        || 0;
            const accountSize = parseFloat(document.getElementById('planAccountSize').value) || 0;
            const riskPct     = parseFloat(document.getElementById('planRiskPct').value)     || 1;
            const isOption    = document.getElementById('planTradeType').value === 'Option';

            const rrEl     = document.getElementById('calcRR');
            const riskEl   = document.getElementById('calcMaxRisk');
            const posEl    = document.getElementById('calcPositionSize');
            const profitEl = document.getElementById('calcPotentialProfit');

            if (entry > 0 && target > 0 && stop > 0 && entry !== stop && target !== stop) {
                const reward = Math.abs(target - entry);
                const risk   = Math.abs(entry - stop);

                if (reward > 0 && risk > 0) {
                    const rr = (reward / risk).toFixed(2);
                    rrEl.textContent  = rr + ':1';
                    rrEl.className    = 'calc-value ' + (parseFloat(rr) >= 2 ? 'rr-good' : 'rr-bad');
                } else {
                    rrEl.textContent = 'N/A';
                    rrEl.className   = 'calc-value';
                }

                if (accountSize > 0) {
                    const maxRisk = accountSize * riskPct / 100;
                    riskEl.textContent = '$' + maxRisk.toFixed(2);

                    if (isOption) {
                        // Options: risk per contract = risk-per-share * 100
                        const riskPerContract = risk * 100;
                        const contracts       = riskPerContract > 0 ? Math.floor(maxRisk / riskPerContract) : 0;
                        const potProfit       = reward * contracts * 100;
                        posEl.textContent    = contracts > 0 ? contracts + ' contracts' : '-';
                        profitEl.textContent = potProfit > 0 ? '$' + potProfit.toFixed(2) : '-';
                    } else {
                        const positionSize   = risk > 0 ? Math.floor(maxRisk / risk) : 0;
                        const potProfit      = reward * positionSize;
                        posEl.textContent    = positionSize > 0 ? positionSize + ' shares' : '-';
                        profitEl.textContent = potProfit > 0 ? '$' + potProfit.toFixed(2) : '-';
                    }
                } else {
                    riskEl.textContent   = '-';
                    posEl.textContent    = '-';
                    profitEl.textContent = '-';
                }
            } else {
                rrEl.textContent     = '-';
                rrEl.className       = 'calc-value';
                riskEl.textContent   = '-';
                posEl.textContent    = '-';
                profitEl.textContent = '-';
            }
        };

        /* ---- Form Submit ---- */
        document.getElementById('planForm').addEventListener('submit', async function (e) {
            e.preventDefault();

            const entry       = parseFloat(document.getElementById('planEntry').value);
            const target      = parseFloat(document.getElementById('planTarget').value);
            const stop        = parseFloat(document.getElementById('planStop').value);
            const accountSize = parseFloat(document.getElementById('planAccountSize').value) || 0;
            const riskPct     = parseFloat(document.getElementById('planRiskPct').value) || 1;
            const isOption    = document.getElementById('planTradeType').value === 'Option';

            const reward   = Math.abs(target - entry);
            const risk     = Math.abs(entry - stop);
            const rr       = (reward > 0 && risk > 0) ? parseFloat((reward / risk).toFixed(2)) : 0;
            const maxRisk  = accountSize > 0 ? parseFloat((accountSize * riskPct / 100).toFixed(2)) : 0;

            let positionSize, potProfit;
            if (isOption) {
                const riskPerContract = risk * 100;
                positionSize = (maxRisk > 0 && riskPerContract > 0) ? Math.floor(maxRisk / riskPerContract) : 0;
                potProfit    = positionSize > 0 ? parseFloat((reward * positionSize * 100).toFixed(2)) : 0;
            } else {
                positionSize = (maxRisk > 0 && risk > 0) ? Math.floor(maxRisk / risk) : 0;
                potProfit    = positionSize > 0 ? parseFloat((reward * positionSize).toFixed(2)) : 0;
            }

            const plan = {
                id:              editingPlanId || Date.now().toString(),
                tradeType:       document.getElementById('planTradeType').value,
                ticker:          document.getElementById('planTicker').value,
                direction:       document.getElementById('planDirection').value,
                optionType:      isOption ? (document.getElementById('planOptionType').value || null) : null,
                strikePrice:     isOption ? (parseFloat(document.getElementById('planStrike').value) || null) : null,
                expiryDate:      isOption ? (document.getElementById('planExpiry').value || null) : null,
                contracts:       isOption ? (parseInt(document.getElementById('planContracts').value) || null) : null,
                status:          document.getElementById('planStatus').value,
                outcome:         document.getElementById('planOutcome').value || null,
                entryPrice:      entry,
                targetPrice:     target,
                stopPrice:       stop,
                accountSize:     accountSize,
                riskPct:         riskPct,
                rr:              rr,
                maxRisk:         maxRisk,
                positionSize:    positionSize,
                potentialProfit: potProfit,
                notes:           document.getElementById('planNotes').value,
                ...(planSignalSource ? { signalSource: planSignalSource } : {}),
                createdAt:       editingPlanId
                                    ? (plans.find(p => p.id === editingPlanId)?.createdAt || new Date().toISOString())
                                    : new Date().toISOString()
            };

            if (editingPlanId) {
                const idx = plans.findIndex(p => p.id === editingPlanId);
                if (idx !== -1) plans[idx] = plan;
                editingPlanId = null;
            } else {
                plans.unshift(plan);
            }

            await savePlans();
            resetPlanForm();
            closePlanModal();
            renderAllPlans();
            updateStats();
        });

        /* ---- Supabase Persistence ---- */
        const planCacheKey = () => 'bcs_trade_plans:' + currentUserId;
        function readCachedPlans() {
            const raw = localStorage.getItem(planCacheKey());
            const entries = JSON.parse(raw ?? localStorage.getItem('bcs_trade_plans') ?? '[]');
            if (!Array.isArray(entries)) return [];
            // Preserve legacy offline plans, but never import a linked
            // signal snapshot from an unscoped cache into this member.
            return raw == null ? entries.map(({signalSource, ...plan}) => plan) : entries;
        }
        async function savePlans() {
            if (!currentUserId || demoPlanner) return;
            try { localStorage.setItem(planCacheKey(), JSON.stringify(plans)); } catch {}

            try {
                const supabase = await getSupabase();
                const { error } = await supabase.from('bcs_member_app_state').upsert(
                    {
                        user_id: currentUserId,
                        trade_plans: plans,
                        trade_plans_updated: new Date().toISOString(),
                        updated_at: new Date().toISOString()
                    },
                    { onConflict: 'user_id' }
                );
                if (error) throw error;
            } catch (err) {
                console.error('Error saving plans:', err);
            }
        }

        // The planner holds only itself. Overview is already open by the
        // time this read starts, and the trades list under it is real.
        function holdPlanner() {
            if (plansHold) { plansHold.again(); return; }
            const root = document.getElementById('desk-planner');
            plansHold = holdRegion(
                [...root.querySelectorAll(':scope > .tp-stat-grid, :scope > .desk-plan-tab-bar-row, :scope > .desk-plan-tab-panel')],
                loadingMarkup('statsRows', { note: 'Your plans' }));
        }

        async function loadPlans() {
            if (!currentUserId) return;
            holdPlanner();
            try {
                const supabase = await getSupabase();
                const { data, error } = await supabase
                    .from('bcs_member_app_state')
                    .select('trade_plans')
                    .eq('user_id', currentUserId)
                    .maybeSingle();

                if (error) throw error;
                if (Array.isArray(data?.trade_plans)) {
                    plans = data.trade_plans;
                } else {
                    plans = readCachedPlans();
                    if (plans.length > 0) await savePlans();
                }
            } catch (err) {
                console.error('Error loading plans:', err);
                // Same rule as the journal. Cached plans open the planner,
                // and no cache at all means an error card, not an empty
                // planner the member never had.
                let cached = [];
                try { cached = readCachedPlans(); } catch (_) {}
                if (!cached.length) {
                    await plansHold?.fail(loadingError('Your plans could not load.', {
                        detail: 'Nothing is lost. The desk just could not read them this time.',
                        retry: 'Try again',
                    }), () => { void loadPlans(); });
                    return;
                }
                plans = cached;
            }
            plansLoaded = true;
            renderAllPlans();
            updateStats();
            const hold = plansHold;
            plansHold = null;
            await hold?.release();
        }

        /* ---- Form Helpers ---- */
        function resetPlanForm() {
            document.getElementById('planForm').reset();
            setPlanSignalSource(null);
            document.getElementById('planRiskPct').value  = '1';
            document.getElementById('planTradeType').value = 'Stock';
            togglePlanTradeType();
            editingPlanId = null;
            document.getElementById('deskPlanSubmitText').textContent = 'Save Plan';
            document.getElementById('deskPlanModalTitle').textContent    = 'New Trade Plan';
        }
        window.resetPlanForm = resetPlanForm;

        /* ---- CRUD Actions ---- */
        window.editPlan = function (id) {
            const plan = plans.find(p => p.id === id);
            if (!plan) return;

            document.getElementById('planTradeType').value   = plan.tradeType || 'Stock';
            togglePlanTradeType();
            const ticker = document.getElementById('planTicker');
            if (typeof plan.ticker === 'string' && /^[A-Z][A-Z0-9.-]{0,9}$/.test(plan.ticker) &&
                ![...ticker.options].some(option => option.value === plan.ticker)) {
                ticker.add(new Option(plan.ticker, plan.ticker));
            }
            ticker.value = plan.ticker;
            setPlanSignalSource(signalHistoryHref(plan.signalSource?.id) ? plan.signalSource : null);
            document.getElementById('planDirection').value   = plan.direction;
            document.getElementById('planStatus').value      = plan.status;
            document.getElementById('planOutcome').value     = plan.outcome || '';
            document.getElementById('planEntry').value       = plan.entryPrice;
            document.getElementById('planTarget').value      = plan.targetPrice;
            document.getElementById('planStop').value        = plan.stopPrice;
            document.getElementById('planAccountSize').value = plan.accountSize || '';
            document.getElementById('planRiskPct').value     = plan.riskPct || 1;
            document.getElementById('planNotes').value       = plan.notes || '';

            if (plan.tradeType === 'Option') {
                document.getElementById('planOptionType').value = plan.optionType  || '';
                document.getElementById('planStrike').value     = plan.strikePrice || '';
                document.getElementById('planExpiry').value     = plan.expiryDate  || '';
                document.getElementById('planContracts').value  = plan.contracts   || '';
            }

            editingPlanId = id;
            document.getElementById('deskPlanSubmitText').textContent = 'Update Plan';
            document.getElementById('deskPlanModalTitle').textContent    = 'Edit Trade Plan';
            updateLiveCalc();
            openPlanModal();
        };

        window.deletePlan = async function (id) {
            if (confirm('Delete this trade plan?')) {
                plans = plans.filter(p => p.id !== id);
                await savePlans();
                renderAllPlans();
                updateStats();
            }
        };

        /* ---- Log Trade ---- */
        window.pushToJournal = function (id) {
            const plan = plans.find(p => p.id === id);
            if (!plan) return;

            const linked = window.tradeDeskFindLinkedTrade?.(plan.id);
            if (linked) { window.tradeDeskViewTrade(linked.id); return; }

            const pending = {
                planSnapshot: {
                    planId: String(plan.id),
                    capturedAt: new Date().toISOString(),
                    ticker: plan.ticker, tradeType: plan.tradeType || 'Stock', direction: plan.direction,
                    optionType: plan.optionType || null, strikePrice: plan.strikePrice ?? null,
                    expirationDate: plan.expiryDate || null,
                    entryPrice: plan.entryPrice, targetPrice: plan.targetPrice, stopPrice: plan.stopPrice,
                    thesis: plan.notes || '',
                    ...(signalHistoryHref(plan.signalSource?.id) ? { signalSource: plan.signalSource } : {})
                },
                ticker:     plan.ticker,
                tradeType:  plan.tradeType  || 'Stock',
                direction:  plan.direction,
                optionType: plan.optionType || null,
                entryPrice: plan.entryPrice,
                notes:      plan.notes || '',
                strikePrice: plan.strikePrice,
                expirationDate: plan.expiryDate,
                contracts: plan.contracts
            };

            window.dispatchEvent(new CustomEvent('trade-desk-log-plan', {detail: pending}));
        };

        /* ---- Modal Controls ---- */
        window.openPlanModal = function () {
            document.getElementById('planModal').classList.add('active');
            document.body.style.overflow = 'hidden';
            document.getElementById('planTradeType').focus();
        };

        window.closePlanModal = function () {
            document.getElementById('planModal').classList.remove('active');
            document.body.style.overflow = '';
            resetPlanForm();
            document.getElementById('desk-new-plan').focus();
        };

        document.getElementById('planModal').addEventListener('click', function (e) {
            if (e.target === this) closePlanModal();
        });

        /* ---- Tab Switching ---- */
        window.switchPlanStatus = function (tabName, btnEl) {
            document.querySelectorAll('.desk-plan-tab-panel').forEach(p => p.classList.remove('active'));
            document.querySelectorAll('.desk-plan-tab-btn').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
            document.getElementById('desk-plan-status-' + tabName).classList.add('active');
            if (btnEl) { btnEl.classList.add('active'); btnEl.setAttribute('aria-pressed','true'); }
        };

        /* ---- Render Plans ---- */
        window.addEventListener('trade-desk-trades-changed', renderAllPlans);
        function renderAllPlans() {
            if (!plansLoaded) return;
            renderPlansByStatus('Active',   'activePlansContainer',   true);
            renderPlansByStatus('Watching', 'watchingPlansContainer', false);
            renderPlansByStatus('Closed',   'closedPlansContainer',   true);
        }

        function renderPlansByStatus(status, containerId, showPushBtn) {
            const container = document.getElementById(containerId);
            const filtered  = plans.filter(p => p.status === status);

            if (filtered.length === 0) {
                container.innerHTML = `
                    <div class="empty-state">
                        <i class="fas fa-clipboard-list"></i>
                        <p>No ${status.toLowerCase()} plans yet. Click <strong>New Plan</strong> to get started!</p>
                    </div>`;
                return;
            }

            const rows = filtered.map(plan => {
                const colorClass = TICKER_COLORS[plan.ticker] || 'other';
                const dirClass   = plan.direction.toLowerCase();
                const statClass  = plan.status.toLowerCase();
                const dateStr    = new Date(plan.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                const rrStr      = plan.rr > 0 ? plan.rr + ':1' : '-';

                const isOpt      = plan.tradeType === 'Option';
                const posLabel   = isOpt ? 'Contracts' : 'Position Size';
                const posValue   = isOpt
                    ? (plan.positionSize > 0 ? plan.positionSize + ' contracts' : null)
                    : (plan.positionSize > 0 ? plan.positionSize + ' shares' : null);

                const detailItems = [
                    `<div><div class="plan-detail-label">Type</div><div class="plan-detail-value">${plan.tradeType || 'Stock'}</div></div>`,
                    isOpt && plan.optionType  ? `<div><div class="plan-detail-label">Option Type</div><div class="plan-detail-value">${plan.optionType}</div></div>`  : '',
                    isOpt && plan.strikePrice ? `<div><div class="plan-detail-label">Strike</div><div class="plan-detail-value">$${plan.strikePrice}</div></div>`        : '',
                    isOpt && plan.expiryDate  ? `<div><div class="plan-detail-label">Expiry</div><div class="plan-detail-value">${plan.expiryDate}</div></div>`           : '',
                    plan.rr > 0          ? `<div><div class="plan-detail-label">R:R Ratio</div><div class="plan-detail-value" style="color:${plan.rr >= 2 ? '#4ade80' : 'var(--primary-gold)'}">${plan.rr}:1</div></div>` : '',
                    plan.accountSize > 0 ? `<div><div class="plan-detail-label">Account Size</div><div class="plan-detail-value">$${plan.accountSize.toLocaleString()}</div></div>` : '',
                    plan.riskPct         ? `<div><div class="plan-detail-label">Risk %</div><div class="plan-detail-value">${plan.riskPct}%</div></div>` : '',
                    plan.maxRisk > 0     ? `<div><div class="plan-detail-label">Max Risk</div><div class="plan-detail-value" style="color:#ef4444">$${plan.maxRisk.toFixed(2)}</div></div>` : '',
                    posValue             ? `<div><div class="plan-detail-label">${posLabel}</div><div class="plan-detail-value">${posValue}</div></div>` : '',
                    plan.potentialProfit > 0 ? `<div><div class="plan-detail-label">Potential Profit</div><div class="plan-detail-value" style="color:#4ade80">$${plan.potentialProfit.toFixed(2)}</div></div>` : '',
                    plan.outcome         ? `<div><div class="plan-detail-label">Outcome</div><div class="plan-detail-value">${plan.outcome}</div></div>` : ''
                ].filter(Boolean).join('');

                const notesHTML  = plan.notes ? `<div class="plan-detail-notes"><strong>Notes:</strong> ${escapePlanNote(plan.notes)}</div>` : '';
                const sourceHref = signalHistoryHref(plan.signalSource?.id);
                const source = sourceHref ? plan.signalSource : null;
                const snapshotParts = source ? [
                    [source.ticker, source.optionType, source.strike == null ? null : '$' + source.strike, source.expiration].filter(Boolean).join(' · '),
                    Number.isFinite(source.underlyingEntry) ? 'Underlying entry $' + source.underlyingEntry.toFixed(2) : null,
                    Array.isArray(source.underlyingTargets) ? source.underlyingTargets.map((target, i) => Number.isFinite(target) ? 'TP' + (i + 1) + ' $' + target.toFixed(2) : null).filter(Boolean).join(' / ') : null,
                    Number.isFinite(source.underlyingStop) ? 'Underlying stop $' + source.underlyingStop.toFixed(2) : null
                ].filter(Boolean) : [];
                const sourceSummary = source
                    ? '<p class="desk-signal-context"><strong>Original signal:</strong> ' + escapePlanNote(snapshotParts.join(' · ')) + '</p>' : '';
                const sourceLink = sourceHref
                    ? `<a class="btn btn-secondary btn-sm" href="${sourceHref}">View source signal</a>` : '';
                const linkedTrade = window.tradeDeskFindLinkedTrade?.(plan.id);
                const pushBtnHTML = (showPushBtn || linkedTrade)
                    ? `<button class="btn btn-journal btn-sm" onclick="pushToJournal('${plan.id}')"><i class="fas fa-arrow-right" aria-hidden="true"></i> ${linkedTrade ? 'View Trade' : 'Log Trade'}</button>`
                    : '';

                return `
                <div class="plan-row" id="plan-${plan.id}">
                    <div class="plan-row-main" role="button" tabindex="0" aria-expanded="false" onclick="togglePlanRow('${plan.id}')">
                        <div class="plan-ticker-icon ${colorClass}">${plan.ticker.slice(0, 4)}</div>
                        <div class="plan-info">
                            <div class="plan-ticker-name">${plan.ticker}</div>
                            <div class="plan-date">${dateStr}</div>
                        </div>
                        <span class="plan-badge ${dirClass}">${plan.direction}</span>
                        <div class="plan-prices">
                            <span class="plan-price-entry">$${plan.entryPrice.toFixed(2)}</span>
                            <span class="plan-price-arrow">&#8594;</span>
                            <span class="plan-price-target">$${plan.targetPrice.toFixed(2)}</span>
                            <span class="plan-price-arrow">&#8594;</span>
                            <span class="plan-price-stop">$${plan.stopPrice.toFixed(2)}</span>
                        </div>
                        <span class="rr-badge">R:R ${rrStr}</span>
                        <span class="plan-status-badge ${statClass}">${plan.status}</span>
                        <i class="fas fa-chevron-down plan-chevron"></i>
                    </div>
                    <div class="plan-row-detail">
                        <div class="plan-detail-grid">${detailItems}</div>
                        ${notesHTML}
                        ${sourceSummary}
                        <div class="plan-detail-actions">
                            <button class="btn btn-secondary btn-sm" onclick="editPlan('${plan.id}')">
                                <i class="fas fa-edit" aria-hidden="true"></i> Edit
                            </button>
                            <button class="btn btn-danger btn-sm" onclick="deletePlan('${plan.id}')">
                                <i class="fas fa-trash" aria-hidden="true"></i> Delete
                            </button>
                            ${pushBtnHTML}
                            ${sourceLink}
                        </div>
                    </div>
                </div>`;
            }).join('');

            container.innerHTML = rows;
        }

        window.togglePlanRow = function (id) {
            const row = document.getElementById('plan-' + id);
            if (row) row.querySelector('.plan-row-main')?.setAttribute('aria-expanded', String(row.classList.toggle('expanded')));
        };

        document.getElementById('desk-planner').addEventListener('keydown', e => {
            const row = e.target.closest('.plan-row-main');
            if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); row.click(); }
            if (e.key === 'Escape' && document.getElementById('planModal').classList.contains('active')) closePlanModal();
        });

        /* ---- Stats ---- */
        function updateStats() {
            if (!plansLoaded) return;
            const total    = plans.length;
            const active   = plans.filter(p => p.status === 'Active').length;
            const closed   = plans.filter(p => p.status === 'Closed');
            const hitCount = closed.filter(p => p.outcome === 'Hit Target').length;
            const hitPct   = closed.length > 0 ? ((hitCount / closed.length) * 100).toFixed(0) + '%' : '-';

            const plansWithRR = plans.filter(p => p.rr > 0);
            const avgRRVal    = plansWithRR.length > 0
                ? (plansWithRR.reduce((s, p) => s + p.rr, 0) / plansWithRR.length).toFixed(2)
                : null;

            document.getElementById('totalPlans').textContent      = total;
            document.getElementById('activePlansCount').textContent = active;
            document.getElementById('hitTargetPct').textContent     = hitPct;
            document.getElementById('avgRR').textContent            = avgRRVal ? avgRRVal + ':1' : '-';

        }

        // The combined page runs the existing Bundle/session check once.
        export async function initDeskPlanner(user) {
            currentUserId = user.id;
            demoPlanner = user.user_metadata?.is_demo === true;
            if (demoPlanner) {
                plans = window.BCS_DEMO.PLANS.slice();
                plansLoaded = true;
                renderAllPlans();
                updateStats();
            } else {
                await loadPlans();
            }
        }
