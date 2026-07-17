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

/* ── Map geometry (pure math so it is testable) ──────────────────── */

export const MAP_VIEWBOX = { width: 980, height: 640 };
export const NODE_SIZE = { width: 138, height: 74 };

/**
 * Positions n nodes on an ellipse centered in the viewBox, starting at the
 * top and moving clockwise. Returns [{x, y}] of node centers.
 */
export function nodePositions(count, viewBox = MAP_VIEWBOX) {
    const cx = viewBox.width / 2;
    const cy = viewBox.height / 2;
    const rx = viewBox.width / 2 - NODE_SIZE.width / 2 - 12;
    const ry = viewBox.height / 2 - NODE_SIZE.height / 2 - 12;
    const positions = [];
    for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
        positions.push({
            x: Math.round(cx + rx * Math.cos(angle)),
            y: Math.round(cy + ry * Math.sin(angle)),
        });
    }
    return positions;
}

/**
 * Cubic bezier path between two node centers, bowed toward the map center
 * so simultaneous edges do not overlap node boxes.
 */
export function edgePath(src, dst, viewBox = MAP_VIEWBOX) {
    const cx = viewBox.width / 2;
    const cy = viewBox.height / 2;
    const pull = 0.42;
    const c1 = { x: src.x + (cx - src.x) * pull, y: src.y + (cy - src.y) * pull };
    const c2 = { x: dst.x + (cx - dst.x) * pull, y: dst.y + (cy - dst.y) * pull };
    // Trim the start/end to the node's rectangular border plus a uniform gap,
    // so every edge starts and ends exactly at the card edge regardless of the
    // approach angle. A fixed radial distance lands inside the card for
    // horizontal approaches and outside it for vertical ones.
    const trim = (from, toward, gap) => {
        const dx = toward.x - from.x;
        const dy = toward.y - from.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const toBorder = Math.min(
            ux === 0 ? Infinity : (NODE_SIZE.width / 2) / Math.abs(ux),
            uy === 0 ? Infinity : (NODE_SIZE.height / 2) / Math.abs(uy)
        );
        const t = toBorder + gap;
        return { x: from.x + ux * t, y: from.y + uy * t };
    };
    const start = trim(src, c1, 6);
    const end = trim(dst, c2, 10);
    return `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} `
        + `C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, `
        + `${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
}

export function edgeStrokeWidth(rotationStrength) {
    return 1.1 + (Math.max(0, Math.min(100, Number(rotationStrength) || 0)) / 100) * 2.1;
}

export function edgeOpacity(confidence) {
    const c = Math.max(0, Math.min(1, Number(confidence) || 0));
    return 0.25 + c * 0.55;
}
