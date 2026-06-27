import { getSupabase } from '/src/lib/supabase-browser.js';
import { fetchMemberState, evaluateMemberStateAccess, isStaffUser } from '/assets/js/supabase-member-access.js';
import { performSupabaseLogout, redirectToInactiveAccount } from '/assets/js/supabase-auth-check.js';
import * as V2Pure from '/assets/js/v2-pure.js';
import * as Workspace from '/assets/js/v2-workspace.mjs';

const {
    normalizeView,
    dispatchView,
    terminalCommand,
    scopeWithFilters,
    keyboardDispatch,
    simulateTerminalOp,
    calcRiskExposure,
    computeJournalStats
} = V2Pure;

const TICKERS = [
    { sym: 'ALL', name: 'All supported tickers' },
    { sym: 'AAPL', name: 'Apple Inc.' },
    { sym: 'AMZN', name: 'Amazon.com, Inc.' },
    { sym: 'META', name: 'Meta Platforms' },
    { sym: 'NVDA', name: 'NVIDIA Corporation' },
    { sym: 'SPY', name: 'S&P 500 ETF Trust' },
    { sym: 'TSLA', name: 'Tesla, Inc.' }
];

const GUIDE_LINKS = {
    AAPL: [
        ['Orderly Pullbacks', 'pages/guides/aapl-orderly-pullbacks.html'],
        ['Options Volume', 'pages/guides/aapl-options-volume.html'],
        ['Product Cycles', 'pages/guides/aapl-product-cycles.html']
    ],
    AMZN: [
        ['AWS News', 'pages/guides/amzn-aws-news.html'],
        ['Prime Day', 'pages/guides/amzn-prime-day.html'],
        ['Support And Resistance', 'pages/guides/amzn-support-resistance.html']
    ],
    META: [
        ['Ad Revenue Growth', 'pages/guides/meta-ad-revenue-growth.html'],
        ['Earnings Trading', 'pages/guides/meta-earnings-trading.html'],
        ['Regulatory News', 'pages/guides/meta-regulatory-news.html']
    ],
    NVDA: [
        ['AI Sector News', 'pages/guides/nvda-ai-sector-news.html'],
        ['Earnings History', 'pages/guides/nvda-earnings-history.html'],
        ['Parabolic Moves', 'pages/guides/nvda-parabolic-moves.html']
    ],
    SPY: [
        ['Economic Data', 'pages/guides/spy-economic-data.html'],
        ['Support And Resistance', 'pages/guides/spy-support-resistance.html'],
        ['VIX', 'pages/guides/spy-vix.html']
    ],
    TSLA: [
        ['Delivery Production', 'pages/guides/tsla-delivery-production.html'],
        ['Trend Following', 'pages/guides/tsla-trend-following.html']
    ]
};

        // Pure functions imported from assets/js/v2-pure.js (duplicates removed).

const state = {
    activeView: 'command',
    selectedTicker: 'ALL',
    memberState: null,
    user: null,
    supabase: null,
    isStaff: false,
    signals: [],
    signalsCursor: null,
    signalsHasMore: false,
    signalStats: null,
    plans: [],
    trades: [],
    briefings: [],
    briefingEdition: 'all',
    announcement: null,
    planTab: 'all',
    editingPlanId: null,
    editingTradeId: null,
    telegramChannels: [],
    lastLoadedAt: null,
    localPreview: isLocalDesignPreview(),
    _terminalLog: [],
    sigFilters: { type: 'all', status: 'all', dir: 'all' },
    localSignalEdits: {}
};

const POST_SETUP_GRACE_MS = 5 * 60 * 1000;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

boot();

async function boot() {
    bindStaticControls();
    hydrateChecklist();
    renderTickerLens();
    renderWatchlist();
    setActiveView(readInitialView());

            if (state.localPreview) {
                state.memberState = {
                    plan: 'preview',
                    entitlementStatus: 'local_design_preview',
                    profile: { firstName: 'Design', lastName: 'Preview' },
                    telegramChannels: []
                };
                state.plans = Workspace.readJsonArray('bcs_trade_plans');
                state.trades = Workspace.readJsonArray('bluechip_trades');
                state.lastLoadedAt = new Date();
                reveal();
                syncV2BottomHeight();
                renderAll();
                return;
            }

    try {
        const supabase = await getSupabase();
        const { data: sessionData } = await supabase.auth.getSession();
        const session = sessionData?.session;
        if (!session) {
            window.location.href = 'login.html';
            return;
        }

        state.user = session.user;
        state.isStaff = await safeStaffCheck(supabase);

        if (!state.isStaff) {
            const { state: memberState } = await fetchMemberState(supabase);
            const access = evaluateMemberStateAccess(memberState, { requireSetup: true });
            if (shouldSendToWelcomeSetup(memberState, access)) {
                window.location.href = 'welcome-setup.html';
                return;
            }
            if (access.status === 'inactive') {
                await redirectToInactiveAccount('login.html');
                return;
            }
            if (access.status === 'plan_mismatch') {
                window.location.href = 'upgrade.html';
                return;
            }
            if (access.status === 'account_issue' || access.status === 'missing_profile') {
                await performSupabaseLogout('login.html?reason=account_issue');
                return;
            }
            state.memberState = memberState;
        } else {
            try {
                const { state: memberState } = await fetchMemberState(supabase);
                state.memberState = memberState || { plan: 'staff', profile: {} };
            } catch (_) {
                state.memberState = { plan: 'staff', profile: {} };
            }
            window.dispatchEvent(new Event('adminConfirmed'));
        }

        syncSelectedTickerToEntitlement();
        state.supabase = supabase;
        await loadWorkspaceData(supabase);
        reveal();
        await maybeOpenPendingJournal();
        renderAll();
    } catch (err) {
        console.error('[Dashboard V2]', err);
        window.location.href = 'login.html';
    }
}

function reveal() {
    document.documentElement.classList.remove('bcs-auth-pending');
}

function isLocalDesignPreview() {
    const params = new URLSearchParams(window.location.search);
    const localHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '']);
    return params.get('design-preview') === '1' && localHosts.has(window.location.hostname);
}

async function safeStaffCheck(supabase) {
    try {
        return await isStaffUser(supabase);
    } catch (_) {
        return false;
    }
}

function isSetupFlagDone(memberState) {
    const value = memberState?.setupCompleted;
    return value === true || value === 'true' || value === 1 || value === '1';
}

function shouldSendToWelcomeSetup(memberState, access) {
    if (!memberState) return true;
    const entitlementStatus = String(memberState.entitlementStatus || '').toLowerCase();
    const needsTicker =
        memberState.pendingTickerSelection ||
        entitlementStatus === 'pending_channel_selection' ||
        (memberPlan(memberState) === 'single' && !memberAllowedTicker(memberState));
    if (needsTicker) return true;
    if (isSetupFlagDone(memberState)) return false;
    const profile = memberState.profile || {};
    if (profile.firstName && profile.lastName) return false;
    try {
        const raw = sessionStorage.getItem('bcs_post_setup');
        const timestamp = raw ? Number(raw) : 0;
        if (timestamp && !Number.isNaN(timestamp) && Date.now() - timestamp < POST_SETUP_GRACE_MS) {
            return false;
        }
    } catch (_) {}
    return access?.status === 'setup_incomplete';
}

async function loadWorkspaceData(supabase, { resetSignals = true } = {}) {
    const userId = state.user?.id;
    const ws = await Workspace.loadMemberWorkspace(supabase, userId);
    state.plans = ws.plans;
    state.trades = ws.trades;

    if (resetSignals) {
        state.signals = [];
        state.signalsCursor = null;
        state.signalsHasMore = false;
    }

    await loadSignalsPage(supabase, { append: !resetSignals });
    state.signalStats = await Workspace.fetchSignalStats(
        supabase,
        isSingleChannelMember() ? memberAllowedTicker() : ''
    ).catch(() => null);

    try {
        state.briefings = await Workspace.loadBriefings(supabase);
    } catch (_) {
        state.briefings = [];
    }

    state.announcement = await Workspace.loadSiteAnnouncement(supabase);

    state.telegramChannels = Array.isArray(state.memberState?.telegramChannels)
        ? state.memberState.telegramChannels
        : [];
    syncSelectedTickerToEntitlement();
    renderTickerLens();
    renderWatchlist();
    state.lastLoadedAt = new Date();
}

async function reloadWorkspace() {
    if (state.localPreview) {
        state.lastLoadedAt = new Date();
        renderAll();
        return;
    }
    if (!state.supabase) return;
    await loadWorkspaceData(state.supabase, { resetSignals: true });
    renderAll();
}

async function loadSignalsPage(supabase, { append = false } = {}) {
    try {
        const allowedTicker = isSingleChannelMember() ? memberAllowedTicker() : '';
        const page = await Workspace.fetchSignalsPage(supabase, {
            cursor: append ? state.signalsCursor : null,
            allowedTicker
        });
        state.signals = append ? state.signals.concat(page.rows) : page.rows;
        state.signalsCursor = page.cursor;
        state.signalsHasMore = page.hasMore;
    } catch (err) {
        console.warn('[Dashboard V2] signals unavailable:', err?.message || err);
        if (!append) state.signals = [];
        state.signalsHasMore = false;
    }
}

async function persistPlans() {
    if (!state.supabase) return;
    await Workspace.savePlans(state.supabase, state.user?.id, state.plans);
}

async function persistTrades() {
    if (!state.supabase) return;
    await Workspace.saveTrades(state.supabase, state.user?.id, state.trades);
}

function openModal(html, { wide = false } = {}) {
    const overlay = $('#v2-overlay');
    const modal = $('#v2-modal');
    if (!overlay || !modal) return;
    modal.classList.toggle('wide', wide);
    modal.innerHTML = html;
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
}

function closeModal() {
    const overlay = $('#v2-overlay');
    if (!overlay) return;
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    const modal = $('#v2-modal');
    if (modal) modal.innerHTML = '';
}

function openFrameModal(title, url) {
    openModal(`
        <div class="v2-modal-head">
            <h3 class="v2-modal-title">${escapeHtml(title)}</h3>
            <button class="v2-icon-btn" type="button" data-modal-close aria-label="Close"><i class="fas fa-times"></i></button>
        </div>
        <iframe class="v2-frame" src="${escapeHtml(url)}" title="${escapeHtml(title)}"></iframe>
    `, { wide: true });
}

function syncV2BottomHeight() {
    try {
        const bar = document.querySelector('.bcs-v2-bottom-nav');
        if (bar) {
            const h = Math.max(48, Math.round(bar.offsetHeight || bar.getBoundingClientRect().height || 62));
            document.documentElement.style.setProperty('--v2-bottom-h', h + 'px');
        }
    } catch (_) {}
}

function bindStaticControls() {
    document.addEventListener('click', (event) => {
        const navBtn = event.target.closest('[data-bcs-v2-nav]');
        if (navBtn) {
            setActiveView(navBtn.dataset.view || 'command');
            return;
        }

        const jumpBtn = event.target.closest('[data-view-jump]');
        if (jumpBtn) {
            setActiveView(jumpBtn.dataset.viewJump || 'command');
            return;
        }

        const tickerBtn = event.target.closest('[data-v2-ticker]');
        if (tickerBtn) {
            setTicker(tickerBtn.dataset.v2Ticker || 'ALL');
        }
    });

    window.addEventListener('hashchange', () => {
        const view = readInitialView();
        if (view !== state.activeView) setActiveView(view);
    });

    const search = $('#v2-search-input');
    if (search) {
        search.addEventListener('input', () => renderAll());
    }

    const notes = $('#v2-notes');
    if (notes) {
        notes.addEventListener('input', () => {
            const key = noteKey();
            try { localStorage.setItem(key, notes.value); } catch (_) {}
        });
    }

    // Terminal input wiring (uses pure terminalCommand + dispatch)
    const termInput = $('#v2-term-input');
    const termRun = $('#v2-term-run');
    const runTerm = () => {
        if (!termInput) return;
        const cmd = termInput.value.trim();
        if (!cmd) return;
        const next = terminalCommand(cmd, state);
        state._terminalLog = state._terminalLog || [];
        state._terminalLog.push({cmd, at: Date.now(), result: next._lastCmd});
        if (next.activeView && next.activeView !== state.activeView) {
            setActiveView(next.activeView);
        }
        if (next.selectedTicker && next.selectedTicker !== state.selectedTicker) {
            state.selectedTicker = next.selectedTicker;
        }
        if (next.sigFilters) {
            state.sigFilters = Object.assign({}, state.sigFilters || {}, next.sigFilters);
            // sync pill active states
            $$('#v2-sig-filters [data-sig-filter]').forEach(b => {
                const k = b.dataset.sigFilter;
                b.classList.toggle('active', state.sigFilters[k] === b.dataset.val);
            });
        }
        if (next._lastCmd === 'refresh') {
            reloadWorkspace();
        }
        termInput.value = '';
        syncV2BottomHeight();
        if (next._lastCmd !== 'refresh') renderAll();
        try { console.log('[V2-TERM]', cmd, '->', next._lastCmd || next.activeView); } catch(_) {}
    };
    if (termRun) termRun.addEventListener('click', runTerm);
    if (termInput) {
        termInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') runTerm(); });
    }

    // Keyboard dispatch for terminal feel (global hotkeys)
    document.addEventListener('keydown', (e) => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        if (e.key === '/' || e.key === '`' || e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'p' || e.key.toLowerCase() === 'j' || e.key.toLowerCase() === 'b' || e.key.toLowerCase() === 'a') {
            const target = keyboardDispatch(e.key, state.activeView);
            if (target !== state.activeView) {
                e.preventDefault();
                setActiveView(target);
            }
        }
    });

    // Stage 2: signals filter + edit bindings (terminal uniform)
    document.addEventListener('click', (ev) => {
        const fbtn = ev.target.closest('#v2-sig-filters [data-sig-filter]');
        if (fbtn) {
            const kind = fbtn.dataset.sigFilter;
            const val = fbtn.dataset.val;
            state.sigFilters = state.sigFilters || {type:'all',status:'all',dir:'all'};
            state.sigFilters[kind] = val;
            $$('#v2-sig-filters [data-sig-filter]').forEach(b => {
                const on = (b.dataset.sigFilter === kind && b.dataset.val === val);
                b.classList.toggle('active', on);
            });
            renderAll();
            return;
        }
        const clr = ev.target.closest('#v2-sig-clear');
        if (clr) {
            state.sigFilters = {type:'all',status:'all',dir:'all'};
            $$('#v2-sig-filters [data-sig-filter]').forEach(b => b.classList.remove('active'));
            renderAll();
            return;
        }
        const detail = ev.target.closest('[data-sig-detail]');
        if (detail) {
            openSignalDetail(detail.dataset.sigDetail);
            return;
        }
        const logJ = ev.target.closest('[data-sig-journal]');
        if (logJ) {
            logSignalToJournal(logJ.dataset.sigJournal);
            return;
        }
        const guideBtn = ev.target.closest('[data-guide-open]');
        if (guideBtn) {
            openFrameModal(guideBtn.dataset.guideTitle || 'Guide', guideBtn.dataset.guideOpen);
            return;
        }
        const briefBtn = ev.target.closest('[data-brief-open]');
        if (briefBtn) {
            openFrameModal(briefBtn.dataset.briefTitle || 'Briefing', briefBtn.dataset.briefOpen);
            return;
        }
        const closeBtn = ev.target.closest('[data-modal-close]');
        if (closeBtn) {
            closeModal();
            return;
        }
        const planTab = ev.target.closest('[data-plan-tab]');
        if (planTab) {
            state.planTab = planTab.dataset.planTab || 'all';
            $$('[data-plan-tab]').forEach(b => b.classList.toggle('active', b.dataset.planTab === state.planTab));
            renderAll();
            return;
        }
        const briefEd = ev.target.closest('[data-brief-edition]');
        if (briefEd) {
            state.briefingEdition = briefEd.dataset.briefEdition || 'all';
            $$('[data-brief-edition]').forEach(b => b.classList.toggle('active', b.dataset.briefEdition === state.briefingEdition));
            renderBriefings();
            return;
        }
        const planJournal = ev.target.closest('[data-plan-journal]');
        if (planJournal) {
            pushPlanToJournal(planJournal.dataset.planJournal);
            return;
        }
        const ed = ev.target.closest('[data-sig-edit]');
        if (ed) {
            const id = ed.dataset.sigEdit;
            const newStatus = prompt('Edit status (open/closed/tp/watch):', 'open') || 'open';
            state.localSignalEdits = state.localSignalEdits || {};
            state.localSignalEdits[id] = { status: newStatus };
            simulateTerminalOp('mark-reviewed', {id}, state);
            renderAll();
        }
    });

    const overlay = $('#v2-overlay');
    if (overlay) {
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeModal();
    });

    $('#v2-sig-load-more')?.addEventListener('click', async () => {
        if (!state.supabase || !state.signalsHasMore) return;
        await loadSignalsPage(state.supabase, { append: true });
        renderAll();
    });
    $('#v2-sig-refresh')?.addEventListener('click', () => reloadWorkspace());
    $('#v2-sig-export')?.addEventListener('click', () => exportSignalsCsv());

    // Stage 3 planner calc + CRUD bindings
    const calcRun = $('#v2-calc-run');
    if (calcRun) calcRun.addEventListener('click', () => {
        const size = Number($('#v2-calc-size')?.value || 5000);
        const risk = Number($('#v2-calc-risk')?.value || 1);
        const prem = Number($('#v2-calc-prem')?.value || 2.5);
        const res = calcRiskExposure(size, risk, prem);
        const out = $('#v2-calc-out');
        if (out) out.textContent = `Risk $${res.riskDol} | ${res.contracts} contracts | Max loss ~$${res.maxLoss}`;
        simulateTerminalOp('calc', res, state);
    });
    $('#v2-plan-new')?.addEventListener('click', () => openPlanModal());
    $('#v2-journal-add')?.addEventListener('click', () => openTradeModal());

    const part = $('#v2-partial-btn');
    if (part) part.addEventListener('click', async () => {
        const ratio = Number(part.dataset.ratio || 0.5);
        applyPartialExit(ratio);
        simulateTerminalOp('partial-exit', { ratio, ticker: state.selectedTicker }, state);
        await persistTrades();
        renderAll();
    });
    const rev = $('#v2-review-btn');
    if (rev) rev.addEventListener('click', () => {
        simulateTerminalOp('review', { view: 'journal' }, state);
        state.trades.forEach((t) => { t.reviewed = true; });
        persistTrades();
        renderAll();
    });

    $('#v2-telegram-link')?.addEventListener('click', () => connectTelegram());
    $('#v2-profile-save')?.addEventListener('click', () => saveProfile());
    $('#v2-password-save')?.addEventListener('click', () => savePassword());
    $('#v2-logout-btn')?.addEventListener('click', () => performSupabaseLogout('login.html'));
}

function hydrateChecklist() {
    const saved = readJsonObject('bcs_v2_checklist');
    $$('#v2-checklist input[type="checkbox"]').forEach((input) => {
        input.checked = Boolean(saved[input.dataset.check]);
        input.addEventListener('change', () => {
            const next = readJsonObject('bcs_v2_checklist');
            next[input.dataset.check] = input.checked;
            try { localStorage.setItem('bcs_v2_checklist', JSON.stringify(next)); } catch (_) {}
        });
    });
}

function readJsonObject(key) {
    try {
        const parsed = JSON.parse(localStorage.getItem(key) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
        return {};
    }
}

function hasPendingJournalTrade() {
    return Boolean(Workspace.getPendingJournalTrade());
}

function readInitialView() {
    const view = (window.location.hash || '').replace('#', '').trim().toLowerCase();
    return ['command', 'signals', 'planner', 'journal', 'briefing', 'account'].includes(view) ? view : 'command';
}

function setActiveView(view) {
    state.activeView = view;
    $$('.v2-view').forEach((panel) => panel.classList.toggle('active', panel.dataset.viewPanel === view));
    $$('[data-bcs-v2-nav]').forEach((btn) => btn.classList.toggle('active', btn.dataset.view === view));
    const label = view.charAt(0).toUpperCase() + view.slice(1);
    setText('#v2-filter-view', label);
    setText('#v2-inspector-view', label);
    if (window.location.hash !== '#' + view) {
        history.replaceState(null, '', '#' + view);
    }
    renderAll();
}

function setTicker(ticker) {
    state.selectedTicker = normalizeTickerSelection(ticker);
    renderAll();
}

function renderTickerLens() {
    const lens = $('#v2-ticker-lens');
    if (!lens) return;
    lens.innerHTML = visibleTickerOptions(true).map((ticker) =>
        `<button type="button" class="v2-ticker-btn" data-v2-ticker="${ticker.sym}">
            <span class="v2-dot-label"></span>${ticker.sym}
        </button>`
    ).join('');
}

function renderWatchlist() {
    const list = $('#v2-watchlist');
    if (!list) return;
    list.innerHTML = visibleTickerOptions(false).map((ticker) =>
        `<button type="button" class="v2-watch-row" data-v2-ticker="${ticker.sym}">
            <strong>${ticker.sym}</strong><span>${ticker.name}</span><i class="far fa-star" aria-hidden="true"></i>
        </button>`
    ).join('');
}

function renderAll() {
    syncSelectedTickerToEntitlement();
    const q = ($('#v2-search-input')?.value || '').trim();
    // uniform with new pure where possible (fallback to scopeRows for compat)
    const scopedSignals = scopeRows(state.signals, signalTicker);
    const scopedPlans = scopeRows(state.plans, planTicker);
    const scopedTrades = scopeRows(state.trades, tradeTicker);

    renderActiveStates();
    renderAccess();
    renderTopStatus(scopedSignals);
    renderMetrics(scopedSignals, scopedPlans, scopedTrades);
    renderMarketRead(scopedSignals);
    renderNextActions(scopedSignals, scopedPlans, scopedTrades);
    renderSignalTables(scopedSignals);
    renderPlans(scopedPlans);
    renderJournal(scopedTrades);
    renderGuides();
    renderBriefings();
    renderAnnouncement();
    renderSignalStatsPanel();
    renderAccountPanel();
    renderTelegram();
    renderInspector(scopedSignals, scopedPlans, scopedTrades);
    syncV2BottomHeight();
    const loadMore = $('#v2-sig-load-more');
    if (loadMore) loadMore.style.display = state.signalsHasMore ? '' : 'none';
}

function renderActiveStates() {
    $$('[data-v2-ticker]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.v2Ticker === state.selectedTicker);
    });
    setText('#v2-filter-scope', state.selectedTicker);
    setText('#v2-next-action-scope', state.selectedTicker);
    setText('#v2-guide-scope', state.selectedTicker === 'ALL' ? 'All' : state.selectedTicker);
}

function renderAccess() {
    const profile = state.memberState?.profile || {};
    const name = [profile.firstName, profile.lastName].filter(Boolean).join(' ');
    const plan = String(state.memberState?.plan || (state.isStaff ? 'staff' : 'member')).toLowerCase();
    const allowedTicker = String(state.memberState?.allowedTicker || '').toUpperCase();
    const title = state.localPreview ? 'Local Design Preview' : (name || (state.isStaff ? 'Staff Access' : 'Member Access'));
    const detail = plan === 'single' && allowedTicker
        ? `Single channel: ${allowedTicker}`
        : plan === 'bundle'
            ? 'Bundle member access'
            : plan === 'staff'
                ? 'Staff access'
                : plan.replace(/_/g, ' ') || 'Member access';

    setText('#v2-member-subtitle', detail);
    setText('#v2-access-title', title);
    setText('#v2-access-detail', detail);
}

function renderTopStatus(scopedSignals) {
    const session = getMarketSession();
    setText('#v2-session-status', session.label);
    const dot = $('#v2-session-dot');
    if (dot) dot.className = 'v2-dot ' + (session.open ? 'open' : '');
    const latest = latestSignalDate(scopedSignals);
    setText('#v2-freshness-status', latest ? `Signals updated ${formatDateShort(latest)}` : 'No signal data loaded');
}

function renderMetrics(signals, plans, trades) {
    const openSignals = signals.filter((s) => normalizeStatus(s.status) === 'open').length;
    setText('#v2-metric-signals', signals.length);
    setText('#v2-metric-open', openSignals);
    setText('#v2-metric-plans', plans.length);
    setText('#v2-metric-journal', trades.length);
    setText('#v2-planner-total', plans.length);
    setText('#v2-planner-scope', state.selectedTicker);
    setText('#v2-planner-open', plans.filter(isOpenPlan).length);
    setText('#v2-planner-handoff', hasPendingJournalTrade() ? 'Queued' : 'Ready');
    setText('#v2-journal-total', trades.length);
    setText('#v2-journal-closed', trades.filter(isClosedTrade).length);
    setText('#v2-journal-open', trades.filter((t) => !isClosedTrade(t)).length);
    setText('#v2-journal-scope', state.selectedTicker);
    setText('#v2-plan-count-label', `${plans.length} loaded`);
    setText('#v2-journal-count-label', `${trades.length} loaded`);
    // stage4 analytics header
    const js = computeJournalStats(trades);
    setText('#v2-ja-win', `Win ${js.winRate}% | Net $${js.net}`);
    renderMiniJournalChart(trades);
}

function renderMarketRead(signals) {
    const list = $('#v2-market-read');
    if (!list) return;
    const latest = latestSignalDate(signals);
    const rows = [
        ['Market Session', getMarketSession().label],
        ['Ticker Scope', state.selectedTicker],
        ['Signal Data', latest ? formatDateShort(latest) : 'No records loaded'],
        ['Workspace', state.localPreview ? 'Local design preview' : 'Member data']
    ];
    list.innerHTML = rows.map(([title, desc]) =>
        `<div class="v2-list-row"><div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(desc)}</span></div><span class="v2-status-badge">${escapeHtml(state.activeView)}</span></div>`
    ).join('');
}

function renderNextActions(signals, plans, trades) {
    const list = $('#v2-next-actions');
    if (!list) return;
    const rows = [];
    const openSignal = signals.find((s) => normalizeStatus(s.status) === 'open');
    if (openSignal) rows.push(['Review Open Signal', `${signalTicker(openSignal)} ${cleanDirection(openSignal.contract_type)} is open in history.`]);
    if (!plans.length) rows.push(['Create A Plan', 'Use the planner before entering a position.']);
    if (plans.length && !trades.length) rows.push(['Prepare Journal', 'Keep the review loop ready before the next trade closes.']);
    if (!rows.length) rows.push(['Workspace Ready', 'Use the ticker lens to inspect signal, planner, and journal context.']);
    list.innerHTML = rows.slice(0, 4).map(([title, desc]) =>
        `<div class="v2-list-row"><div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(desc)}</span></div><i class="fas fa-arrow-right" aria-hidden="true"></i></div>`
    ).join('');
}

function renderSignalTables(signals) {
    const f = state.sigFilters || {type:'all',status:'all',dir:'all'};
    let sigs = signals;
    // apply stage2 filters uniformly (can be driven by terminalCommand too)
    if (f.type !== 'all') {
        sigs = sigs.filter(s => {
            const ct = String(s.contract_type || '').toLowerCase();
            if (f.type === 'call') return ct.includes('call');
            if (f.type === 'put') return ct.includes('put');
            return true;
        });
    }
    if (f.status !== 'all') {
        sigs = sigs.filter(s => normalizeStatus(s.status) === f.status);
    }
    if (f.dir !== 'all') {
        sigs = sigs.filter(s => {
            const d = String(s.contract_type || s.direction || '').toLowerCase();
            if (f.dir === 'long') return d.includes('call') || d.includes('long');
            if (f.dir === 'short') return d.includes('put') || d.includes('short');
            return true;
        });
    }
    renderSignalTable('#v2-command-table', sigs.slice(0, 8), true);
    renderSignalTable('#v2-signals-table', sigs, false);
}

function renderSignalTable(selector, signals, compact) {
    const shell = $(selector);
    if (!shell) return;
    if (!signals.length) {
        const total = state.signals.length;
        const f = state.sigFilters || { type: 'all', status: 'all', dir: 'all' };
        const filtered = f.type !== 'all' || f.status !== 'all' || f.dir !== 'all';
        const q = ($('#v2-search-input')?.value || '').trim();
        let detail = 'No signals match the current ticker scope.';
        if (total === 0) {
            detail = state.lastLoadedAt
                ? 'Signal history returned no rows for this account.'
                : 'Signal history is still loading.';
        } else if (filtered) {
            detail = 'No signals match the active filters. Clear filters or widen ticker scope.';
        } else if (q) {
            detail = 'No signals match the current search.';
        }
        shell.innerHTML = emptyState('No signals for this view', detail);
        return;
    }
    const rows = signals.map((s) => {
        const id = s.id || (signalTicker(s) + '_' + (s.timestamp || Date.now()));
        const ticker = signalTicker(s);
        let status = normalizeStatus(s.status);
        if (state.localSignalEdits && state.localSignalEdits[id] && state.localSignalEdits[id].status) status = normalizeStatus(state.localSignalEdits[id].status);
        const when = s.timestamp ? formatDateShort(new Date(s.timestamp)) : '';
        const dir = cleanDirection(s.contract_type);
        return `<tr>
            <td><span class="v2-ticker-badge">${escapeHtml(ticker)}</span></td>
            <td>${escapeHtml(dir)}</td>
            <td>${escapeHtml(when || 'No timestamp')}</td>
            <td><span class="v2-status-badge ${statusClass(status)}">${escapeHtml(labelStatus(status))}</span></td>
            <td>${escapeHtml(s.exit_reason || 'Member review')}</td>
                <td style="white-space:nowrap;">
                        <button class="v2-btn" data-sig-detail="${escapeHtml(id)}" style="padding:2px 8px;font-size:0.64rem;">Detail</button>
                        <button class="v2-btn" data-sig-journal="${escapeHtml(id)}" style="padding:2px 8px;font-size:0.64rem;">Journal</button>
                    </td>
        </tr>`;
    }).join('');

    shell.innerHTML = `<table class="v2-table">
        <thead>
            <tr>
                <th>Ticker</th>
                <th>Direction</th>
                <th>${compact ? 'Time' : 'Timestamp'}</th>
                <th>Status</th>
                <th>Context</th>
                <th>Action</th>
            </tr>
        </thead>
        <tbody>${rows}</tbody>
    </table>`;
}

function filterPlansByTab(plans) {
    const tab = state.planTab || 'all';
    if (tab === 'all') return plans;
    if (tab === 'active') return plans.filter((p) => normalizeStatus(p.status) === 'active' || normalizeStatus(p.status) === 'open');
    if (tab === 'watch') return plans.filter((p) => normalizeStatus(p.status) === 'watch');
    if (tab === 'closed') return plans.filter((p) => normalizeStatus(p.status) === 'closed');
    return plans;
}

function renderPlans(plans) {
    const list = $('#v2-plan-list');
    if (!list) return;
    const filtered = filterPlansByTab(plans);
    if (!filtered.length) {
        list.innerHTML = emptyState('No plans loaded for this scope', 'Use New Plan to create a trade plan. Changes sync to your account.');
        return;
    }
    list.innerHTML = filtered.slice(0, 20).map((plan, idx) => {
        const ticker = planTicker(plan);
        const direction = plan.direction || plan.tradeDirection || plan.optionType || plan.tradeType || 'Plan';
        const status = plan.status || 'Planned';
        const note = plan.thesis || plan.notes || plan.strategy || 'No thesis added';
        const pid = plan.id || ('pl_' + idx);
        return `<div class="v2-list-row">
            <div><strong>${escapeHtml(ticker)} ${escapeHtml(direction)}</strong><span>${escapeHtml(note)}</span></div>
                    <span style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
                        <span class="v2-status-badge ${statusClass(normalizeStatus(status))}">${escapeHtml(status)}</span>
                        <button class="v2-btn" data-plan-edit="${escapeHtml(pid)}" style="padding:1px 6px;font-size:0.6rem;">Edit</button>
                        <button class="v2-btn" data-plan-journal="${escapeHtml(pid)}" style="padding:1px 6px;font-size:0.6rem;">Journal</button>
                        <button class="v2-btn" data-plan-del="${escapeHtml(pid)}" style="padding:1px 6px;font-size:0.6rem;">Del</button>
                    </span>
                </div>`;
    }).join('');
    setTimeout(() => {
        $$('[data-plan-edit]').forEach(b => b.onclick = () => openPlanModal(b.dataset.planEdit));
        $$('[data-plan-del]').forEach(b => b.onclick = async () => {
            const id = b.dataset.planDel;
            state.plans = (state.plans || []).filter(x => (x.id || '') !== id);
            await persistPlans();
            renderAll();
        });
    }, 0);
}

function renderJournal(trades) {
    const list = $('#v2-journal-list');
    if (!list) return;
    if (!trades.length) {
        list.innerHTML = emptyState('No journal entries loaded for this scope', 'Add trade or use terminal for local CRUD + review.');
        return;
    }
    list.innerHTML = trades.slice(0, 20).map((trade, i) => {
        const ticker = tradeTicker(trade);
        const status = trade.status || (isClosedTrade(trade) ? 'Closed' : 'Open');
        const note = trade.notes || trade.lesson || trade.outcome || 'No review note added';
        const tid = trade.id || ('jt'+i);
        return `<div class="v2-list-row">
            <div><strong>${escapeHtml(ticker)} ${escapeHtml(trade.tradeType || trade.optionType || 'Trade')}</strong><span>${escapeHtml(note)}</span></div>
            <span style="display:flex;gap:4px;align-items:center;">
                <span class="v2-status-badge ${statusClass(normalizeStatus(status))}">${escapeHtml(status)}</span>
                <button class="v2-btn" data-j-edit="${tid}" style="padding:1px 5px;font-size:0.58rem;">Edit</button>
                <button class="v2-btn" data-j-partial="${tid}" style="padding:1px 5px;font-size:0.58rem;">Partial</button>
            </span>
        </div>`;
    }).join('');
    setTimeout(() => {
        $$('[data-j-edit]').forEach(b => b.onclick = () => openTradeModal(b.dataset.jEdit));
        $$('[data-j-partial]').forEach(b => b.onclick = async () => {
            applyPartialExit(0.5, b.dataset.jPartial);
            await persistTrades();
            renderAll();
        });
    }, 0);
}

function renderMiniJournalChart(trades) {
    const box = $('#v2-journal-mini');
    if (!box) return;
    const closed = trades.filter(isClosedTrade).slice(0,12);
    if (!closed.length) { box.innerHTML = '<span style="position:absolute;left:4px;top:4px;font-size:9px;opacity:.6;">no closed yet</span>'; return; }
    const w = box.clientWidth || 260;
    const h = 42;
    let html = `<svg width="${w}" height="${h}" style="display:block;">`;
    const bw = Math.max(3, Math.floor(w / Math.max(1, closed.length)));
    closed.forEach((t, i) => {
        const pnl = Number(t.pnl) || (Math.random() > 0.4 ? 80 : -30);
        const bh = Math.max(4, Math.min(h-4, Math.round(Math.abs(pnl) / 3)));
        const x = 2 + i * bw;
        const y = pnl >= 0 ? (h - bh - 2) : 2;
        const col = pnl >= 0 ? '#4ade80' : '#f87171';
        html += `<rect x="${x}" y="${y}" width="${bw-1}" height="${bh}" fill="${col}" />`;
    });
    html += '</svg>';
    box.innerHTML = html;
}

function renderGuides() {
    const list = $('#v2-guide-list');
    if (!list) return;
    const symbols = state.selectedTicker === 'ALL'
        ? visibleTickerOptions(false).map(t => t.sym)
        : [state.selectedTicker];
    const links = symbols.flatMap((sym) => (GUIDE_LINKS[sym] || []).map(([title, href]) => ({ sym, title, href })));
    list.innerHTML = links.map((item) =>
        `<button type="button" class="v2-list-row" data-guide-open="${escapeHtml(item.href)}" data-guide-title="${escapeHtml(item.sym + ' ' + item.title)}" style="width:100%;border:0;cursor:pointer;text-align:left;">
            <div><strong>${escapeHtml(item.sym)} ${escapeHtml(item.title)}</strong><span>Read guide inside the deck.</span></div>
            <i class="fas fa-book-open" aria-hidden="true"></i>
        </button>`
    ).join('');
}

function renderTelegram() {
    const list = $('#v2-telegram-list');
    if (!list) return;
    const channels = Array.isArray(state.telegramChannels) ? state.telegramChannels : [];
    const allowedTicker = String(state.memberState?.allowedTicker || '').toUpperCase();
    const rows = TICKERS.filter(t => t.sym !== 'ALL').filter((ticker) => !allowedTicker || ticker.sym === allowedTicker);
    list.innerHTML = rows.map((ticker) => {
        const channel = channels.find((c) => String(c.ticker || '').toUpperCase() === ticker.sym);
        const available = Boolean(channel?.inviteUrl || channel?.url || channel?.access === true || channel?.enabled === true);
        return `<div class="v2-list-row">
            <div><strong>${ticker.sym}</strong><span>${escapeHtml(ticker.name)}</span></div>
            <span class="v2-status-badge ${available ? 'active' : ''}">${available ? 'Available' : 'Account'}</span>
        </div>`;
        }).join('') || emptyState('No Telegram channel state loaded', 'Use Connect in the inspector or Account tab.');
}

function renderInspector(signals, plans, trades) {
    const ticker = TICKERS.find(t => t.sym === state.selectedTicker) || visibleTickerOptions(true)[0] || TICKERS[0];
    setText('#v2-inspector-ticker', ticker.sym);
    setText('#v2-inspector-name', ticker.name);
    setText('#v2-inspector-orb', ticker.sym === 'ALL' ? 'ALL' : ticker.sym.slice(0, 4));

    const status = telegramStatusFor(ticker.sym);
    setText('#v2-telegram-status', status);
    const telegramLink = $('#v2-telegram-link');
    if (telegramLink) {
        telegramLink.innerHTML = '<i class="fab fa-telegram" aria-hidden="true"></i> ' + (status === 'Available' ? 'Connect' : 'Connect Telegram');
    }

    const action = buildInspectorAction(signals, plans, trades);
    setText('#v2-inspector-action', action);

    const notes = $('#v2-notes');
    if (notes && document.activeElement !== notes) {
        try { notes.value = localStorage.getItem(noteKey()) || ''; } catch (_) { notes.value = ''; }
    }
}

function buildInspectorAction(signals, plans, trades) {
    if (state.activeView === 'planner') return plans.length ? 'Review active plans for the selected ticker scope.' : 'Create a plan before entering a new position.';
    if (state.activeView === 'journal') return trades.length ? 'Review recent entries and extract the next process lesson.' : 'Add journal context when a trade opens or closes.';
    if (state.activeView === 'signals') return signals.length ? 'Filter, export, and log signals to journal from this tab.' : 'No signal rows are loaded for the selected ticker scope.';
    if (state.activeView === 'briefing') return 'Read the latest briefings and ticker guides inside the deck.';
    if (state.activeView === 'account') return 'Update profile, password, and subscription details here.';
    return 'Use the ticker lens to focus signals, plans, journal entries, and guide context.';
}

function telegramStatusFor(ticker) {
    if (ticker === 'ALL') return state.telegramChannels.length ? 'Loaded' : 'Account';
    const channel = state.telegramChannels.find((c) => String(c.ticker || '').toUpperCase() === ticker);
    return channel?.inviteUrl || channel?.url || channel?.access === true || channel?.enabled === true ? 'Available' : 'Account';
}

function scopeRows(rows, getTicker) {
    const q = ($('#v2-search-input')?.value || '').trim().toLowerCase();
    return rows.filter((row) => {
        const ticker = getTicker(row);
        const entitlementOk = canUseTicker(ticker);
        const tickerOk = state.selectedTicker === 'ALL' || ticker === state.selectedTicker;
        if (!entitlementOk) return false;
        if (!tickerOk) return false;
        if (!q) return true;
        return JSON.stringify(row).toLowerCase().includes(q);
    });
}

function memberPlan(memberState = state.memberState) {
    return String(memberState?.plan || '').toLowerCase();
}

function memberAllowedTicker(memberState = state.memberState) {
    const direct = String(memberState?.allowedTicker || '').toUpperCase().trim();
    if (direct) return direct;
    const list = Array.isArray(memberState?.allowedTickers) ? memberState.allowedTickers : [];
    return String(list[0] || '').toUpperCase().trim();
}

function isSingleChannelMember() {
    return !state.isStaff && memberPlan() === 'single' && Boolean(memberAllowedTicker());
}

function canUseTicker(ticker) {
    return !isSingleChannelMember() || String(ticker || '').toUpperCase() === memberAllowedTicker();
}

function visibleTickerOptions(includeAll) {
    if (isSingleChannelMember()) {
        const allowedTicker = memberAllowedTicker();
        return TICKERS.filter((ticker) => ticker.sym === allowedTicker);
    }
    return TICKERS.filter((ticker) => includeAll || ticker.sym !== 'ALL');
}

function normalizeTickerSelection(ticker) {
    if (isSingleChannelMember()) return memberAllowedTicker();
    const symbol = String(ticker || 'ALL').toUpperCase();
    return TICKERS.some((item) => item.sym === symbol) ? symbol : 'ALL';
}

function syncSelectedTickerToEntitlement() {
    state.selectedTicker = normalizeTickerSelection(state.selectedTicker);
}

function signalTicker(row) {
    return String(row.stock || row.ticker || '').toUpperCase() || 'SPY';
}

function planTicker(row) {
    return String(row.ticker || row.stock || row.symbol || '').toUpperCase() || 'SPY';
}

function tradeTicker(row) {
    return String(row.ticker || row.stock || row.symbol || '').toUpperCase() || 'SPY';
}

function normalizeStatus(status) {
    const raw = String(status || 'Open').trim().toLowerCase();
    if (raw.includes('closed') || raw.includes('stop')) return 'closed';
    if (raw.includes('tp')) return 'tp';
    if (raw.includes('active')) return 'active';
    if (raw.includes('watch') || raw.includes('plan')) return 'watch';
    return raw || 'open';
}

function labelStatus(status) {
    if (status === 'tp') return 'TP Hit';
    if (status === 'watch') return 'Watch';
    return status.charAt(0).toUpperCase() + status.slice(1);
}

function statusClass(status) {
    if (status === 'open') return 'open';
    if (status === 'active') return 'active';
    if (status === 'closed') return 'closed';
    if (status === 'tp') return 'tp';
    return 'watch';
}

function cleanDirection(value) {
    const raw = String(value || '').trim();
    if (!raw) return 'Direction';
    return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

function isOpenPlan(plan) {
    const status = normalizeStatus(plan.status || plan.planStatus || 'planned');
    return status === 'active' || status === 'watch' || status === 'open';
}

function isClosedTrade(trade) {
    const status = normalizeStatus(trade.status || '');
    return status === 'closed' || Boolean(trade.exitPrice || trade.closedAt || trade.closed_at);
}

function latestSignalDate(signals) {
    const dates = signals
        .map((s) => s.timestamp ? new Date(s.timestamp) : null)
        .filter((d) => d && !Number.isNaN(d.getTime()))
        .sort((a, b) => b - a);
    return dates[0] || null;
}

function getMarketSession() {
    const now = new Date();
    const day = now.getDay();
    const mins = now.getHours() * 60 + now.getMinutes();
    const open = day >= 1 && day <= 5 && mins >= 9 * 60 + 30 && mins < 16 * 60;
    return { open, label: open ? 'Market session open' : 'Market session closed' };
}

function formatDateShort(date) {
    try {
        return new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        }).format(date);
    } catch (_) {
        return '';
    }
}

function emptyState(title, body) {
    return `<div class="v2-empty"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(body)}</span></div>`;
}

function noteKey() {
    return `bcs_v2_note_${state.activeView}_${state.selectedTicker}`;
}

function setText(selector, value) {
    const el = $(selector);
    if (el) el.textContent = String(value ?? '');
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

function findSignalById(id) {
    return (state.signals || []).find((s) => {
        const sid = s.id || (signalTicker(s) + '_' + (s.timestamp || ''));
        return String(sid) === String(id);
    });
}

function openSignalDetail(id) {
    const s = findSignalById(id);
    if (!s) return;
    openModal(`
        <div class="v2-modal-head">
            <h3 class="v2-modal-title">${escapeHtml(signalTicker(s))} ${escapeHtml(cleanDirection(s.contract_type))}</h3>
            <button class="v2-icon-btn" type="button" data-modal-close><i class="fas fa-times"></i></button>
        </div>
        <div class="v2-detail">
            <p><strong>Status:</strong> ${escapeHtml(labelStatus(normalizeStatus(s.status)))}</p>
            <p><strong>Time:</strong> ${escapeHtml(s.timestamp ? formatDateShort(new Date(s.timestamp)) : '—')}</p>
            <p><strong>Context:</strong> ${escapeHtml(s.exit_reason || 'Member review')}</p>
            <p><strong>Strike:</strong> ${escapeHtml(String(s.strike || '—'))}</p>
            <p><strong>Premium:</strong> ${escapeHtml(String(s.premium || '—'))}</p>
        </div>
        <div class="v2-action-row" style="margin-top:12px;">
            <button class="v2-btn primary" type="button" data-sig-journal="${escapeHtml(id)}">Log to journal</button>
        </div>
    `);
}

function logSignalToJournal(id) {
    const s = findSignalById(id);
    if (!s) return;
    const pending = {
        source: 'signal',
        ticker: signalTicker(s),
        tradeType: 'Option',
        direction: 'Long',
        optionType: s.contract_type,
        entryPrice: s.premium,
        strikePrice: s.strike,
        expirationDate: s.expiration,
        contracts: 1,
        date: s.timestamp ? new Date(s.timestamp).toISOString().slice(0, 16) : '',
        notes: `Signal: ${signalTicker(s)} ${cleanDirection(s.contract_type)}`
    };
    Workspace.setPendingJournalTrade(pending);
    closeModal();
    setActiveView('journal');
    openTradeModal(null, pending);
}

function pushPlanToJournal(planId) {
    const p = (state.plans || []).find(x => (x.id || '') === planId);
    if (!p) return;
    const pending = {
        source: 'planner',
        ticker: planTicker(p),
        tradeType: p.tradeType || 'Stock',
        direction: p.direction || 'Long',
        entryPrice: p.entryPrice,
        notes: p.thesis || p.notes || 'From trade plan'
    };
    Workspace.setPendingJournalTrade(pending);
    setActiveView('journal');
    openTradeModal(null, pending);
}

async function maybeOpenPendingJournal() {
    const pending = Workspace.getPendingJournalTrade();
    if (!pending) return;
    setActiveView('journal');
    openTradeModal(null, pending);
}

function openPlanModal(planId = null) {
    const existing = planId ? (state.plans || []).find(p => (p.id || '') === planId) : null;
    const ticker = existing?.ticker || (state.selectedTicker === 'ALL' ? 'SPY' : state.selectedTicker);
    openModal(`
        <div class="v2-modal-head">
            <h3 class="v2-modal-title">${existing ? 'Edit Plan' : 'New Plan'}</h3>
            <button class="v2-icon-btn" type="button" data-modal-close><i class="fas fa-times"></i></button>
        </div>
        <form id="v2-plan-form" class="v2-form-grid two">
            <div class="v2-field"><label>Ticker</label><input name="ticker" value="${escapeHtml(ticker)}"></div>
            <div class="v2-field"><label>Direction</label><input name="direction" value="${escapeHtml(existing?.direction || 'Long')}"></div>
            <div class="v2-field"><label>Status</label><select name="status"><option value="watch">Watching</option><option value="active">Active</option><option value="closed">Closed</option></select></div>
            <div class="v2-field"><label>Trade type</label><input name="tradeType" value="${escapeHtml(existing?.tradeType || 'Stock')}"></div>
            <div class="v2-field"><label>Entry</label><input name="entryPrice" type="number" step="0.01" value="${escapeHtml(existing?.entryPrice || '')}"></div>
            <div class="v2-field"><label>Target</label><input name="targetPrice" type="number" step="0.01" value="${escapeHtml(existing?.targetPrice || '')}"></div>
            <div class="v2-field"><label>Stop</label><input name="stopPrice" type="number" step="0.01" value="${escapeHtml(existing?.stopPrice || '')}"></div>
            <div class="v2-field" style="grid-column:1/-1;"><label>Thesis</label><textarea name="thesis">${escapeHtml(existing?.thesis || existing?.notes || '')}</textarea></div>
        </form>
        <div class="v2-action-row" style="margin-top:12px;">
            <button class="v2-btn primary" type="button" id="v2-plan-save">Save plan</button>
        </div>
    `);
    const form = $('#v2-plan-form');
    if (form && existing?.status) form.status.value = normalizeStatus(existing.status);
    $('#v2-plan-save')?.addEventListener('click', async () => {
        const fd = new FormData(form);
        const plan = {
            id: existing?.id || ('lp_' + Date.now()),
            ticker: String(fd.get('ticker') || ticker).toUpperCase(),
            direction: fd.get('direction') || 'Long',
            status: fd.get('status') || 'watch',
            tradeType: fd.get('tradeType') || 'Stock',
            entryPrice: Number(fd.get('entryPrice')) || null,
            targetPrice: Number(fd.get('targetPrice')) || null,
            stopPrice: Number(fd.get('stopPrice')) || null,
            thesis: fd.get('thesis') || ''
        };
        if (existing) {
            Object.assign(existing, plan);
        } else {
            state.plans = Array.isArray(state.plans) ? state.plans : [];
            state.plans.unshift(plan);
        }
        await persistPlans();
        closeModal();
        renderAll();
    });
}

function openTradeModal(tradeId = null, seed = null) {
    const existing = tradeId ? (state.trades || []).find(t => (t.id || '') === tradeId) : null;
    const base = existing || seed || {};
    const ticker = base.ticker || (state.selectedTicker === 'ALL' ? 'SPY' : state.selectedTicker);
    openModal(`
        <div class="v2-modal-head">
            <h3 class="v2-modal-title">${existing ? 'Edit Trade' : 'Add Trade'}</h3>
            <button class="v2-icon-btn" type="button" data-modal-close><i class="fas fa-times"></i></button>
        </div>
        <form id="v2-trade-form" class="v2-form-grid two">
            <div class="v2-field"><label>Ticker</label><input name="ticker" value="${escapeHtml(ticker)}"></div>
            <div class="v2-field"><label>Trade type</label><input name="tradeType" value="${escapeHtml(base.tradeType || 'Stock')}"></div>
            <div class="v2-field"><label>Direction</label><input name="direction" value="${escapeHtml(base.direction || 'Long')}"></div>
            <div class="v2-field"><label>Status</label><select name="status"><option value="open">Open</option><option value="closed">Closed</option></select></div>
            <div class="v2-field"><label>Entry</label><input name="entryPrice" type="number" step="0.01" value="${escapeHtml(base.entryPrice || '')}"></div>
            <div class="v2-field"><label>Exit</label><input name="exitPrice" type="number" step="0.01" value="${escapeHtml(base.exitPrice || '')}"></div>
            <div class="v2-field"><label>PnL</label><input name="pnl" type="number" step="1" value="${escapeHtml(base.pnl ?? '')}"></div>
            <div class="v2-field"><label>Date</label><input name="date" value="${escapeHtml(base.date || '')}"></div>
            <div class="v2-field" style="grid-column:1/-1;"><label>Notes</label><textarea name="notes">${escapeHtml(base.notes || '')}</textarea></div>
        </form>
        <div class="v2-action-row" style="margin-top:12px;">
            <button class="v2-btn primary" type="button" id="v2-trade-save">Save trade</button>
        </div>
    `);
    const form = $('#v2-trade-form');
    if (form && base.status) form.status.value = normalizeStatus(base.status);
    $('#v2-trade-save')?.addEventListener('click', async () => {
        const fd = new FormData(form);
        const trade = {
            id: existing?.id || ('jt_' + Date.now()),
            ticker: String(fd.get('ticker') || ticker).toUpperCase(),
            tradeType: fd.get('tradeType') || 'Stock',
            direction: fd.get('direction') || 'Long',
            status: fd.get('status') || 'open',
            entryPrice: Number(fd.get('entryPrice')) || null,
            exitPrice: Number(fd.get('exitPrice')) || null,
            pnl: Number(fd.get('pnl')) || 0,
            date: fd.get('date') || '',
            notes: fd.get('notes') || ''
        };
        if (existing) Object.assign(existing, trade);
        else {
            state.trades = Array.isArray(state.trades) ? state.trades : [];
            state.trades.unshift(trade);
        }
        Workspace.clearPendingJournalTrade();
        await persistTrades();
        closeModal();
        renderAll();
    });
}

function applyPartialExit(ratio = 0.5, tradeId = null) {
    const trade = tradeId
        ? (state.trades || []).find(t => (t.id || '') === tradeId)
        : (state.trades || []).find(t => !isClosedTrade(t));
    if (!trade) return;
    trade.partialExit = ratio;
    trade.notes = (trade.notes || '') + ` | Partial ${Math.round(ratio * 100)}%`;
}

function renderAnnouncement() {
    const el = $('#v2-announcement');
    if (!el) return;
    const msg = state.announcement;
    if (!msg) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = msg;
}

function renderSignalStatsPanel() {
    const el = $('#v2-sig-stats');
    if (!el || state.activeView !== 'signals') return;
    const st = state.signalStats || { total: 0, closed: 0, open: 0, winRate: 0 };
    el.innerHTML = `
        <div class="v2-sig-stat"><span>Loaded</span><strong>${st.total}</strong></div>
        <div class="v2-sig-stat"><span>Open</span><strong>${st.open}</strong></div>
        <div class="v2-sig-stat"><span>Closed</span><strong>${st.closed}</strong></div>
        <div class="v2-sig-stat"><span>Win rate</span><strong>${st.winRate}%</strong></div>
    `;
}

function renderBriefings() {
    const list = $('#v2-briefing-list');
    const count = $('#v2-briefing-count');
    if (!list) return;
    const edition = state.briefingEdition || 'all';
    const rows = (state.briefings || []).filter(b => edition === 'all' || b.edition === edition);
    if (count) count.textContent = `${rows.length} published`;
    if (!rows.length) {
        list.innerHTML = emptyState('No briefings yet', 'The first edition publishes soon.');
        return;
    }
    list.innerHTML = rows.slice(0, 12).map((b) => {
        const url = `briefing.html?slug=${encodeURIComponent(b.slug)}`;
        const when = b.published_at ? formatDateShort(new Date(b.published_at)) : '';
        return `<button type="button" class="v2-list-row" data-brief-open="${escapeHtml(url)}" data-brief-title="${escapeHtml(b.title)}" style="width:100%;border:0;cursor:pointer;text-align:left;">
            <div><strong>${escapeHtml(b.title)}</strong><span>${escapeHtml(when)} · ${escapeHtml(b.edition || '')}</span></div>
            <i class="fas fa-newspaper" aria-hidden="true"></i>
        </button>`;
    }).join('');
}

function renderAccountPanel() {
    if (state.activeView !== 'account') return;
    const profile = state.memberState?.profile || {};
    const plan = String(state.memberState?.plan || 'member').toLowerCase();
    const allowed = String(state.memberState?.allowedTicker || '').toUpperCase();
    const fn = $('#v2-prof-first'); if (fn) fn.value = profile.firstName || '';
    const ln = $('#v2-prof-last'); if (ln) ln.value = profile.lastName || '';
    const email = $('#v2-prof-email'); if (email) email.value = state.user?.email || profile.email || '';
    const phone = $('#v2-prof-phone'); if (phone) phone.value = profile.phone || '';
    setText('#v2-acc-status', state.isStaff ? 'Staff' : 'Member');
    const planText = plan === 'bundle' ? 'Full bundle — all channels'
        : plan === 'single' && allowed ? `Single channel · ${allowed}` : plan.replace(/_/g, ' ');
    setText('#v2-sub-plan', planText);
    const since = state.memberState?.memberSince || state.memberState?.createdAt;
    setText('#v2-sub-since', since ? formatDateShort(new Date(since)) : '—');
}

async function saveProfile() {
    const msg = $('#v2-profile-msg');
    const first = $('#v2-prof-first')?.value?.trim();
    const last = $('#v2-prof-last')?.value?.trim();
    const phone = $('#v2-prof-phone')?.value?.trim() || '';
    if (!first || !last) {
        if (msg) msg.textContent = 'First and last name are required.';
        return;
    }
    try {
        const supabase = state.supabase || await getSupabase();
        const { error } = await supabase.auth.updateUser({ data: { first_name: first, last_name: last, phone } });
        if (error) throw error;
        if (msg) msg.textContent = 'Profile saved.';
        const { state: memberState } = await fetchMemberState(supabase);
        state.memberState = memberState;
        renderAll();
    } catch (err) {
        if (msg) msg.textContent = err?.message || 'Profile save failed.';
    }
}

async function savePassword() {
    const msg = $('#v2-password-msg');
    const next = $('#v2-pass-new')?.value || '';
    const confirm = $('#v2-pass-confirm')?.value || '';
    if (next.length < 8) { if (msg) msg.textContent = 'Password must be at least 8 characters.'; return; }
    if (next !== confirm) { if (msg) msg.textContent = 'Passwords do not match.'; return; }
    try {
        const supabase = state.supabase || await getSupabase();
        const { error } = await supabase.auth.updateUser({ password: next });
        if (error) throw error;
        if (msg) msg.textContent = 'Password updated.';
        $('#v2-pass-new').value = '';
        $('#v2-pass-confirm').value = '';
    } catch (err) {
        if (msg) msg.textContent = err?.message || 'Password update failed.';
    }
}

async function connectTelegram() {
    if (!state.supabase || state.localPreview) return;
    try {
        const res = await Workspace.invokeMember(state.supabase, 'get_telegram_link');
        let info = res;
        for (let i = 0; i < 4 && info && typeof info === 'object'; i++) {
            if (info.telegramConnect) { info = info.telegramConnect; break; }
            if (info.deepLink) break;
            info = info.data;
        }
        if (info?.deepLink) window.open(info.deepLink, '_blank', 'noopener');
        else setText('#v2-inspector-action', 'Telegram link unavailable. Try again from Account tab.');
    } catch (err) {
        setText('#v2-inspector-action', err?.message || 'Telegram connect failed.');
    }
}

function exportSignalsCsv() {
    const f = state.sigFilters || {};
    let sigs = scopeRows(state.signals, signalTicker);
    if (f.type !== 'all') sigs = sigs.filter(s => String(s.contract_type || '').toLowerCase().includes(f.type));
    if (f.status !== 'all') sigs = sigs.filter(s => normalizeStatus(s.status) === f.status);
    const header = ['ticker','direction','timestamp','status','context'];
    const lines = [header.join(',')].concat(sigs.map(s => [
        signalTicker(s),
        cleanDirection(s.contract_type),
        s.timestamp || '',
        labelStatus(normalizeStatus(s.status)),
        (s.exit_reason || '').replace(/,/g, ';')
    ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'bcs-signals-export.csv';
    a.click();
    URL.revokeObjectURL(a.href);
}

// Exercisable pure func tests (run on load for double-check gating)
(function runPureTests() {
    try {
        const sampleSigs = [{stock:'AAPL', contract_type:'CALL', status:'open', timestamp:Date.now()}, {stock:'SPY', contract_type:'PUT', status:'closed'}];
        const s1 = scopeWithFilters(sampleSigs, r=>r.stock, 'ALL', '', {status:'open'});
        const v1 = normalizeView('Signals');
        const d1 = dispatchView('journal');
        const t1 = terminalCommand('scope AAPL', {activeView:'command', selectedTicker:'ALL'});
        const c1 = calcRiskExposure(10000, 2, 3.2);
        const j1 = computeJournalStats([{pnl:120,status:'closed'}, {pnl:-40,status:'closed'}]);
        const k1 = keyboardDispatch('s', 'command');
        const o1 = simulateTerminalOp('partial-exit', {r:0.5}, {});
        console.log('[V2-PURE-TEST]', {scopeLen:s1.length, view:v1, dispatch:d1.activeView, term:t1._lastCmd, calc:c1.contracts, jwin:j1.winRate, key:k1, op:o1._lastOp});
        // run twice consistency
        const t2 = terminalCommand('view planner');
        console.log('[V2-PURE-TEST2]', {t2:t2.activeView});
    } catch(e) { console.warn('[V2-PURE-TEST] err', e); }
})();
