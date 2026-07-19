/**
 * Sector Rotation Flow — page wiring: auth gate, Supabase reads, polling.
 * Belongs to sector-flow.html only.
 */
import { getSupabase } from '/src/lib/supabase-browser.js';
import {
    checkPageMaintenance,
    redirectToAccountIssue,
    redirectToInactiveAccount,
    fetchMemberState,
    evaluateMemberStateAccess,
    isStaffUser, redirectToLogin } from '/assets/js/supabase-auth-check.js';
import * as core from '/assets/js/pages/sector-flow-core.mjs';
import * as render from '/assets/js/pages/sector-flow-render.mjs';

let supabase = null;

const state = {
    timeframe: core.DEFAULT_TIMEFRAME,
    seq: 0,
    abort: null,
    rows: [],
    edges: [],
    capturedAtMs: null,
    partial: false,
    overlay: { title: 'Loading sector data…' },
    selectedEtf: null,
    pollTimer: null,
    statusTimer: null,
    reducedMotion: false,
    enterNext: false,
    detailAnimNext: false,
    lastBlippedCapture: null,
};

const els = {};

function grabElements() {
    els.chip = document.getElementById('sf-market-chip');
    els.updated = document.getElementById('sf-updated');
    els.note = document.getElementById('sf-state-note');
    els.map = document.getElementById('sf-map');
    els.mapWrap = document.getElementById('sf-map-wrap');
    els.tooltip = document.getElementById('sf-tooltip');
    els.overlay = document.getElementById('sf-overlay');
    els.inflows = document.getElementById('sf-inflows');
    els.outflows = document.getElementById('sf-outflows');
    els.detail = document.getElementById('sf-detail');
    els.mobileDetail = document.getElementById('sf-mobile-detail');
    els.rankList = document.getElementById('sf-rank-list');
    els.mobileEdges = document.getElementById('sf-mobile-edges');
    els.tfButtons = Array.from(document.querySelectorAll('.sf-tf-btn'));
}

/* ── Painting ────────────────────────────────────────────────────── */

function timeframeLabel() {
    const tf = core.TIMEFRAMES.find((t) => t.id === state.timeframe);
    return tf ? tf.description : state.timeframe;
}

function currentDataState(nowMs) {
    if (!state.capturedAtMs) return 'closed';
    return core.computeDataState({
        capturedAtMs: state.capturedAtMs,
        nowMs,
        marketOpen: core.isMarketOpenAt(new Date(nowMs)),
    });
}

function paintStatus() {
    const nowMs = Date.now();
    render.renderStatus(
        { chip: els.chip, updated: els.updated, note: els.note },
        {
            dataState: state.capturedAtMs ? currentDataState(nowMs) : 'closed',
            capturedAtMs: state.capturedAtMs,
            nowMs,
            partial: state.partial,
        }
    );
    if (state.capturedAtMs && state.lastBlippedCapture !== null
        && state.capturedAtMs !== state.lastBlippedCapture) {
        els.updated.classList.remove('sf-updated-blip');
        void els.updated.offsetWidth;
        els.updated.classList.add('sf-updated-blip');
    }
    if (state.capturedAtMs) state.lastBlippedCapture = state.capturedAtMs;
}

function paint() {
    const nowMs = Date.now();
    const dataState = state.capturedAtMs ? currentDataState(nowMs) : 'closed';

    render.renderOverlay(els.overlay, state.overlay);
    if (state.rows.length) {
        paintStatus();
        const animate = core.shouldAnimate({ dataState, reducedMotion: state.reducedMotion });
        const enter = state.enterNext && !state.reducedMotion;
        state.enterNext = false;
        render.renderMap(els.map, render.createTooltip(els.tooltip, els.mapWrap), {
            rows: state.rows,
            edges: state.edges,
            selectedEtf: state.selectedEtf,
            animate,
            onSelect: selectSector,
            enter,
        });
        render.renderFlowLists(els.inflows, els.outflows, state.rows, selectSector, enter);
        render.renderRankList(els.rankList, state.rows, state.selectedEtf, selectSector, enter);
        render.renderMobileEdges(els.mobileEdges, state.edges, enter);
        paintDetail();
    } else {
        els.chip.dataset.state = 'closed';
        els.chip.textContent = '—';
        els.updated.textContent = '';
        els.note.textContent = '';
    }
}

function paintDetail() {
    const row = state.rows.find((r) => r.etf === state.selectedEtf) || null;
    const animate = state.detailAnimNext && !state.reducedMotion;
    state.detailAnimNext = false;
    render.renderDetail(els.detail, row, timeframeLabel(), animate);
    render.renderDetail(els.mobileDetail, row, timeframeLabel(), animate);
}

function selectSector(etf) {
    state.selectedEtf = state.selectedEtf === etf ? null : etf;
    state.detailAnimNext = true;
    paint();
}

/* ── Data loading ────────────────────────────────────────────────── */

function isMissingTableError(error) {
    return error && (error.code === '42P01' || /does not exist/i.test(String(error.message || '')));
}

function applyResult(seq, patch) {
    if (seq !== state.seq) return false;
    Object.assign(state, patch);
    if (state.selectedEtf && !state.rows.some((r) => r.etf === state.selectedEtf)) {
        state.selectedEtf = null;
    }
    paint();
    return true;
}

async function loadTimeframe({ showLoading = false } = {}) {
    const tf = state.timeframe;
    const seq = ++state.seq;
    if (state.abort) state.abort.abort();
    const controller = new AbortController();
    state.abort = controller;

    if (showLoading) {
        applyResult(seq, { overlay: { title: 'Loading sector data…' } });
    }

    try {
        const latest = await supabase
            .from('sector_flow_snapshots')
            .select('captured_at')
            .eq('timeframe', tf)
            .order('captured_at', { ascending: false })
            .limit(1)
            .abortSignal(controller.signal);
        if (latest.error) throw latest.error;
        if (seq !== state.seq) return;

        if (!latest.data || !latest.data.length) {
            applyResult(seq, {
                rows: [], edges: [], capturedAtMs: null, partial: false,
                overlay: {
                    title: 'No sector snapshots yet',
                    message: 'The rotation engine has not published data for this timeframe. Check back during market hours.',
                },
            });
            return;
        }

        const capturedAt = latest.data[0].captured_at;
        const [snap, edg] = await Promise.all([
            supabase.from('sector_flow_snapshots').select('*')
                .eq('timeframe', tf).eq('captured_at', capturedAt)
                .abortSignal(controller.signal),
            supabase.from('sector_flow_edges').select('*')
                .eq('timeframe', tf).eq('captured_at', capturedAt)
                .abortSignal(controller.signal),
        ]);
        if (seq !== state.seq) return;
        if (snap.error) throw snap.error;
        if (edg.error) throw edg.error;

        const check = core.validateSnapshotRows(snap.data, tf);
        if (!check.ok) {
            applyResult(seq, {
                rows: [], edges: [], capturedAtMs: null, partial: false,
                overlay: {
                    title: 'Snapshot failed validation',
                    message: `The latest capture was rejected (${check.reason}). Nothing is shown rather than showing inconsistent data.`,
                },
            });
            return;
        }

        if (showLoading) state.enterNext = true;
        applyResult(seq, {
            rows: snap.data,
            edges: core.validateEdgeRows(edg.data || [], check.capturedAt),
            capturedAtMs: new Date(check.capturedAt).getTime(),
            partial: check.partial,
            overlay: null,
        });
    } catch (error) {
        if (seq !== state.seq || controller.signal.aborted) return;
        console.error('[sector-flow] load error', error);
        applyResult(seq, {
            rows: [], edges: [], capturedAtMs: null, partial: false,
            overlay: isMissingTableError(error)
                ? {
                    title: 'Sector flow is not provisioned yet',
                    message: 'The Supabase tables for this tool have not been created. This is a setup step, not an outage.',
                }
                : {
                    title: 'Unable to load sector data',
                    message: 'Supabase request failed. The view will retry automatically on the next refresh.',
                },
        });
    }
}

/* ── Polling (visibility-aware) ──────────────────────────────────── */

function startPolling() {
    stopPolling();
    state.pollTimer = setInterval(() => {
        if (!document.hidden) loadTimeframe();
    }, core.POLL_INTERVAL_MS);
    state.statusTimer = setInterval(() => {
        if (!document.hidden && state.rows.length) paintStatus();
    }, 30 * 1000);
}

function stopPolling() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    if (state.statusTimer) clearInterval(state.statusTimer);
    state.pollTimer = null;
    state.statusTimer = null;
}

function wireVisibility() {
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            stopPolling();
            if (els.map) els.map.classList.remove('sf-edges-animated');
        } else {
            loadTimeframe();
            startPolling();
        }
    });
}

/* ── Controls ────────────────────────────────────────────────────── */

function wireTimeframeButtons() {
    els.tfButtons.forEach((button) => {
        button.addEventListener('click', () => {
            const tf = button.dataset.tf;
            if (!tf || tf === state.timeframe) return;
            state.timeframe = tf;
            els.tfButtons.forEach((b) => {
                b.classList.toggle('sf-tf-active', b === button);
                b.setAttribute('aria-pressed', b === button ? 'true' : 'false');
            });
            loadTimeframe({ showLoading: true });
        });
    });
}

function wireReducedMotion() {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    state.reducedMotion = media.matches;
    const onChange = () => {
        state.reducedMotion = media.matches;
        paint();
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
}

/* ── Init (same gate sequence as the other member app pages) ─────── */

async function initSectorFlow() {
    grabElements();
    supabase = await getSupabase();

    const { data: sess } = await supabase.auth.getSession();
    const user = sess?.session?.user;
    if (!user) {
        redirectToLogin('login.html');
        return;
    }

    try {
        let staff = false;
        try {
            staff = await isStaffUser(supabase);
        } catch (_) {}

        if (!staff && user.user_metadata?.is_demo !== true) {
            let memberState;
            try {
                const res = await fetchMemberState(supabase);
                memberState = res.state;
            } catch (err) {
                console.error('[sector-flow] member state fetch error', err);
                redirectToLogin('login.html');
                return;
            }

            const access = evaluateMemberStateAccess(memberState, { requireSetup: true });
            if (access.status === 'setup_incomplete' || access.status === 'pending_channel_selection') {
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
            if (access.status === 'missing_profile' || access.status === 'account_issue') {
                await redirectToAccountIssue('login.html');
                return;
            }
        }

        if (await checkPageMaintenance('sector-flow', 'maintenance.html', staff)) return;

        document.documentElement.classList.remove('bcs-auth-pending');

        wireTimeframeButtons();
        wireReducedMotion();
        wireVisibility();
        paint();
        await loadTimeframe({ showLoading: true });
        startPolling();
    } catch (e) {
        document.documentElement.classList.remove('bcs-auth-pending');
        console.error('[sector-flow] init error', e);
        render.renderOverlay(els.overlay, {
            title: 'Unable to initialize',
            message: 'Something went wrong while starting the page. Reload to try again.',
        });
    }
}

initSectorFlow();
