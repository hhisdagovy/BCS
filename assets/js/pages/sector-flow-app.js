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
import * as core from '/assets/js/pages/sector-flow-core.mjs?v=20260801-v2-spacing';
import * as render from '/assets/js/pages/sector-flow-render.mjs?v=20260801-v2-spacing';
import { loadingGate, loadingMarkup, loadingError } from '/assets/js/member-loading.mjs';
import { holdRegion, skeletonRows } from '/assets/js/member-loading-region.mjs';

let supabase = null;

const state = {
    timeframe: core.DEFAULT_TIMEFRAME,
    seq: 0,
    abort: null,
    rows: [],
    edges: [],
    capturedAtMs: null,
    partial: false,
    overlay: null,
    selectedEtf: null,
    pollTimer: null,
    statusTimer: null,
    reducedMotion: false,
    enterNext: false,
    detailAnimNext: false,
    lastBlippedCapture: null,
    constituents: null,
    flowFilter: 'top3',
    compareMode: 'relative',
    rankSort: 'pressure',
};

// Flask backend on Railway. Same base the econ widgets use.
const FLASK_BASE = 'https://api.bluechipsignals.online';

const atlas = {
    view: core.DEFAULT_ATLAS_VIEW,
    range: core.DEFAULT_ATLAS_RANGE,
    seq: 0,
    abort: null,
    tape: null,
    regime: [],
    matrix: null,
    marks: [],
    summary: null,
    signals: [],
    showSignals: true,
    selectedEtf: null,
    agreement: null,
    agreementFor: null,
    agreementSeq: 0,
    overlay: null,
    loadedKey: null,
    enterNext: true,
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
    els.constituents = document.getElementById('sf-constituents');
    els.rankList = document.getElementById('sf-rank-list');
    els.mobileEdges = document.getElementById('sf-mobile-edges');
    els.snapshotSummary = document.getElementById('sf-snapshot-summary');
    els.flowFilter = document.getElementById('sf-flow-filter');
    els.rankSort = document.getElementById('sf-rank-sort');
    els.compareControl = document.getElementById('sf-compare-control');
    els.compareButtons = Array.from(document.querySelectorAll('.sf-tf-btn[data-compare]'));
    els.tfButtons = Array.from(document.querySelectorAll('.sf-tf-btn[data-tf]'));

    els.liveView = document.getElementById('sf-live-view');
    els.atlas = document.getElementById('sf-atlas');
    els.viewButtons = Array.from(document.querySelectorAll('.sf-tf-btn[data-view]'));
    els.rangeButtons = Array.from(document.querySelectorAll('.sf-tf-btn[data-range]'));
    els.showSignals = document.getElementById('sf-show-signals');
    els.atlasSummary = document.getElementById('sf-atlas-summary');
    els.tape = document.getElementById('sf-tape');
    els.tapeWrap = document.getElementById('sf-tape-wrap');
    els.atlasTooltip = document.getElementById('sf-atlas-tooltip');
    els.atlasOverlay = document.getElementById('sf-atlas-overlay');
    els.tapeLegend = document.getElementById('sf-tape-legend');
    els.atlasTable = document.getElementById('sf-atlas-table');
    els.matrix = document.getElementById('sf-matrix');
    els.matrixWrap = document.getElementById('sf-matrix-wrap');
    els.matrixTooltip = document.getElementById('sf-matrix-tooltip');
    els.matrixLegend = document.getElementById('sf-matrix-legend');
    els.pairList = document.getElementById('sf-pair-list');
    els.tfStrip = document.getElementById('sf-tf-strip');
    els.tfWrap = document.getElementById('sf-tf-wrap');
    els.tfTooltip = document.getElementById('sf-tf-tooltip');
    els.tfNote = document.getElementById('sf-tf-note');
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
            flowFilter: state.flowFilter,
            compareMode: state.compareMode,
        });
        render.renderSnapshotSummary(els.snapshotSummary, state.rows, state.edges);
        render.renderFlowLists(els.inflows, els.outflows, state.rows, selectSector, enter, {
            sort: state.rankSort,
            selectedEtf: state.selectedEtf,
        });
        render.renderRankList(els.rankList, state.rows, state.selectedEtf, selectSector, enter);
        render.renderMobileEdges(els.mobileEdges, state.edges, enter);
        paintDetail();
    } else {
        render.renderSnapshotSummary(els.snapshotSummary, [], []);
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
    render.renderDetail(els.detail, row, timeframeLabel(), animate, {
        edges: state.edges,
        onInspectHistory: inspectHistory,
    });
    paintConstituents(row);
}

function paintConstituents(row) {
    const etf = row ? row.etf : null;
    render.renderConstituents(els.constituents, state.constituents, etf);
    if (etf) loadConstituents(etf);
}

/**
 * Top holdings for one sector, from the Flask backend.
 *
 * Fetched per selected sector: six quotes server-side, about a second, and the
 * backend caches them so the second visit to a sector is free. Results merge
 * into one payload so switching back to a sector paints instantly from what we
 * already have. Failures are silent by design: the atlas is the page, this is
 * context on top of it, and a dead backend must not degrade the detail panel.
 */
const constituentRequests = new Set();

async function loadConstituents(etf) {
    if (!etf || constituentRequests.has(etf)) return;
    // Already priced this sector; nothing to re-fetch until the page reloads.
    const known = state.constituents && state.constituents.sectors
        ? state.constituents.sectors[etf]
        : null;
    if (known && known.holdings.some((h) => h.contribution_pp != null)) return;

    constituentRequests.add(etf);
    // About a second on a first visit to a sector, cached after. The
    // detail above is real, so only this strip waits, and a miss clears
    // it silently, which was always the deal for this context.
    const gate = loadingGate(() => {
        if (state.selectedEtf === etf && !els.constituents.childElementCount) {
            els.constituents.innerHTML = skeletonRows(3, 'Loading sector holdings');
        }
    });
    try {
        const response = await fetch(
            `${FLASK_BASE}/api/sector/constituents?etf=${encodeURIComponent(etf)}`,
            { cache: 'no-store' }
        );
        if (!response.ok) return;
        const payload = await response.json();
        if (!payload || !payload.sectors) return;
        if (payload.reason && payload.reason !== 'ok') {
            // Surfaced once per sector, so a misconfigured backend is findable
            // from the console instead of looking like an empty panel.
            console.warn(`Sector constituents (${etf}): ${payload.reason}`);
        }
        state.constituents = {
            ...payload,
            sectors: { ...(state.constituents?.sectors || {}), ...payload.sectors },
        };
        const row = state.rows.find((r) => r.etf === state.selectedEtf) || null;
        if (row) {
            render.renderConstituents(els.constituents, state.constituents, row.etf);
        }
    } catch (error) {
        console.warn('Sector constituents:', error?.message || error);
    } finally {
        constituentRequests.delete(etf);
        await gate.done();
        // A successful read already painted over the skeleton. Anything
        // still wearing it didn't land, so it goes away rather than
        // promising holdings forever.
        els.constituents.querySelector(':scope > .bcs-load')?.remove();
    }
}

function selectSector(etf) {
    state.selectedEtf = etf;
    state.detailAnimNext = true;
    paint();
}

function inspectHistory(etf) {
    atlas.selectedEtf = etf;
    atlas.agreement = null;
    atlas.agreementFor = null;
    setView('atlas');
}

/* ── Waiting ─────────────────────────────────────────────────────── */

// The desk holds the whole panel for the first mount. These holds are
// for what happens after: a timeframe switch, an atlas window. The old
// code put a sentence over the map and left the previous timeframe's
// rankings and detail sitting underneath it, labelled as the new one.
// A switch is new data, so the region waits as a skeleton. A poll is
// the same data again, so it never touches these and a failed poll
// leaves the last good capture exactly where it was.
let liveHold = null;
let atlasHold = null;

function holdLive() {
    if (liveHold) { liveHold.again(); return; }
    liveHold = holdRegion([els.liveView],
        loadingMarkup('chart', { note: 'Sector rotation' }) + loadingMarkup('rows'));
}
async function releaseLive() {
    const hold = liveHold;
    liveHold = null;
    await hold?.release();
}
function holdAtlas() {
    if (atlasHold) { atlasHold.again(); return; }
    // The window bar stays, because it's how a member changes their mind
    // mid-load. Everything it controls waits together.
    atlasHold = holdRegion(
        [...els.atlas.children].filter(el => !el.classList.contains('sf-atlas-bar')),
        loadingMarkup('chart', { note: 'Rotation history' }) + loadingMarkup('rows'));
}
async function releaseAtlas() {
    const hold = atlasHold;
    atlasHold = null;
    await hold?.release();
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
    if (!state.selectedEtf && state.rows.length) {
        state.selectedEtf = core.topInflows(state.rows, 1)[0]?.etf
            || core.sortedByHeat(state.rows)[0].etf;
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

    if (showLoading) holdLive();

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
            await releaseLive();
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
            await releaseLive();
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
        await releaseLive();
    } catch (error) {
        if (seq !== state.seq || controller.signal.aborted) return;
        console.error('[sector-flow] load error', error);
        // A poll that misses is not news while a capture is on screen.
        // The timestamp already says how old the data is.
        if (!showLoading && state.rows.length) return;
        applyResult(seq, { rows: [], edges: [], capturedAtMs: null, partial: false, overlay: null });
        if (!liveHold) holdLive();
        await liveHold.fail(isMissingTableError(error)
            ? loadingError('Sector flow is not provisioned yet.', {
                detail: 'This is a setup step, not an outage.',
            })
            : loadingError('Sector data could not load.', {
                detail: 'The view also retries on its own refresh.',
                retry: 'Try again',
            }), () => { void loadTimeframe({ showLoading: true }); });
    }
}

/* ── Rotation Atlas ──────────────────────────────────────────────── */

const ATLAS_PAGE_SIZE = 1000;
const ATLAS_MAX_PAGES = 12;
const ATLAS_POLL_INTERVAL_MS = 3 * 60 * 1000;

/**
 * Reads every row for a filtered query, page by page.
 *
 * PostgREST caps a single response, so a five-day window (about 4,200 rows)
 * would silently truncate on one request and draw a tape that is missing its
 * oldest columns. Paging keeps the window honest; the page cap stops a
 * runaway if a range is ever widened past what the browser should pull.
 *
 * Every caller must supply a total ordering. Postgres does not promise a
 * stable row order without ORDER BY, so paging an unordered query can repeat
 * rows on one page and drop them from another — which shows up as a tape with
 * duplicated or missing columns rather than as an error.
 */
async function fetchAllRows(build, signal) {
    const rows = [];
    for (let page = 0; page < ATLAS_MAX_PAGES; page += 1) {
        const from = page * ATLAS_PAGE_SIZE;
        const result = await build()
            .range(from, from + ATLAS_PAGE_SIZE - 1)
            .abortSignal(signal);
        if (result.error) throw result.error;
        const batch = result.data || [];
        rows.push(...batch);
        if (batch.length < ATLAS_PAGE_SIZE) return { rows, truncated: false };
    }
    return { rows, truncated: true };
}

const SNAPSHOT_COLUMNS = 'captured_at,market_date,timeframe,etf,sector_name,heat_score,confidence,relative_return_pct,data_status';
const DAILY_COLUMNS = 'market_date,timeframe,etf,sector_name,close_heat,avg_heat,min_heat,max_heat,open_heat,avg_confidence,close_relative_return_pct,captures';

function atlasKey() {
    return `${atlas.view}:${atlas.range}:${state.timeframe}`;
}

function setAtlasOverlay(patch) {
    atlas.overlay = patch;
    render.renderOverlay(els.atlasOverlay, patch);
}

function paintAtlas() {
    if (atlas.view !== 'atlas') return;
    render.renderOverlay(els.atlasOverlay, atlas.overlay);
    if (!atlas.tape || !atlas.tape.captureCount) {
        render.renderAtlasSummary(els.atlasSummary, null, core.atlasRange(atlas.range).label);
        return;
    }

    const granularity = atlas.tape.granularity;
    render.renderAtlasSummary(els.atlasSummary, atlas.summary, core.atlasRange(atlas.range).label);
    render.renderHeatTape(els.tape, render.createTooltip(els.atlasTooltip, els.tapeWrap), {
        tape: atlas.tape,
        regime: atlas.regime,
        marks: atlas.showSignals ? atlas.marks : [],
        selectedEtf: atlas.selectedEtf,
        onSelect: selectAtlasSector,
    });
    render.renderHeatLegend(els.tapeLegend);
    render.renderAtlasTable(els.atlasTable, atlas.tape);
    render.renderEdgeMatrix(els.matrix, render.createTooltip(els.matrixTooltip, els.matrixWrap), {
        matrix: atlas.matrix,
        granularity,
        selectedEtf: atlas.selectedEtf,
        onSelect: selectAtlasSector,
    });
    render.renderMatrixLegend(els.matrixLegend, { granularity });
    render.renderMatrixTop(els.pairList, atlas.matrix, granularity);
    paintAgreement();
}

function paintAgreement() {
    const agreement = atlas.agreement;
    if (!agreement || !agreement.captures.length) {
        render.renderTimeframeStrip(els.tfStrip, render.createTooltip(els.tfTooltip, els.tfWrap), { agreement: null });
        // An agreement that came back with no captures used to say
        // "Loading" for good. The skeleton in the strip owns the wait,
        // and this line only speaks once there's a fact to state.
        els.tfNote.textContent = !atlas.selectedEtf
            ? 'No sector selected yet.'
            : atlas.agreementFor === atlas.selectedEtf
                ? 'No timeframe captures for this sector in this window.'
                : '';
        return;
    }
    const sector = (atlas.tape ? atlas.tape.sectors : []).find((s) => s.etf === agreement.etf);
    render.renderTimeframeStrip(els.tfStrip, render.createTooltip(els.tfTooltip, els.tfWrap), {
        agreement,
        sectorName: sector ? sector.sector_name : agreement.etf,
    });
    const pct = agreement.agreementPct == null ? null : Math.round(agreement.agreementPct * 100);
    els.tfNote.textContent = `${sector ? sector.sector_name : agreement.etf} (${agreement.etf}): `
        + `${agreement.captures.length} captures, `
        + (pct == null ? 'not enough overlap to score agreement' : `${pct}% average timeframe agreement`)
        + `, ${agreement.alignedColumns} captures with all four timeframes pointing the same way.`;
}

function selectAtlasSector(etf) {
    atlas.selectedEtf = atlas.selectedEtf === etf ? null : etf;
    if (!atlas.selectedEtf) {
        atlas.agreement = null;
        atlas.agreementFor = null;
        paintAtlas();
        return;
    }
    paintAtlas();
    loadAgreement(atlas.selectedEtf);
}

async function loadAtlas({ showLoading = false } = {}) {
    if (atlas.view !== 'atlas') return;
    const key = atlasKey();
    const range = core.atlasRange(atlas.range);
    const tf = state.timeframe;
    const seq = ++atlas.seq;
    if (atlas.abort) atlas.abort.abort();
    const controller = new AbortController();
    atlas.abort = controller;

    if (showLoading) holdAtlas();

    const floor = core.queryFloorDate(Date.now(), range.days);
    let usedRange = range;

    try {
        let snapshotRows = [];
        let edgeRows = [];

        if (range.source === 'daily') {
            const daily = await fetchAllRows(() => supabase
                .from('sector_flow_daily')
                .select(DAILY_COLUMNS)
                .eq('timeframe', tf)
                .gte('market_date', floor)
                .order('market_date', { ascending: true })
                .order('etf', { ascending: true }), controller.signal);
            snapshotRows = daily.rows;
            const edges = await fetchAllRows(() => supabase
                .from('sector_flow_edge_daily')
                .select('market_date,timeframe,source_sector,source_etf,destination_sector,destination_etf,captures,avg_strength,max_strength,avg_confidence')
                .eq('timeframe', tf)
                .gte('market_date', floor)
                .order('market_date', { ascending: true })
                .order('source_etf', { ascending: true })
                .order('destination_etf', { ascending: true }), controller.signal);
            edgeRows = edges.rows;
        } else {
            const snaps = await fetchAllRows(() => supabase
                .from('sector_flow_snapshots')
                .select(SNAPSHOT_COLUMNS)
                .eq('timeframe', tf)
                .gte('market_date', floor)
                .order('captured_at', { ascending: true })
                .order('etf', { ascending: true }), controller.signal);
            snapshotRows = snaps.rows;
            const edges = await fetchAllRows(() => supabase
                .from('sector_flow_edges')
                .select('captured_at,market_date,timeframe,source_sector,source_etf,destination_sector,destination_etf,rotation_strength,confidence')
                .eq('timeframe', tf)
                .gte('market_date', floor)
                .order('captured_at', { ascending: true })
                .order('source_etf', { ascending: true })
                .order('destination_etf', { ascending: true }), controller.signal);
            edgeRows = edges.rows;
        }

        if (seq !== atlas.seq) return;

        if (!snapshotRows.length) {
            atlas.tape = null;
            setAtlasOverlay({
                title: 'No history in this window',
                message: 'The rotation engine has not published captures for this timeframe and window yet.',
            });
            paintAtlas();
            await releaseAtlas();
            return;
        }

        const windowRows = core.filterRecentTradingDays(snapshotRows, usedRange.days);
        const windowEdges = core.filterRecentTradingDays(edgeRows, usedRange.days);
        const tape = core.buildHeatTape(windowRows);
        const regime = core.regimeSeries(tape);
        const matrix = core.aggregateEdgeMatrix(windowEdges, { captureCount: tape.captureCount });

        // Signals are optional context. A failure here never blocks the atlas.
        let signals = atlas.signals;
        if (atlas.showSignals) {
            try {
                const first = tape.captures[0];
                const result = await supabase
                    .from('bcs_signals')
                    .select('stock,contract_type,timestamp')
                    .gte('timestamp', new Date(first.ms).toISOString())
                    .order('timestamp', { ascending: true })
                    .limit(400)
                    .abortSignal(controller.signal);
                if (!result.error) signals = result.data || [];
            } catch (_) { /* context only */ }
        }
        if (seq !== atlas.seq) return;

        atlas.signals = signals;
        atlas.tape = tape;
        atlas.regime = regime;
        atlas.matrix = matrix;
        atlas.marks = core.alignSignalsToTape(signals, tape);
        atlas.summary = core.summarizeAtlas({ tape, matrix, regime });
        atlas.loadedKey = key;
        setAtlasOverlay(null);

        if (!atlas.selectedEtf && tape.sectors.length) {
            atlas.selectedEtf = tape.sectors[0].etf;
        }
        paintAtlas();
        await releaseAtlas();
        if (atlas.selectedEtf) loadAgreement(atlas.selectedEtf);
    } catch (error) {
        if (seq !== atlas.seq || controller.signal.aborted) return;
        console.error('[sector-flow] atlas load error', error);
        // Same poll rule as the map: a tape on screen outlives a miss.
        if (!showLoading && atlas.tape) return;
        atlas.tape = null;
        setAtlasOverlay(null);
        if (!atlasHold) holdAtlas();
        await atlasHold.fail(range.source === 'daily' && isMissingTableError(error)
            ? loadingError('The two-week view is not ready yet.', {
                detail: 'Use Today or 5 Days until it is.',
            })
            : loadingError('Rotation history could not load.', {
                detail: 'The flow map still works.',
                retry: 'Try again',
            }), () => { void loadAtlas({ showLoading: true }); });
    }
}

async function loadAgreement(etf) {
    const range = core.atlasRange(atlas.range);
    const seq = ++atlas.agreementSeq;
    if (atlas.agreementFor === etf && atlas.agreement) return;

    // The strip compares timeframes, so it always reads captures even when the
    // tape is drawn from the daily rollup. Its window is capped at five days so
    // a two-week tape does not pull 60,000 rows to fill one panel.
    const days = Math.min(range.days, 5);
    const floor = core.queryFloorDate(Date.now(), days);
    let slot = els.tfWrap.querySelector(':scope > [data-bcs-load-slot]');
    if (!slot) {
        slot = document.createElement('div');
        slot.dataset.bcsLoadSlot = '';
        els.tfWrap.append(slot);
    }
    slot.innerHTML = '';
    const gate = loadingGate(() => {
        if (seq !== atlas.agreementSeq) return;
        els.tfStrip.style.display = 'none';
        slot.innerHTML = skeletonRows(4, 'Loading timeframe detail');
    });
    const settle = async () => {
        await gate.done();
        if (seq !== atlas.agreementSeq) return;
        slot.innerHTML = '';
        els.tfStrip.style.display = '';
    };
    try {
        const { rows } = await fetchAllRows(() => supabase
            .from('sector_flow_snapshots')
            .select(SNAPSHOT_COLUMNS)
            .eq('etf', etf)
            .gte('market_date', floor)
            .order('captured_at', { ascending: true })
            .order('timeframe', { ascending: true }));
        if (seq !== atlas.agreementSeq) return;
        const windowRows = core.filterRecentTradingDays(rows, days);
        const byTimeframe = {};
        for (const row of windowRows) {
            if (!byTimeframe[row.timeframe]) byTimeframe[row.timeframe] = [];
            byTimeframe[row.timeframe].push(row);
        }
        atlas.agreement = core.buildTimeframeAgreement(byTimeframe, etf);
        atlas.agreementFor = etf;
        await settle();
        if (atlas.view === 'atlas') paintAgreement();
    } catch (error) {
        if (seq !== atlas.agreementSeq) return;
        console.error('[sector-flow] agreement load error', error);
        atlas.agreement = null;
        atlas.agreementFor = null;
        await settle();
        if (atlas.view === 'atlas') {
            els.tfNote.textContent = 'Timeframe detail could not be loaded for this sector.';
        }
    }
}

function setView(view) {
    if (!core.ATLAS_VIEWS.includes(view) || view === atlas.view) return;
    atlas.view = view;
    els.viewButtons.forEach((button) => {
        const active = button.dataset.view === view;
        button.classList.toggle('sf-tf-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const showAtlas = view === 'atlas';
    els.liveView.hidden = showAtlas;
    els.atlas.hidden = !showAtlas;
    els.compareControl.hidden = showAtlas;

    if (!showAtlas) return;
    if (atlas.enterNext && !state.reducedMotion) {
        els.atlas.classList.remove('sf-atlas-enter');
        void els.atlas.offsetWidth;
        els.atlas.classList.add('sf-atlas-enter');
        atlas.enterNext = false;
    }
    if (atlas.loadedKey !== atlasKey()) {
        loadAtlas({ showLoading: true });
    } else {
        paintAtlas();
    }
}

function wireAtlasControls() {
    els.viewButtons.forEach((button) => {
        button.addEventListener('click', () => setView(button.dataset.view));
    });

    els.rangeButtons.forEach((button) => {
        button.addEventListener('click', () => {
            const range = button.dataset.range;
            if (!range || range === atlas.range) return;
            atlas.range = range;
            els.rangeButtons.forEach((b) => {
                const active = b === button;
                b.classList.toggle('sf-tf-active', active);
                b.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            atlas.agreement = null;
            atlas.agreementFor = null;
            loadAtlas({ showLoading: true });
        });
    });

    els.showSignals.addEventListener('change', () => {
        atlas.showSignals = els.showSignals.checked;
        if (atlas.showSignals && !atlas.signals.length) {
            loadAtlas();
            return;
        }
        paintAtlas();
    });
}

function wireLiveControls() {
    els.compareButtons.forEach((button) => {
        button.addEventListener('click', () => {
            const mode = button.dataset.compare;
            if (!core.COMPARE_MODES.includes(mode) || mode === state.compareMode) return;
            state.compareMode = mode;
            els.compareButtons.forEach((candidate) => {
                const active = candidate === button;
                candidate.classList.toggle('sf-tf-active', active);
                candidate.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            paint();
        });
    });

    els.flowFilter.addEventListener('change', () => {
        const mode = els.flowFilter.value;
        if (!core.FLOW_FILTERS.includes(mode)) return;
        state.flowFilter = mode;
        paint();
    });

    els.rankSort.addEventListener('change', () => {
        const sort = els.rankSort.value;
        if (!core.RANK_SORTS.includes(sort)) return;
        state.rankSort = sort;
        paint();
    });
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
    // The atlas refreshes on its own slower cadence, and only for today's
    // window: a five-day or two-week tape does not change between polls.
    state.atlasTimer = setInterval(() => {
        if (document.hidden) return;
        if (atlas.view === 'atlas' && atlas.range === '1d') loadAtlas();
    }, ATLAS_POLL_INTERVAL_MS);
}

function stopPolling() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    if (state.statusTimer) clearInterval(state.statusTimer);
    if (state.atlasTimer) clearInterval(state.atlasTimer);
    state.pollTimer = null;
    state.statusTimer = null;
    state.atlasTimer = null;
}

function wireVisibility() {
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            stopPolling();
            if (els.map) els.map.classList.remove('sf-edges-animated');
        } else {
            loadTimeframe();
            if (atlas.view === 'atlas' && atlas.range === '1d') loadAtlas();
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
            // The atlas measures the same window, so a timeframe change
            // invalidates it too.
            atlas.agreement = null;
            atlas.agreementFor = null;
            if (atlas.view === 'atlas') loadAtlas({ showLoading: true });
            else atlas.loadedKey = null;
        });
    });
}

function wireReducedMotion() {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    state.reducedMotion = media.matches;
    const onChange = () => {
        state.reducedMotion = media.matches;
        paint();
        paintAtlas();
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
}

/* ── Init (same gate sequence as the other member app pages) ─────── */

export async function initSectorFlow() {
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
        wireAtlasControls();
        wireLiveControls();
        wireReducedMotion();
        wireVisibility();
        paint();
        await loadTimeframe({ showLoading: true });
        startPolling();
        return true;
    } catch (e) {
        document.documentElement.classList.remove('bcs-auth-pending');
        console.error('[sector-flow] init error', e);
        render.renderOverlay(els.overlay, {
            title: 'Unable to initialize',
            message: 'Something went wrong while starting the page. Reload to try again.',
        });
    }
}
