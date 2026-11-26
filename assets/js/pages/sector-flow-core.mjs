/**
 * Sector Rotation Flow — pure page logic (no DOM, no fetch, no auth).
 * Belongs to sector-flow.html only. Node-testable via scripts/test-sector-flow.mjs.
 */

export const TIMEFRAMES = [
    { id: '5m', label: '5M', description: 'Last 5 minutes' },
    { id: '30m', label: '30M', description: 'Last 30 minutes' },
    { id: '1h', label: '1H', description: 'Last hour' },
    { id: 'session', label: 'Today', description: 'Current trading session' },
];

export const DEFAULT_TIMEFRAME = 'session';
export const SECTOR_COUNT = 11;
export const STALE_AFTER_MS = 10 * 60 * 1000;
export const POLL_INTERVAL_MS = 60 * 1000;

const REQUIRED_SNAPSHOT_FIELDS = [
    'captured_at', 'timeframe', 'sector_name', 'etf',
    'relative_return_pct', 'heat_score', 'confidence',
];

/* ── Snapshot validation ─────────────────────────────────────────── */

export function validateSnapshotRows(rows, timeframe) {
    if (!Array.isArray(rows) || rows.length === 0) {
        return { ok: false, reason: 'empty' };
    }
    const capturedAt = rows[0].captured_at;
    for (const row of rows) {
        for (const field of REQUIRED_SNAPSHOT_FIELDS) {
            if (row[field] === undefined || row[field] === null) {
                return { ok: false, reason: `missing_field:${field}` };
            }
        }
        if (row.captured_at !== capturedAt) {
            return { ok: false, reason: 'mixed_timestamps' };
        }
        if (timeframe && row.timeframe !== timeframe) {
            return { ok: false, reason: 'mixed_timeframes' };
        }
    }
    return { ok: true, capturedAt, partial: rows.length < SECTOR_COUNT };
}

export function validateEdgeRows(edges, capturedAt) {
    if (!Array.isArray(edges)) return [];
    return edges.filter((e) => e && e.captured_at === capturedAt
        && e.source_etf && e.destination_etf
        && Number.isFinite(Number(e.rotation_strength)));
}

/* ── Market clock (client-side approximation; holidays show as stale) ── */

const ET_FMT = typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', weekday: 'short',
        hour: 'numeric', minute: 'numeric', hour12: false,
    })
    : null;

export function isMarketOpenAt(date) {
    if (!ET_FMT) return false;
    const parts = ET_FMT.formatToParts(date);
    const get = (type) => (parts.find((p) => p.type === type) || {}).value;
    const weekday = get('weekday');
    if (weekday === 'Sat' || weekday === 'Sun') return false;
    const minutes = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
    return minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}

/**
 * Data state for a snapshot: 'live' | 'stale' | 'closed'.
 * Data older than 10 minutes during market hours is stale — never shown as live.
 */
export function computeDataState({ capturedAtMs, nowMs, marketOpen }) {
    if (!marketOpen) return 'closed';
    return nowMs - capturedAtMs > STALE_AFTER_MS ? 'stale' : 'live';
}

export function shouldAnimate({ dataState, reducedMotion }) {
    return dataState === 'live' && !reducedMotion;
}

/* ── Heat presentation ───────────────────────────────────────────── */

export function heatTier(heatScore) {
    const h = Number(heatScore) || 0;
    const magnitude = Math.abs(h) >= 60 ? 3 : Math.abs(h) >= 30 ? 2 : Math.abs(h) > 15 ? 1 : 0;
    if (magnitude === 0) return 'neutral';
    return `${h > 0 ? 'pos' : 'neg'}-${magnitude}`;
}

export function heatDirectionLabel(heatScore) {
    const h = Number(heatScore) || 0;
    if (h > 15) return 'inflow pressure';
    if (h < -15) return 'outflow pressure';
    return 'neutral rotation';
}

export function formatHeat(heatScore) {
    const h = Math.round(Number(heatScore) || 0);
    return h > 0 ? `+${h}` : String(h);
}

export function formatSignedPct(value, digits = 2) {
    if (value == null || value === '') return '—';
    const v = Number(value);
    if (!Number.isFinite(v)) return '—';
    const fixed = v.toFixed(digits);
    return v > 0 ? `+${fixed}%` : `${fixed}%`;
}

export function formatConfidence(confidence) {
    const c = Number(confidence);
    if (!Number.isFinite(c)) return '—';
    return `${Math.round(c * 100)}%`;
}

export function freshnessLabel(capturedAtMs, nowMs) {
    const diff = Math.max(0, nowMs - capturedAtMs);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'under a minute ago';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ${minutes % 60}m ago`;
    return `${Math.floor(hours / 24)}d ago`;
}

/* ── Rankings and regime ─────────────────────────────────────────── */

export function sortedByHeat(rows) {
    return [...rows].sort((a, b) => Number(b.heat_score) - Number(a.heat_score));
}

export function topInflows(rows, n = 3) {
    return sortedByHeat(rows).filter((r) => Number(r.heat_score) > 15).slice(0, n);
}

export function topOutflows(rows, n = 3) {
    return sortedByHeat(rows).reverse().filter((r) => Number(r.heat_score) < -15).slice(0, n);
}

export function topEdges(edges, n = 3) {
    return [...edges]
        .sort((a, b) => Number(b.rotation_strength) - Number(a.rotation_strength))
        .slice(0, n);
}

/**
 * One-line rotation regime from the cross-section of heat scores.
 * Descriptive only — a label for the current estimate, not a forecast.
 */
export function rotationRegimeLabel(rows) {
    if (!rows || rows.length === 0) return 'No data';
    const strongPos = rows.filter((r) => Number(r.heat_score) > 15).length;
    const strongNeg = rows.filter((r) => Number(r.heat_score) < -15).length;
    if (strongPos >= 2 && strongNeg >= 2) return 'Active rotation';
    if (strongPos >= 2 && strongNeg <= 1) return 'Broad inflow tilt';
    if (strongNeg >= 2 && strongPos <= 1) return 'Broad outflow tilt';
    if (strongPos === 1 && strongNeg === 1) return 'Narrow rotation';
    return 'Neutral / quiet';
}

export function describeEdge(edge) {
    return `${edge.source_sector} toward ${edge.destination_sector}: rotation strength `
        + `${edge.rotation_strength} of 100, model confidence ${formatConfidence(edge.confidence)}`;
}

export function describeSector(row) {
    return `${row.sector_name}, ${row.etf}: heat ${formatHeat(row.heat_score)}, `
        + `${heatDirectionLabel(row.heat_score)}, relative return ${formatSignedPct(row.relative_return_pct)}, `
        + `model confidence ${formatConfidence(row.confidence)}`;
}

/* ── Dashboard preview: readable rotation summary (3A-3B) ───────────────
   Pure helpers for the dashboard card: one-line story, dot-plot scale,
   in/out/quiet groups, freshness line. The dashboard preview mirrors them
   locally (page modules are never shared across pages); keep the two in
   step. Nothing here is hardcoded to a session: every name and score comes
   from the snapshot rows. */

export const SECTOR_DOT_MIN = -70;
export const SECTOR_DOT_MAX = 70;

const ET_SHORT_FMT = typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', month: 'short', day: 'numeric',
    })
    : null;

/** Session date in ET, e.g. "Sep 11". */
export function formatEtShortDate(ms) {
    const t = new Date(ms).getTime();
    if (!Number.isFinite(t) || !ET_SHORT_FMT) return '—';
    return ET_SHORT_FMT.format(new Date(t));
}

/** Splits rows into inflow (> +15), outflow (< -15), and quiet groups. */
export function groupSectorRows(rows) {
    const list = (Array.isArray(rows) ? rows : []).filter(
        (r) => r && Number.isFinite(Number(r.heat_score)));
    const desc = (a, b) => Number(b.heat_score) - Number(a.heat_score);
    return {
        inflow: list.filter((r) => Number(r.heat_score) > 15).sort(desc),
        outflow: list.filter((r) => Number(r.heat_score) < -15).sort(desc).reverse(),
        quiet: list.filter((r) => Math.abs(Number(r.heat_score)) <= 15).sort(desc),
    };
}

// The story reads like plain English, so it uses the full sector name
// lowercased, with one spoken exception: "tech", not "Technology". The
// display short names (SECTOR_SHORT_NAMES, e.g. "Comm Services") read wrong
// in a sentence, so the story never consults them. Which sectors appear,
// and their order, always come from the rows.
const STORY_SHORT_NAMES = { Technology: 'tech' };

function storySectorName(row) {
    const full = String(row.sector_name || row.etf || '');
    const short = STORY_SHORT_NAMES[full] || full;
    return short.toLowerCase();
}

function joinStoryNames(names) {
    return names.length === 2 ? `${names[0]} and ${names[1]}` : names[0];
}

/**
 * One-line rotation story from the top two inflow and top two outflow
 * sectors. Degenerate sessions get a plain fallback, never a faked sector.
 */
export function sectorStory(rows) {
    const { inflow, outflow } = groupSectorRows(rows);
    const inNames = inflow.slice(0, 2).map(storySectorName);
    const outNames = outflow.slice(0, 2).map(storySectorName);
    if (inNames.length && outNames.length) {
        return `Money is rotating into ${joinStoryNames(inNames)}, and out of ${joinStoryNames(outNames)}.`;
    }
    if (inNames.length) {
        return `Money is rotating into ${joinStoryNames(inNames)}. Nothing is flowing out today.`;
    }
    if (outNames.length) {
        return `No sectors are pulling money in today. Money is flowing out of ${joinStoryNames(outNames)}.`;
    }
    return 'Flows are quiet today. No sector is pulling money in or pushing it out.';
}

/**
 * One dot per sector, positioned by heat on the fixed -70 to +70 range and
 * clamped at the ends. Dots that would land on top of each other are nudged
 * apart by 2 points each, keeping the group centered on its true position.
 */
export function sectorDotPositions(rows) {
    const list = (Array.isArray(rows) ? rows : []).filter(
        (r) => r && Number.isFinite(Number(r.heat_score)));
    const dots = list.map((r) => {
        const heat = Math.round(Number(r.heat_score));
        const clamped = Math.max(SECTOR_DOT_MIN, Math.min(SECTOR_DOT_MAX, heat));
        const pct = Math.round(((clamped - SECTOR_DOT_MIN)
            / (SECTOR_DOT_MAX - SECTOR_DOT_MIN)) * 1000) / 10;
        return {
            etf: r.etf,
            sector_name: r.sector_name || r.etf,
            heat,
            pct,
            tone: heatTier(heat).split('-')[0],
        };
    });
    const sorted = [...dots].sort((a, b) => a.pct - b.pct);
    for (let i = 0; i < sorted.length;) {
        let j = i + 1;
        while (j < sorted.length && sorted[j].pct - sorted[i].pct < 2) j += 1;
        const group = sorted.slice(i, j);
        if (group.length > 1) {
            group.forEach((dot, k) => {
                dot.pct = Math.round(Math.min(100, Math.max(0,
                    dot.pct + (k - (group.length - 1) / 2) * 2)) * 10) / 10;
            });
        }
        i = j;
    }
    return dots;
}

/**
 * Freshness line for the preview card. The date is the capture's ET date,
 * never a hardcoded session; the stale suffix appears only when the capture
 * is more than a day old.
 */
export function previewFreshnessLine(capturedAtMs, nowMs) {
    const date = formatEtShortDate(capturedAtMs);
    // Date.parse, not Number(): the dashboard passes the Supabase ISO
    // timestamp straight through, and Number() of that string is NaN.
    const age = Math.max(0, new Date(nowMs).getTime() - new Date(capturedAtMs).getTime());
    if (age > 24 * 60 * 60 * 1000) {
        return `Last updated ${date}. Live data publishes during market hours.`;
    }
    return `Last updated ${date}.`;
}

/** Whole preview model: story, dots, groups, scale extremes, freshness. */
export function buildPreviewRotation(rows, capturedAtMs, nowMs) {
    const groups = groupSectorRows(rows);
    const heats = (Array.isArray(rows) ? rows : [])
        .map((r) => Number(r.heat_score)).filter(Number.isFinite);
    return {
        story: sectorStory(rows),
        dots: sectorDotPositions(rows),
        inflow: groups.inflow,
        outflow: groups.outflow,
        quiet: groups.quiet,
        scaleMin: heats.length ? Math.min(...heats) : null,
        scaleMax: heats.length ? Math.max(...heats) : null,
        sessionDate: formatEtShortDate(capturedAtMs),
        freshLine: previewFreshnessLine(capturedAtMs, nowMs),
    };
}

/* ── Map geometry (pure math so it is testable) ──────────────────── */

export const MAP_VIEWBOX = { width: 1120, height: 700 };
export const NODE_SIZE = { width: 158, height: 68 };

export const FLOW_FILTERS = ['top3', 'all', 'selected'];
export const COMPARE_MODES = ['relative', 'absolute'];
export const RANK_SORTS = ['pressure', 'relative', 'confidence'];

export function pressureLane(heatScore) {
    const heat = Number(heatScore) || 0;
    if (heat > 15) return 'inflow';
    if (heat < -15) return 'outflow';
    return 'neutral';
}

export function pressureSymbol(heatScore) {
    const lane = pressureLane(heatScore);
    if (lane === 'inflow') return '▲';
    if (lane === 'outflow') return '▼';
    return '•';
}

/**
 * The V2 map uses three stable lanes instead of an ellipse. Each lane is
 * ordered by return versus SPY, so higher cards are outperforming peers in
 * the same pressure state. A rare lane with more than six sectors splits
 * into two sub-columns instead of allowing cards to overlap.
 */
export function flowMapPositions(rows, viewBox = MAP_VIEWBOX) {
    const laneX = {
        outflow: Math.round(viewBox.width * 0.14),
        neutral: Math.round(viewBox.width * 0.50),
        inflow: Math.round(viewBox.width * 0.86),
    };
    const groups = { outflow: [], neutral: [], inflow: [] };
    for (const row of rows || []) groups[pressureLane(row.heat_score)].push(row);
    Object.values(groups).forEach((group) => group.sort((a, b) =>
        Number(b.relative_return_pct) - Number(a.relative_return_pct)));

    const result = {};
    const top = 120;
    const bottom = viewBox.height - 34;
    for (const [lane, group] of Object.entries(groups)) {
        const columns = group.length > 6 ? 2 : 1;
        const perColumn = Math.ceil(group.length / columns);
        group.forEach((row, index) => {
            const column = columns === 1 ? 0 : Math.floor(index / perColumn);
            const indexInColumn = columns === 1 ? index : index % perColumn;
            const countInColumn = columns === 1
                ? group.length
                : Math.min(perColumn, group.length - column * perColumn);
            const step = countInColumn > 1 ? (bottom - top) / (countInColumn - 1) : 0;
            result[row.etf] = {
                x: laneX[lane] + (columns === 2 ? (column === 0 ? -84 : 84) : 0),
                y: Math.round(countInColumn === 1 ? (top + bottom) / 2 : top + step * indexInColumn),
                lane,
                laneRank: index + 1,
            };
        });
    }
    return result;
}

/**
 * Route an edge through a dedicated center lane. Adjacent routes receive
 * different offsets, which keeps arrowheads and hover targets separable.
 */
export function edgePath(src, dst, viewBox = MAP_VIEWBOX, laneOffset = 0) {
    const direction = dst.x >= src.x ? 1 : -1;
    const start = { x: src.x + direction * (NODE_SIZE.width / 2 + 6), y: src.y };
    const end = { x: dst.x - direction * (NODE_SIZE.width / 2 + 10), y: dst.y };
    const laneX = viewBox.width / 2 + laneOffset;
    return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} `
        + `C ${laneX.toFixed(1)} ${start.y.toFixed(1)}, ${laneX.toFixed(1)} ${end.y.toFixed(1)}, `
        + `${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
}

export function edgeStrokeWidth(rotationStrength) {
    return 1.1 + (Math.max(0, Math.min(100, Number(rotationStrength) || 0)) / 100) * 2.1;
}

export function edgeOpacity(confidence) {
    const c = Math.max(0, Math.min(1, Number(confidence) || 0));
    return 0.25 + c * 0.55;
}

export function filterFlowEdges(edges, { mode = 'top3', selectedEtf = null } = {}) {
    const ordered = topEdges(edges || [], Number.MAX_SAFE_INTEGER);
    if (mode === 'all') return ordered;
    if (mode === 'selected') {
        if (!selectedEtf) return ordered.slice(0, 3);
        return ordered.filter((edge) => edge.source_etf === selectedEtf
            || edge.destination_etf === selectedEtf);
    }
    return ordered.slice(0, 3);
}

export function rankedPressureRows(rows, direction, sort = 'pressure', limit = 5) {
    const expected = direction === 'outflow' ? 'outflow' : 'inflow';
    const filtered = (rows || []).filter((row) => pressureLane(row.heat_score) === expected);
    const sign = expected === 'outflow' ? -1 : 1;
    filtered.sort((a, b) => {
        if (sort === 'confidence') return Number(b.confidence) - Number(a.confidence);
        if (sort === 'relative') {
            return expected === 'outflow'
                ? Number(a.relative_return_pct) - Number(b.relative_return_pct)
                : Number(b.relative_return_pct) - Number(a.relative_return_pct);
        }
        return sign * (Number(b.heat_score) - Number(a.heat_score));
    });
    return filtered.slice(0, limit);
}

export function liveSnapshotSummary(rows, edges) {
    if (!rows || !rows.length) return null;
    const ordered = sortedByHeat(rows);
    const strongest = ordered[0];
    const weakest = ordered[ordered.length - 1];
    const confidences = rows.map((row) => Number(row.confidence)).filter(Number.isFinite);
    const avgConfidence = confidences.length
        ? confidences.reduce((total, value) => total + value, 0) / confidences.length
        : null;
    return {
        regime: rotationRegimeLabel(rows),
        leader: strongest,
        laggard: weakest,
        avgConfidence,
        routeCount: Array.isArray(edges) ? edges.length : 0,
    };
}

export function sectorReadout(row, timeframeLabel) {
    if (!row) return '';
    const pressure = heatDirectionLabel(row.heat_score);
    const comparison = Number(row.relative_return_pct) >= 0 ? 'outperforming' : 'lagging';
    const relativeMagnitude = `${Math.abs(Number(row.relative_return_pct) || 0).toFixed(2)}%`;
    return `${row.sector_name} shows ${pressure} and is ${comparison} SPY by `
        + `${relativeMagnitude} over ${timeframeLabel.toLowerCase()}. `
        + `Model confidence is ${formatConfidence(row.confidence)}.`;
}

/* ═══════════════════════════════════════════════════════════════════
   Rotation Atlas — windowed views across many captures.

   The live map answers "what is rotating right now". The atlas answers
   "what has been rotating, for how long, and do the timeframes agree".
   Everything below is pure: group, align, aggregate. No DOM, no fetch.
   ═══════════════════════════════════════════════════════════════════ */

export const SECTOR_ETFS = [
    { etf: 'XLK', sector_name: 'Technology' },
    { etf: 'XLC', sector_name: 'Communication Services' },
    { etf: 'XLY', sector_name: 'Consumer Discretionary' },
    { etf: 'XLP', sector_name: 'Consumer Staples' },
    { etf: 'XLE', sector_name: 'Energy' },
    { etf: 'XLF', sector_name: 'Financials' },
    { etf: 'XLV', sector_name: 'Health Care' },
    { etf: 'XLI', sector_name: 'Industrials' },
    { etf: 'XLB', sector_name: 'Materials' },
    { etf: 'XLRE', sector_name: 'Real Estate' },
    { etf: 'XLU', sector_name: 'Utilities' },
];

/**
 * Atlas windows. Capture-level reads stay honest up to a week; longer
 * windows read the sector_flow_daily rollup instead of pulling every
 * five-minute capture into the browser.
 */
export const ATLAS_RANGES = [
    { id: '1d', label: 'Today', days: 1, source: 'capture' },
    { id: '5d', label: '5 Days', days: 5, source: 'capture' },
    { id: '2w', label: '2 Weeks', days: 14, source: 'daily' },
];

export const DEFAULT_ATLAS_RANGE = '1d';
export const ATLAS_VIEWS = ['map', 'atlas'];
export const DEFAULT_ATLAS_VIEW = 'map';

export function atlasRange(id) {
    return ATLAS_RANGES.find((r) => r.id === id) || ATLAS_RANGES[0];
}

/**
 * Ticker to sector ETF for the signal overlay. SPY is a broad-market
 * instrument, not a sector bet, so it gets its own lane rather than being
 * forced onto one sector row.
 */
export const BROAD_MARKET_KEY = '__broad__';

export const TICKER_SECTOR_ETF = {
    AAPL: 'XLK',
    NVDA: 'XLK',
    META: 'XLC',
    AMZN: 'XLY',
    TSLA: 'XLY',
    SPY: BROAD_MARKET_KEY,
    CRM: 'XLK',
    MSFT: 'XLK',
    GOOGL: 'XLC',
    SPCX: BROAD_MARKET_KEY,
};

export function tickerSectorEtf(ticker) {
    return TICKER_SECTOR_ETF[String(ticker || '').toUpperCase()] || null;
}

/** Direction bucket using the same neutral band as heatTier: +1, 0, -1. */
export function heatBucket(heatScore) {
    const h = Number(heatScore);
    if (!Number.isFinite(h)) return 0;
    if (h > 15) return 1;
    if (h < -15) return -1;
    return 0;
}

const ET_DAY_FMT = typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    })
    : null;

/** Trading-day key (ET) for a timestamp, so windows group by session not UTC day. */
export function etDayKey(ms) {
    if (!ET_DAY_FMT) return String(ms);
    return ET_DAY_FMT.format(new Date(ms));
}

/**
 * ET calendar date (YYYY-MM-DD) to use as a query floor for a window of N
 * trading days. Deliberately over-reaches, because weekends and holidays are
 * not known here; the exact window is trimmed after the rows arrive.
 */
export function queryFloorDate(nowMs, tradingDays) {
    const span = Math.ceil(tradingDays * 1.5) + 4;
    return etDayKey(nowMs - span * 24 * 60 * 60 * 1000);
}

/** Row's trading-day key, from market_date when present or captured_at. */
export function rowDayKey(row) {
    if (!row) return null;
    if (row.market_date) return String(row.market_date);
    if (!row.captured_at) return null;
    const ms = new Date(row.captured_at).getTime();
    return Number.isFinite(ms) ? etDayKey(ms) : null;
}

/** Keeps only rows from the newest N trading days actually present. */
export function filterRecentTradingDays(rows, tradingDays) {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const keys = [...new Set(rows.map(rowDayKey).filter(Boolean))].sort();
    const keep = new Set(keys.slice(-Math.max(1, tradingDays)));
    return rows.filter((row) => keep.has(rowDayKey(row)));
}

/* ── Heat tape: sectors x time ───────────────────────────────────── */

function cellFrom(row, ms) {
    return {
        ms,
        heat: Number(row.heat_score),
        confidence: row.confidence == null ? null : Number(row.confidence),
        relative_return_pct: row.relative_return_pct == null ? null : Number(row.relative_return_pct),
        tier: heatTier(row.heat_score),
        bucket: heatBucket(row.heat_score),
        degraded: Boolean(row.data_status) && row.data_status !== 'ok',
    };
}

/**
 * Builds the sectors-by-time grid.
 *
 * Accepts capture-level snapshot rows (captured_at + heat_score) or
 * sector_flow_daily rollup rows (market_date + close_heat), so the same
 * renderer draws an intraday tape and a two-week tape.
 *
 * Column order is chronological. Row order defaults to the newest column's
 * heat, descending, so the tape reads like the live map's ranking.
 */
export function buildHeatTape(rows, { order = 'latest' } = {}) {
    const empty = { captures: [], sectors: [], captureCount: 0, sectorCount: 0, dayCount: 0, granularity: 'capture' };
    if (!Array.isArray(rows) || rows.length === 0) return empty;

    const columns = new Map();
    const byEtf = new Map();
    let granularity = 'capture';

    for (const row of rows) {
        if (!row || !row.etf) continue;
        const isDaily = row.captured_at == null && row.market_date != null;
        if (isDaily) granularity = 'daily';
        const stamp = isDaily ? `${row.market_date}T20:00:00Z` : row.captured_at;
        const ms = new Date(stamp).getTime();
        if (!Number.isFinite(ms)) continue;
        const heat = isDaily ? (row.close_heat ?? row.avg_heat) : row.heat_score;
        if (heat == null || !Number.isFinite(Number(heat))) continue;

        columns.set(ms, isDaily ? row.market_date : row.captured_at);
        let entry = byEtf.get(row.etf);
        if (!entry) {
            entry = { etf: row.etf, sector_name: row.sector_name || row.etf, byMs: new Map() };
            byEtf.set(row.etf, entry);
        }
        entry.byMs.set(ms, cellFrom({
            ...row,
            heat_score: heat,
            confidence: isDaily ? row.avg_confidence : row.confidence,
            relative_return_pct: isDaily ? row.close_relative_return_pct : row.relative_return_pct,
        }, ms));
    }

    if (columns.size === 0 || byEtf.size === 0) return empty;

    const msList = [...columns.keys()].sort((a, b) => a - b);
    const captures = msList.map((ms) => ({ ms, key: columns.get(ms), dayKey: etDayKey(ms) }));

    const sectors = [...byEtf.values()].map((entry) => {
        const cells = msList.map((ms) => entry.byMs.get(ms) || null);
        const present = cells.filter(Boolean);
        const heats = present.map((c) => c.heat);
        return {
            etf: entry.etf,
            sector_name: entry.sector_name,
            cells,
            filled: present.length,
            openHeat: present.length ? present[0].heat : null,
            closeHeat: present.length ? present[present.length - 1].heat : null,
            minHeat: heats.length ? Math.min(...heats) : null,
            maxHeat: heats.length ? Math.max(...heats) : null,
            avgHeat: heats.length ? heats.reduce((a, b) => a + b, 0) / heats.length : null,
        };
    });

    orderTapeSectors(sectors, order);

    return {
        captures,
        sectors,
        captureCount: captures.length,
        sectorCount: sectors.length,
        dayCount: new Set(captures.map((c) => c.dayKey)).size,
        granularity,
    };
}

/** Row ordering: 'latest' (newest column, desc), 'average', or 'name'. */
export function orderTapeSectors(sectors, order = 'latest') {
    const rank = (s) => {
        if (order === 'average') return s.avgHeat;
        if (order === 'name') return null;
        return s.closeHeat;
    };
    if (order === 'name') {
        const index = new Map(SECTOR_ETFS.map((s, i) => [s.etf, i]));
        sectors.sort((a, b) => (index.get(a.etf) ?? 99) - (index.get(b.etf) ?? 99));
        return sectors;
    }
    sectors.sort((a, b) => {
        const av = rank(a);
        const bv = rank(b);
        if (av == null && bv == null) return a.etf.localeCompare(b.etf);
        if (av == null) return 1;
        if (bv == null) return -1;
        return bv - av;
    });
    return sectors;
}

/**
 * Short sector names for the tape's label column. The full name would overrun
 * the label gutter at tape font size; the full name still goes to the tooltip,
 * the focus label, and the table view.
 */
export const SECTOR_SHORT_NAMES = {
    'Communication Services': 'Comm Services',
    'Consumer Discretionary': 'Cons Discretionary',
    'Consumer Staples': 'Cons Staples',
};

export function tapeLabel(sector) {
    const name = SECTOR_SHORT_NAMES[sector.sector_name] || sector.sector_name;
    return `${sector.etf}  ${name}`;
}

export function tapeRowSummary(sector, granularity = 'capture') {
    const unit = granularity === 'daily' ? 'session' : 'capture';
    const plural = sector.filled === 1 ? unit : `${unit}s`;
    if (!sector.filled) return `${sector.sector_name}, ${sector.etf}: no data in this window`;
    return `${sector.sector_name}, ${sector.etf}: opened ${formatHeat(sector.openHeat)}, `
        + `latest ${formatHeat(sector.closeHeat)}, range ${formatHeat(sector.minHeat)} to `
        + `${formatHeat(sector.maxHeat)} across ${sector.filled} ${plural}`;
}

export function describeTapeCell(sector, cell, granularity = 'capture') {
    if (!cell) return `${sector.sector_name}: no capture`;
    return `${sector.sector_name} (${sector.etf}): heat ${formatHeat(cell.heat)}, `
        + `${heatDirectionLabel(cell.heat)}`
        + (cell.confidence == null ? '' : `, model confidence ${formatConfidence(cell.confidence)}`)
        + (granularity === 'daily' ? ' at the session close' : '');
}

/* ── Regime strip: the cross-section, per column ─────────────────── */

/**
 * Per column: how spread out the eleven sectors are. Wide dispersion means
 * sharp leadership; narrow means the tape is quiet. Descriptive only.
 */
export function regimeSeries(tape) {
    if (!tape || !tape.captureCount) return [];
    const out = [];
    for (let i = 0; i < tape.captureCount; i++) {
        const heats = [];
        let leader = null;
        let laggard = null;
        for (const sector of tape.sectors) {
            const cell = sector.cells[i];
            if (!cell) continue;
            heats.push(cell.heat);
            if (!leader || cell.heat > leader.heat) leader = { etf: sector.etf, sector_name: sector.sector_name, heat: cell.heat };
            if (!laggard || cell.heat < laggard.heat) laggard = { etf: sector.etf, sector_name: sector.sector_name, heat: cell.heat };
        }
        if (!heats.length) {
            out.push({ ms: tape.captures[i].ms, dispersion: null, spread: null, leader: null, laggard: null });
            continue;
        }
        const mean = heats.reduce((a, b) => a + b, 0) / heats.length;
        const variance = heats.reduce((a, b) => a + (b - mean) ** 2, 0) / heats.length;
        out.push({
            ms: tape.captures[i].ms,
            dispersion: Math.sqrt(variance),
            spread: Math.max(...heats) - Math.min(...heats),
            leader,
            laggard,
        });
    }
    return out;
}

/** Distinct leaders across the window: how often the top sector changed hands. */
export function leadershipChanges(regime) {
    const leaders = regime.map((r) => (r.leader ? r.leader.etf : null)).filter(Boolean);
    let changes = 0;
    for (let i = 1; i < leaders.length; i++) {
        if (leaders[i] !== leaders[i - 1]) changes += 1;
    }
    return { changes, distinct: new Set(leaders).size };
}

/* ── Rotation matrix: source x destination persistence ───────────── */

/**
 * Aggregates edges into an 11x11 matrix.
 *
 * Accepts capture-level edge rows (one row per capture the pair appeared in)
 * or sector_flow_edge_daily rollup rows (a `captures` count per day). The
 * primary encoding is persistence: the share of captures in the window where
 * the model drew that pair at all. Strength is averaged over the captures
 * where it appeared, so a pair drawn once at 100 does not outrank a pair
 * drawn ninety times at 80.
 */
export function aggregateEdgeMatrix(rows, { captureCount = 0 } = {}) {
    const cells = new Map();
    let observed = 0;

    for (const row of rows || []) {
        if (!row || !row.source_etf || !row.destination_etf) continue;
        const key = `${row.source_etf}>${row.destination_etf}`;
        const isRollup = row.captures != null;
        const count = isRollup ? Number(row.captures) || 0 : 1;
        const strength = Number(isRollup ? row.avg_strength : row.rotation_strength);
        const confidence = Number(isRollup ? row.avg_confidence : row.confidence);
        if (count <= 0) continue;

        let cell = cells.get(key);
        if (!cell) {
            cell = {
                source_etf: row.source_etf,
                destination_etf: row.destination_etf,
                source_sector: row.source_sector || row.source_etf,
                destination_sector: row.destination_sector || row.destination_etf,
                captures: 0,
                maxStrength: 0,
                strengthWeight: 0,
                confidenceWeight: 0,
            };
            cells.set(key, cell);
        }
        cell.captures += count;
        if (Number.isFinite(strength)) {
            cell.strengthWeight += strength * count;
            cell.maxStrength = Math.max(cell.maxStrength, Number(isRollup ? row.max_strength ?? strength : strength));
        }
        if (Number.isFinite(confidence)) cell.confidenceWeight += confidence * count;
        observed += count;
    }

    const list = [...cells.values()].map((cell) => ({
        ...cell,
        avgStrength: cell.captures ? cell.strengthWeight / cell.captures : 0,
        avgConfidence: cell.captures ? cell.confidenceWeight / cell.captures : 0,
    }));

    const maxPairCaptures = list.reduce((m, c) => Math.max(m, c.captures), 0);
    const denominator = captureCount > 0 ? captureCount : maxPairCaptures;
    for (const cell of list) {
        cell.persistence = denominator > 0 ? Math.min(1, cell.captures / denominator) : 0;
    }
    list.sort((a, b) => b.captures - a.captures || b.avgStrength - a.avgStrength);

    const byKey = new Map(list.map((c) => [`${c.source_etf}>${c.destination_etf}`, c]));
    const present = new Set();
    for (const cell of list) {
        present.add(cell.source_etf);
        present.add(cell.destination_etf);
    }
    const etfs = SECTOR_ETFS.map((s) => s.etf).filter((etf) => present.has(etf));

    return { etfs, cells: list, byKey, captureCount, maxPairCaptures, observed };
}

/** Gold-ramp step (0..4) for a persistence share. 0 means never drawn. */
export function matrixStep(persistence) {
    const p = Number(persistence);
    if (!Number.isFinite(p) || p <= 0) return 0;
    if (p < 0.08) return 1;
    if (p < 0.2) return 2;
    if (p < 0.4) return 3;
    return 4;
}

export function describeMatrixCell(cell, granularity = 'capture') {
    if (!cell || !cell.captures) return 'No rotation drawn between these sectors in this window';
    const unit = granularity === 'daily' ? 'session' : 'capture';
    return `${cell.source_sector} toward ${cell.destination_sector}: drawn in ${cell.captures} `
        + `${cell.captures === 1 ? unit : `${unit}s`} (${Math.round(cell.persistence * 100)}% of the window), `
        + `average strength ${Math.round(cell.avgStrength)} of 100, `
        + `model confidence ${formatConfidence(cell.avgConfidence)}`;
}

/* ── Timeframe agreement: one sector across 5m / 30m / 1h / session ─ */

/**
 * Lanes for one sector, one per timeframe, aligned on shared capture times.
 * The engine writes all four timeframes at the same captured_at, so a column
 * with four cells is a genuine four-way comparison. Agreement is the share of
 * lanes in the same direction bucket at that column.
 */
export function buildTimeframeAgreement(rowsByTimeframe, etf) {
    const lanes = [];
    const columns = new Map();

    for (const tf of TIMEFRAMES) {
        const rows = (rowsByTimeframe && rowsByTimeframe[tf.id]) || [];
        const byMs = new Map();
        for (const row of rows) {
            if (!row || row.etf !== etf || !row.captured_at) continue;
            const ms = new Date(row.captured_at).getTime();
            if (!Number.isFinite(ms)) continue;
            if (row.heat_score == null) continue;
            columns.set(ms, true);
            byMs.set(ms, cellFrom(row, ms));
        }
        lanes.push({ tf: tf.id, label: tf.label, description: tf.description, byMs });
    }

    const msList = [...columns.keys()].sort((a, b) => a - b);
    if (!msList.length) {
        return { etf, captures: [], lanes: [], agreement: [], agreementPct: null, alignedColumns: 0 };
    }

    for (const lane of lanes) {
        lane.cells = msList.map((ms) => lane.byMs.get(ms) || null);
        delete lane.byMs;
    }

    const agreement = msList.map((ms, i) => {
        const buckets = lanes.map((lane) => lane.cells[i]).filter(Boolean).map((c) => c.bucket);
        if (!buckets.length) return { ms, score: null, lanes: 0, bucket: null };
        const tally = new Map();
        for (const b of buckets) tally.set(b, (tally.get(b) || 0) + 1);
        let bestBucket = 0;
        let best = 0;
        for (const [bucket, count] of tally) {
            if (count > best) { best = count; bestBucket = bucket; }
        }
        return { ms, score: best / buckets.length, lanes: buckets.length, bucket: bestBucket };
    });

    const full = agreement.filter((a) => a.lanes === lanes.length);
    const agreementPct = full.length
        ? full.reduce((sum, a) => sum + a.score, 0) / full.length
        : null;

    return {
        etf,
        captures: msList.map((ms) => ({ ms, dayKey: etDayKey(ms) })),
        lanes,
        agreement,
        agreementPct,
        alignedColumns: full.filter((a) => a.score === 1).length,
    };
}

export function agreementLabel(score) {
    if (score == null) return 'No data';
    if (score >= 0.999) return 'All timeframes aligned';
    if (score >= 0.7) return 'Three of four aligned';
    if (score >= 0.5) return 'Split two and two';
    return 'Timeframes disagree';
}

/* ── Signal overlay: where the Algo fired, in sector context ─────── */

/**
 * Places signals on tape columns by nearest preceding capture.
 *
 * This is context, never attribution: it records what the sector estimate was
 * at the time an alert fired. It does not claim the rotation caused the alert,
 * the alert caused the move, or that any heat level predicts an outcome.
 */
export function alignSignalsToTape(signals, tape) {
    if (!Array.isArray(signals) || !tape || !tape.captureCount) return [];
    const captures = tape.captures;
    const first = captures[0].ms;
    const last = captures[captures.length - 1].ms;
    const sectorByEtf = new Map(tape.sectors.map((s) => [s.etf, s]));
    const marks = [];

    for (const signal of signals) {
        if (!signal) continue;
        const ms = new Date(signal.timestamp).getTime();
        if (!Number.isFinite(ms) || ms < first || ms > last) continue;

        let index = -1;
        for (let i = 0; i < captures.length; i++) {
            if (captures[i].ms <= ms) index = i;
            else break;
        }
        if (index < 0) continue;

        const etf = tickerSectorEtf(signal.stock);
        const broad = etf === BROAD_MARKET_KEY;
        const sector = broad || !etf ? null : sectorByEtf.get(etf) || null;
        const cell = sector ? sector.cells[index] : null;

        marks.push({
            ticker: String(signal.stock || '').toUpperCase(),
            contract_type: signal.contract_type || null,
            ms,
            captureIndex: index,
            etf: broad ? null : etf,
            broad,
            sectorName: sector ? sector.sector_name : null,
            heatAtEntry: cell ? cell.heat : null,
            confidenceAtEntry: cell ? cell.confidence : null,
        });
    }

    marks.sort((a, b) => a.ms - b.ms);
    return marks;
}

export function describeSignalMark(mark) {
    const kind = mark.contract_type ? ` ${mark.contract_type}` : '';
    const where = mark.broad
        ? 'broad market alert, no single sector row'
        : mark.heatAtEntry == null
            ? `${mark.sectorName || mark.etf || 'sector'} heat unavailable at that capture`
            : `${mark.sectorName} heat was ${formatHeat(mark.heatAtEntry)} at the nearest capture`;
    return `${mark.ticker}${kind} alert: ${where}. Sector context only, not a cause or an outcome.`;
}

/* ── Window summary: the one-line "what happened" ────────────────── */

export function summarizeAtlas({ tape, matrix, regime }) {
    if (!tape || !tape.captureCount) return null;
    const leadership = leadershipChanges(regime || []);
    const dispersions = (regime || []).map((r) => r.dispersion).filter((d) => d != null);
    const topPair = matrix && matrix.cells.length ? matrix.cells[0] : null;
    const hottest = tape.sectors.reduce((best, s) => (
        s.closeHeat != null && (!best || s.closeHeat > best.closeHeat) ? s : best
    ), null);
    const coldest = tape.sectors.reduce((worst, s) => (
        s.closeHeat != null && (!worst || s.closeHeat < worst.closeHeat) ? s : worst
    ), null);

    return {
        captureCount: tape.captureCount,
        dayCount: tape.dayCount,
        granularity: tape.granularity,
        leadershipChanges: leadership.changes,
        distinctLeaders: leadership.distinct,
        avgDispersion: dispersions.length
            ? dispersions.reduce((a, b) => a + b, 0) / dispersions.length
            : null,
        topPair,
        hottest: hottest ? { etf: hottest.etf, sector_name: hottest.sector_name, heat: hottest.closeHeat } : null,
        coldest: coldest ? { etf: coldest.etf, sector_name: coldest.sector_name, heat: coldest.closeHeat } : null,
    };
}

/* ── Tape geometry (pure math so it is testable) ─────────────────── */

export const TAPE_LAYOUT = {
    width: 980,
    labelWidth: 168,
    padRight: 16,
    rowHeight: 24,
    rowGap: 3,
    maxCellWidth: 44,
    minCellWidth: 2,
    markLaneHeight: 22,
    axisHeight: 24,
    regimeHeight: 40,
};

export function tapeGeometry({ captureCount, sectorCount, layout = TAPE_LAYOUT, withMarks = true, withRegime = true }) {
    const available = layout.width - layout.labelWidth - layout.padRight;
    const raw = captureCount > 0 ? available / captureCount : 0;
    const cellWidth = Math.max(layout.minCellWidth, Math.min(layout.maxCellWidth, raw));
    const gridWidth = cellWidth * captureCount;
    const markLane = withMarks ? layout.markLaneHeight : 0;
    const gridTop = markLane;
    const gridHeight = sectorCount > 0
        ? sectorCount * layout.rowHeight + (sectorCount - 1) * layout.rowGap
        : 0;
    const axisTop = gridTop + gridHeight;
    const regimeTop = axisTop + layout.axisHeight;
    const regimeHeight = withRegime ? layout.regimeHeight : 0;
    return {
        cellWidth,
        gridWidth,
        gridLeft: layout.labelWidth,
        gridTop,
        gridHeight,
        rowHeight: layout.rowHeight,
        rowGap: layout.rowGap,
        markLane,
        axisTop,
        axisHeight: layout.axisHeight,
        regimeTop,
        regimeHeight,
        width: layout.labelWidth + gridWidth + layout.padRight,
        height: regimeTop + regimeHeight,
    };
}

export function rowY(index, geometry) {
    return geometry.gridTop + index * (geometry.rowHeight + geometry.rowGap);
}

export function columnX(index, geometry) {
    return geometry.gridLeft + index * geometry.cellWidth;
}

/**
 * Axis tick columns. Multi-day windows tick on the first column of each
 * trading day; single-day windows tick evenly. Labels are formatted by the
 * renderer, which owns timezone display.
 */
export function tapeAxisTicks(captures, { maxTicks = 8 } = {}) {
    if (!captures || !captures.length) return [];
    const days = new Set(captures.map((c) => c.dayKey));
    if (days.size > 1) {
        const seen = new Set();
        const ticks = [];
        captures.forEach((capture, index) => {
            if (seen.has(capture.dayKey)) return;
            seen.add(capture.dayKey);
            ticks.push({ index, ms: capture.ms, dayKey: capture.dayKey, kind: 'day' });
        });
        if (ticks.length <= maxTicks) return ticks;
        const stride = Math.ceil(ticks.length / maxTicks);
        return ticks.filter((_, i) => i % stride === 0 || i === ticks.length - 1);
    }
    const count = Math.min(maxTicks, captures.length);
    const stride = Math.max(1, Math.floor((captures.length - 1) / Math.max(1, count - 1)));
    const ticks = [];
    for (let i = 0; i < captures.length; i += stride) {
        ticks.push({ index: i, ms: captures[i].ms, dayKey: captures[i].dayKey, kind: 'time' });
    }
    const lastIndex = captures.length - 1;
    if (ticks[ticks.length - 1].index !== lastIndex) {
        ticks.push({ index: lastIndex, ms: captures[lastIndex].ms, dayKey: captures[lastIndex].dayKey, kind: 'time' });
    }
    return ticks;
}

/* ── Sector constituents: which company moved the sector ─────────────
   The atlas explains rotation between sectors. This explains it inside one:
   each top holding's weighted share of the sector's move for the latest
   completed session. Contribution is in percentage points of the fund, so the
   figures are additive and a small name with a big move can outrank a large
   name that sat still.

   The price basis is change against the prior close, so during market hours
   this is today's move so far and after the bell it is the completed session.
   Label it from the quote timestamp, never as a fixed "session". It is a
   separate measurement from the intraday heat score: never merge the two. */

/** Reads one sector out of the /api/sector/constituents payload. */
export function sectorConstituents(payload, etf) {
    if (!payload || !payload.sectors || !etf) return null;
    const entry = payload.sectors[etf];
    if (!entry || !Array.isArray(entry.holdings) || !entry.holdings.length) return null;

    const holdings = entry.holdings.map((h) => ({
        symbol: h.symbol,
        name: h.name,
        weight: Number(h.weight),
        changePct: h.change_pct == null ? null : Number(h.change_pct),
        contributionPp: h.contribution_pp == null ? null : Number(h.contribution_pp),
    }));

    const priced = Boolean(payload.priced) && holdings.some((h) => h.contributionPp != null);
    if (priced) {
        // Ranked by absolute contribution: the question is who moved the
        // sector, and a heavy drag outranks a light gain either way.
        holdings.sort((a, b) => Math.abs(b.contributionPp ?? 0) - Math.abs(a.contributionPp ?? 0));
    } else {
        holdings.sort((a, b) => b.weight - a.weight);
    }

    const contributions = holdings.filter((h) => h.contributionPp != null);
    const maxAbs = contributions.reduce((m, h) => Math.max(m, Math.abs(h.contributionPp)), 0);

    return {
        etf,
        sectorName: entry.sector_name || etf,
        etfChangePct: entry.etf_change_pct == null ? null : Number(entry.etf_change_pct),
        topWeightPct: entry.top_weight_pct == null ? null : Number(entry.top_weight_pct),
        holdings,
        priced,
        maxAbsContribution: maxAbs,
        quoteAt: payload.quote_at == null ? null : Number(payload.quote_at),
        // Why prices are missing, straight from the backend, so an empty panel
        // is diagnosable instead of ambiguous.
        reason: payload.reason || null,
        holdingsAsOf: payload.holdings_as_of || null,
    };
}

/** Bar width as a share of the widest contributor in the same sector. */
export function contributionShare(holding, maxAbs) {
    if (!holding || holding.contributionPp == null || !maxAbs) return 0;
    return Math.min(1, Math.abs(holding.contributionPp) / maxAbs);
}

export function formatContribution(pp) {
    if (pp == null || !Number.isFinite(Number(pp))) return '—';
    const value = Number(pp);
    const rounded = Math.abs(value) < 0.005 ? 0 : value;
    return `${rounded > 0 ? '+' : rounded < 0 ? '' : ''}${rounded.toFixed(2)}pp`;
}

/**
 * One sentence a member can act on: who drove the sector, and whether the top
 * five explain the move at all. Returns null when there is no price data.
 */
export function describeConstituents(view) {
    if (!view || !view.priced) return null;
    const ranked = view.holdings.filter((h) => h.contributionPp != null);
    if (!ranked.length) return null;
    const lead = ranked[0];
    const direction = lead.contributionPp > 0 ? 'lifted' : lead.contributionPp < 0 ? 'dragged' : 'left flat';
    const sum = ranked.reduce((total, h) => total + h.contributionPp, 0);
    const fund = view.etfChangePct;
    const coverage = fund == null || Math.abs(fund) < 0.01
        ? null
        : Math.round(Math.min(1, Math.abs(sum / fund)) * 100);
    const share = coverage == null
        ? `${view.topWeightPct}% of the fund by weight`
        : `${coverage}% of the fund's ${formatSignedPct(fund)} move`;
    return `${lead.symbol} ${direction} ${view.etf} the hardest at ${formatContribution(lead.contributionPp)}. `
        + `These five account for ${share}.`;
}
