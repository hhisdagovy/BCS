/**
 * Sector Rotation Flow — DOM/SVG rendering (no fetch, no auth, no polling).
 * Belongs to sector-flow.html only. Kept separate from the app wiring so the
 * exact production rendering path can be exercised with fixture data in
 * tests and local previews.
 */
import * as core from '/assets/js/pages/sector-flow-core.mjs?v=20260801-v2-spacing';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(name, attrs = {}) {
    const el = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attrs)) {
        // null/undefined means "omit" so callers can build conditional
        // attributes inline without writing the string "null" into the DOM.
        if (value == null) continue;
        el.setAttribute(key, value);
    }
    return el;
}

function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
}

const ET_TIME_FMT = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true,
});
const ET_DATE_FMT = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric',
});

export function formatEtTimestamp(ms) {
    const d = new Date(ms);
    return `${ET_DATE_FMT.format(d)} · ${ET_TIME_FMT.format(d)} ET`;
}

/* ── Status header ───────────────────────────────────────────────── */

const STATE_META = {
    live: { chip: 'Live', note: '' },
    stale: { chip: 'Stale', note: 'This snapshot is more than 10 minutes old. Treat it as delayed, not current.' },
    closed: { chip: 'Market closed', note: 'Showing the most recent session snapshot.' },
};

export function renderStatus(els, { dataState, capturedAtMs, nowMs, partial }) {
    const meta = STATE_META[dataState] || STATE_META.closed;
    els.chip.dataset.state = dataState;
    els.chip.textContent = meta.chip;
    if (capturedAtMs) {
        els.updated.textContent =
            `Updated ${core.freshnessLabel(capturedAtMs, nowMs)} · ${formatEtTimestamp(capturedAtMs)}`;
    } else {
        els.updated.textContent = '';
    }
    const notes = [];
    if (meta.note) notes.push(meta.note);
    if (partial) notes.push('Partial snapshot: one or more sectors are missing from this capture.');
    els.note.textContent = notes.join(' ');
}

/* ── Overlay states (loading / empty / error) ────────────────────── */

export function renderOverlay(el, state) {
    if (!state) {
        el.hidden = true;
        clear(el);
        return;
    }
    clear(el);
    el.hidden = false;
    const box = document.createElement('div');
    box.className = 'sf-overlay-box';
    const title = document.createElement('p');
    title.className = 'sf-overlay-title';
    title.textContent = state.title;
    box.appendChild(title);
    if (state.message) {
        const message = document.createElement('p');
        message.className = 'sf-overlay-message';
        message.textContent = state.message;
        box.appendChild(message);
    }
    el.appendChild(box);
}

/* ── Rotation map ────────────────────────────────────────────────── */

function nodeAriaLabel(row) {
    return core.describeSector(row);
}

function buildNode(row, pos, { selectedEtf, onSelect, enter, enterIndex, compareMode }) {
    const { width: w, height: h } = core.NODE_SIZE;
    const tier = core.heatTier(row.heat_score);
    const lane = core.pressureLane(row.heat_score);
    const g = svgEl('g', {
        class: `sf-node sf-lane-${lane} sf-heat-${tier}${row.etf === selectedEtf ? ' sf-node-selected' : ''}${enter ? ' sf-node-enter' : ''}`,
        transform: `translate(${pos.x - w / 2}, ${pos.y - h / 2})`,
        tabindex: '0',
        role: 'button',
        'aria-label': nodeAriaLabel(row),
        'aria-pressed': row.etf === selectedEtf ? 'true' : 'false',
        'data-etf': row.etf,
    });
    if (enter) g.style.animationDelay = `${enterIndex * 40}ms`;
    g.appendChild(svgEl('rect', { class: 'sf-node-box', width: w, height: h, rx: 8 }));
    g.appendChild(svgEl('rect', { class: 'sf-node-direction-bar', width: 3, height: h - 16, x: 0, y: 8, rx: 1.5 }));

    const etf = svgEl('text', { class: 'sf-node-etf', x: 12, y: 20 });
    etf.textContent = row.etf;
    g.appendChild(etf);

    const heat = svgEl('text', { class: 'sf-node-heat', x: w - 12, y: 20, 'text-anchor': 'end' });
    heat.textContent = `${core.pressureSymbol(row.heat_score)} ${core.formatHeat(row.heat_score)}`;
    g.appendChild(heat);

    const name = svgEl('text', { class: 'sf-node-name', x: 12, y: 36 });
    name.textContent = core.SECTOR_SHORT_NAMES[row.etf] || row.sector_name;
    g.appendChild(name);

    const metric = svgEl('text', { class: 'sf-node-rel', x: 12, y: 55 });
    const metricValue = compareMode === 'absolute' ? row.sector_return_pct : row.relative_return_pct;
    metric.textContent = `${compareMode === 'absolute' ? 'RETURN' : 'VS SPY'} ${core.formatSignedPct(metricValue)}`;
    g.appendChild(metric);

    const conf = svgEl('text', { class: 'sf-node-conf', x: w - 12, y: 55, 'text-anchor': 'end' });
    conf.textContent = core.formatConfidence(row.confidence);
    g.appendChild(conf);

    const confidence = Math.max(0, Math.min(1, Number(row.confidence) || 0));
    g.appendChild(svgEl('rect', { class: 'sf-node-conf-track', x: w - 53, y: 61, width: 41, height: 3, rx: 1.5 }));
    g.appendChild(svgEl('rect', { class: 'sf-node-conf-fill', x: w - 53, y: 61, width: (41 * confidence).toFixed(1), height: 3, rx: 1.5 }));

    const select = () => onSelect && onSelect(row.etf);
    g.addEventListener('click', select);
    g.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            select();
        }
    });
    return g;
}

function buildEdge(edge, positionByEtf, tooltip, index, total) {
    const src = positionByEtf[edge.source_etf];
    const dst = positionByEtf[edge.destination_etf];
    if (!src || !dst) return null;
    const laneOffset = (index - (total - 1) / 2) * 24;
    const d = core.edgePath(src, dst, core.MAP_VIEWBOX, laneOffset);
    const path = svgEl('path', {
        class: 'sf-edge',
        d,
        'stroke-width': core.edgeStrokeWidth(edge.rotation_strength).toFixed(2),
        opacity: core.edgeOpacity(edge.confidence).toFixed(2),
        'marker-end': 'url(#sf-arrow)',
        fill: 'none',
        tabindex: '0',
        role: 'img',
        'aria-label': core.describeEdge(edge),
        'data-edge': `${edge.source_etf}-${edge.destination_etf}`,
    });
    const show = (event) => tooltip.show(core.describeEdge(edge), event);
    path.addEventListener('mousemove', show);
    path.addEventListener('mouseleave', tooltip.hide);
    path.addEventListener('focus', () => tooltip.showPinned(core.describeEdge(edge)));
    path.addEventListener('blur', tooltip.hide);

    // Flow layer: dots drifting along the same path, source toward target.
    const flow = svgEl('path', {
        class: 'sf-edge-flow',
        d,
        'stroke-width': Math.max(1.4, core.edgeStrokeWidth(edge.rotation_strength) * 0.8).toFixed(2),
        fill: 'none',
        'aria-hidden': 'true',
    });

    const group = svgEl('g', {
        class: 'sf-edge-group',
        'data-source': edge.source_etf,
        'data-destination': edge.destination_etf,
    });
    group.append(path, flow);
    return group;
}

function buildMapFrame(svg) {
    const laneWidth = core.MAP_VIEWBOX.width / 3;
    const lanes = [
        { id: 'outflow', title: 'OUTFLOW PRESSURE', sub: 'Estimated sources', x: 0 },
        { id: 'neutral', title: 'BALANCED', sub: 'Inside neutral band', x: laneWidth },
        { id: 'inflow', title: 'INFLOW PRESSURE', sub: 'Estimated destinations', x: laneWidth * 2 },
    ];
    const layer = svgEl('g', { class: 'sf-map-frame', 'aria-hidden': 'true' });
    lanes.forEach((lane) => {
        layer.appendChild(svgEl('rect', {
            class: `sf-map-lane sf-map-lane-${lane.id}`,
            x: lane.x + 7,
            y: 7,
            width: laneWidth - 14,
            height: core.MAP_VIEWBOX.height - 14,
            rx: 10,
        }));
        const title = svgEl('text', {
            class: `sf-map-lane-title sf-map-lane-title-${lane.id}`,
            x: lane.x + laneWidth / 2,
            y: 34,
            'text-anchor': 'middle',
        });
        title.textContent = lane.title;
        layer.appendChild(title);
        const sub = svgEl('text', {
            class: 'sf-map-lane-sub',
            x: lane.x + laneWidth / 2,
            y: 52,
            'text-anchor': 'middle',
        });
        sub.textContent = lane.sub;
        layer.appendChild(sub);
    });
    const order = svgEl('text', {
        class: 'sf-map-order-note',
        x: core.MAP_VIEWBOX.width / 2,
        y: 79,
        'text-anchor': 'middle',
    });
    order.textContent = 'HIGHER ROWS LEAD SPY WITHIN EACH PRESSURE GROUP';
    layer.appendChild(order);
    svg.appendChild(layer);
}

function applyMapEmphasis(svg, etf) {
    const active = Boolean(etf);
    svg.classList.toggle('sf-map-emphasis', active);
    const relatedEtfs = new Set(etf ? [etf] : []);
    svg.querySelectorAll('.sf-edge-group').forEach((group) => {
        const related = group.dataset.source === etf || group.dataset.destination === etf;
        group.classList.toggle('sf-edge-related', active && related);
        if (related) {
            relatedEtfs.add(group.dataset.source);
            relatedEtfs.add(group.dataset.destination);
        }
    });
    svg.querySelectorAll('.sf-node').forEach((node) => {
        node.classList.toggle('sf-node-related', active && relatedEtfs.has(node.dataset.etf));
    });
}

export function createTooltip(el, container) {
    return {
        show(text, event) {
            el.textContent = text;
            el.hidden = false;
            const bounds = container.getBoundingClientRect();
            const x = Math.min(event.clientX - bounds.left + 14, bounds.width - el.offsetWidth - 8);
            const y = Math.max(event.clientY - bounds.top - el.offsetHeight - 10, 4);
            el.style.left = `${Math.max(4, x)}px`;
            el.style.top = `${y}px`;
        },
        showPinned(text) {
            el.textContent = text;
            el.hidden = false;
            el.style.left = '50%';
            el.style.top = '8px';
        },
        hide: () => { el.hidden = true; el.style.left = ''; el.style.top = ''; },
    };
}

export function renderMap(svg, tooltip, {
    rows, edges, selectedEtf, animate, onSelect, enter,
    flowFilter = 'top3', compareMode = 'relative',
}) {
    const previousFocus = document.activeElement && svg.contains(document.activeElement)
        ? (document.activeElement.dataset.etf || document.activeElement.dataset.edge)
        : null;
    clear(svg);
    svg.setAttribute('viewBox', `0 0 ${core.MAP_VIEWBOX.width} ${core.MAP_VIEWBOX.height}`);
    svg.classList.toggle('sf-edges-animated', Boolean(animate));

    const defs = svgEl('defs');
    const marker = svgEl('marker', {
        id: 'sf-arrow', viewBox: '0 0 10 10', refX: '7', refY: '5',
        markerWidth: '8', markerHeight: '8', orient: 'auto-start-reverse',
        markerUnits: 'userSpaceOnUse',
    });
    marker.appendChild(svgEl('path', {
        d: 'M 1.5 1.5 L 7.5 5 L 1.5 8.5', class: 'sf-arrowhead',
        fill: 'none', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    }));
    defs.appendChild(marker);
    svg.appendChild(defs);
    buildMapFrame(svg);

    const ordered = core.sortedByHeat(rows);
    const positionByEtf = core.flowMapPositions(ordered);
    const visibleEdges = core.filterFlowEdges(edges, { mode: flowFilter, selectedEtf });

    const edgeLayer = svgEl('g', { class: `sf-edge-layer${enter ? ' sf-edge-layer-enter' : ''}` });
    visibleEdges.forEach((edge, index) => {
        const path = buildEdge(edge, positionByEtf, tooltip, index, visibleEdges.length);
        if (path) edgeLayer.appendChild(path);
    });
    svg.appendChild(edgeLayer);

    const nodeLayer = svgEl('g', { class: 'sf-node-layer' });
    ordered.forEach((row, i) => {
        nodeLayer.appendChild(buildNode(row, positionByEtf[row.etf], {
            selectedEtf, onSelect, enter, enterIndex: i, compareMode,
        }));
    });
    svg.appendChild(nodeLayer);

    svg.querySelectorAll('.sf-node').forEach((node) => {
        node.addEventListener('mouseenter', () => applyMapEmphasis(svg, node.dataset.etf));
        node.addEventListener('mouseleave', () => applyMapEmphasis(svg, null));
        node.addEventListener('focus', () => applyMapEmphasis(svg, node.dataset.etf));
        node.addEventListener('blur', () => applyMapEmphasis(svg, null));
    });
    applyMapEmphasis(svg, null);

    if (previousFocus) {
        const again = svg.querySelector(`[data-etf="${previousFocus}"], [data-edge="${previousFocus}"]`);
        if (again) again.focus({ preventScroll: true });
    }
}

/* ── Side panels ─────────────────────────────────────────────────── */

function heatBadge(row) {
    const badge = document.createElement('span');
    badge.className = `sf-badge sf-heat-${core.heatTier(row.heat_score)}`;
    badge.textContent = core.formatHeat(row.heat_score);
    const sr = document.createElement('span');
    sr.className = 'sf-visually-hidden';
    sr.textContent = ` ${core.heatDirectionLabel(row.heat_score)}`;
    badge.appendChild(sr);
    return badge;
}

function markEnter(el, index) {
    el.classList.add('sf-enter');
    el.style.animationDelay = `${index * 30}ms`;
}

function flowListItem(row, onSelect, selectedEtf) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `sf-flow-item${row.etf === selectedEtf ? ' sf-flow-selected' : ''}`;
    button.setAttribute('aria-label', core.describeSector(row));
    button.setAttribute('aria-pressed', row.etf === selectedEtf ? 'true' : 'false');
    button.addEventListener('click', () => onSelect && onSelect(row.etf));

    const sector = document.createElement('span');
    sector.className = 'sf-flow-sector';
    const etf = document.createElement('span');
    etf.className = 'sf-flow-etf';
    etf.textContent = row.etf;
    const name = document.createElement('span');
    name.className = 'sf-flow-name';
    name.textContent = core.SECTOR_SHORT_NAMES[row.etf] || row.sector_name;
    sector.append(etf, name);

    const momentum = document.createElement('span');
    momentum.className = `sf-flow-momentum sf-flow-${core.pressureLane(row.heat_score)}`;
    momentum.textContent = `${core.pressureSymbol(row.heat_score)} ${core.formatHeat(row.heat_score)}`;
    const rel = document.createElement('span');
    rel.className = 'sf-flow-rel';
    rel.textContent = core.formatSignedPct(row.relative_return_pct);
    const confidence = document.createElement('span');
    confidence.className = 'sf-flow-confidence';
    confidence.textContent = core.formatConfidence(row.confidence);
    confidence.style.setProperty('--sf-confidence', `${Math.round((Number(row.confidence) || 0) * 100)}%`);

    button.append(sector, momentum, rel, confidence);
    li.appendChild(button);
    return li;
}

export function renderFlowLists(inflowsEl, outflowsEl, rows, onSelect, enter, {
    sort = 'pressure', selectedEtf = null,
} = {}) {
    clear(inflowsEl);
    clear(outflowsEl);
    const inflows = core.rankedPressureRows(rows, 'inflow', sort, 5);
    const outflows = core.rankedPressureRows(rows, 'outflow', sort, 5);
    inflows.forEach((row, i) => {
        const li = flowListItem(row, onSelect, selectedEtf);
        if (enter) markEnter(li, i);
        inflowsEl.appendChild(li);
    });
    outflows.forEach((row, i) => {
        const li = flowListItem(row, onSelect, selectedEtf);
        if (enter) markEnter(li, i);
        outflowsEl.appendChild(li);
    });
    if (!inflows.length) inflowsEl.appendChild(emptyItem('No sector clears the inflow threshold.'));
    if (!outflows.length) outflowsEl.appendChild(emptyItem('No sector clears the outflow threshold.'));
}

function emptyItem(text) {
    const li = document.createElement('li');
    li.className = 'sf-empty-item';
    li.textContent = text;
    return li;
}

function snapshotItem(label, value, meta, tone = '') {
    const item = document.createElement('div');
    item.className = `sf-snapshot-item${tone ? ` sf-snapshot-${tone}` : ''}`;
    const labelEl = document.createElement('span');
    labelEl.className = 'sf-snapshot-label';
    labelEl.textContent = label;
    const valueEl = document.createElement('strong');
    valueEl.className = 'sf-snapshot-value';
    valueEl.textContent = value;
    const metaEl = document.createElement('span');
    metaEl.className = 'sf-snapshot-meta';
    metaEl.textContent = meta;
    item.append(labelEl, valueEl, metaEl);
    return item;
}

export function renderSnapshotSummary(el, rows, edges) {
    clear(el);
    const summary = core.liveSnapshotSummary(rows, edges);
    if (!summary) {
        el.appendChild(snapshotItem('Rotation state', 'Awaiting data', 'No validated snapshot'));
        return;
    }
    el.append(
        snapshotItem('Rotation state', summary.regime, `${rows.length} sectors scored`),
        snapshotItem('Momentum leader', `${core.pressureSymbol(summary.leader.heat_score)} ${summary.leader.etf} ${core.formatHeat(summary.leader.heat_score)}`,
            `${core.formatSignedPct(summary.leader.relative_return_pct)} vs SPY`, 'positive'),
        snapshotItem('Momentum laggard', `${core.pressureSymbol(summary.laggard.heat_score)} ${summary.laggard.etf} ${core.formatHeat(summary.laggard.heat_score)}`,
            `${core.formatSignedPct(summary.laggard.relative_return_pct)} vs SPY`, 'negative'),
        snapshotItem('Model quality', summary.avgConfidence == null ? 'Unavailable' : core.formatConfidence(summary.avgConfidence),
            `${summary.routeCount} active directional routes`),
    );
}

/* ── Sector detail ───────────────────────────────────────────────── */

function detailRow(label, value) {
    const div = document.createElement('div');
    div.className = 'sf-detail-row';
    const dt = document.createElement('span');
    dt.className = 'sf-detail-label';
    dt.textContent = label;
    const dd = document.createElement('span');
    dd.className = 'sf-detail-value';
    dd.textContent = value;
    div.append(dt, dd);
    return div;
}

/* ── Constituents: which company moved the sector ────────────────── */

const CONSTITUENT_DATE = typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
    : null;
const CONSTITUENT_STAMP = typeof Intl !== 'undefined'
    ? new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit',
    })
    : null;

function constituentDate(iso) {
    if (!iso || !CONSTITUENT_DATE) return iso || '';
    const ms = new Date(`${iso}T12:00:00Z`).getTime();
    return Number.isFinite(ms) ? CONSTITUENT_DATE.format(new Date(ms)) : iso;
}

/** Quote timestamps arrive as unix seconds. */
function constituentStamp(seconds) {
    if (!seconds || !CONSTITUENT_STAMP) return null;
    const ms = Number(seconds) * 1000;
    return Number.isFinite(ms) ? `${CONSTITUENT_STAMP.format(new Date(ms))} ET` : null;
}

function constituentRow(holding, view) {
    const row = document.createElement('li');
    const positive = (holding.contributionPp ?? 0) > 0;
    row.className = `sf-con-row${holding.contributionPp == null ? '' : positive ? ' sf-con-pos' : ' sf-con-neg'}`;

    const symbol = document.createElement('span');
    symbol.className = 'sf-con-symbol';
    symbol.textContent = holding.symbol;

    const weight = document.createElement('span');
    weight.className = 'sf-con-weight';
    weight.textContent = `${holding.weight.toFixed(1)}%`;

    const change = document.createElement('span');
    change.className = 'sf-con-change';
    change.textContent = holding.changePct == null ? '—' : core.formatSignedPct(holding.changePct);

    // The bar is a redundant encoding of the number beside it, never the only
    // way to read the row.
    const track = document.createElement('span');
    track.className = 'sf-con-track';
    const bar = document.createElement('span');
    bar.className = 'sf-con-bar';
    bar.style.width = `${(core.contributionShare(holding, view.maxAbsContribution) * 100).toFixed(1)}%`;
    track.appendChild(bar);

    const contribution = document.createElement('span');
    contribution.className = 'sf-con-contribution';
    contribution.textContent = core.formatContribution(holding.contributionPp);

    row.append(symbol, weight, change, track, contribution);
    row.title = holding.contributionPp == null
        ? `${holding.name} (${holding.symbol}): ${holding.weight.toFixed(1)}% of ${view.etf}.`
        : `${holding.name} (${holding.symbol}): ${holding.weight.toFixed(1)}% of ${view.etf}, `
            + `moved ${core.formatSignedPct(holding.changePct)}, worth `
            + `${core.formatContribution(holding.contributionPp)} of the fund's move.`;
    return row;
}

/**
 * Top holdings for one sector, with each name's contribution to the sector's
 * last completed session. Renders nothing when the payload has no such sector,
 * so a missing dataset degrades to the detail panel as it was.
 */
export function renderConstituents(el, payload, etf) {
    clear(el);
    const view = core.sectorConstituents(payload, etf);
    if (!view) return;

    const head = document.createElement('div');
    head.className = 'sf-con-head';
    const title = document.createElement('span');
    title.className = 'sf-con-title';
    title.textContent = 'Inside the fund';
    const basis = document.createElement('span');
    basis.className = 'sf-con-basis';
    const stamp = constituentStamp(view.quoteAt);
    basis.textContent = view.priced
        ? (stamp ? `Quotes ${stamp}` : 'Latest quotes')
        : 'Weights only';
    head.append(title, basis);
    el.appendChild(head);

    const legend = document.createElement('div');
    legend.className = 'sf-con-legend';
    legend.setAttribute('aria-hidden', 'true');
    // Short labels on purpose: these headers sit above narrow numeric columns,
    // and the note underneath carries the full wording.
    for (const [text, cls] of [['Name', 'sf-con-symbol'], ['Wt', 'sf-con-weight'],
        ['Move', 'sf-con-change'], ['', 'sf-con-track'], ['Contrib', 'sf-con-contribution']]) {
        const cell = document.createElement('span');
        cell.className = cls;
        cell.textContent = text;
        legend.appendChild(cell);
    }
    el.appendChild(legend);

    const list = document.createElement('ul');
    list.className = 'sf-con-list';
    list.setAttribute('aria-label', `Top ${view.holdings.length} holdings of ${view.etf}`);
    for (const holding of view.holdings) list.appendChild(constituentRow(holding, view));
    el.appendChild(list);

    const summary = core.describeConstituents(view);
    const note = document.createElement('p');
    note.className = 'sf-con-note';
    note.textContent = summary
        ? `${summary} Published weights as of ${constituentDate(view.holdingsAsOf)}. `
            + 'Contribution is weight times price change against the prior close, '
            + 'not a measure of money entering or leaving the fund.'
        : `Top ${view.holdings.length} holdings by published weight, as of `
            + `${constituentDate(view.holdingsAsOf)}. `
            + 'Price data unavailable, so no contribution is shown.';
    el.appendChild(note);
}

function detailMetric(label, value, tone = '') {
    const metric = document.createElement('div');
    metric.className = `sf-detail-metric${tone ? ` sf-detail-${tone}` : ''}`;
    const valueEl = document.createElement('strong');
    valueEl.textContent = value;
    const labelEl = document.createElement('span');
    labelEl.textContent = label;
    metric.append(valueEl, labelEl);
    return metric;
}

export function renderDetail(el, row, timeframeLabel, animate, {
    edges = [], onInspectHistory = null,
} = {}) {
    clear(el);
    el.classList.remove('sf-detail-anim');
    if (animate) {
        void el.offsetWidth;
        el.classList.add('sf-detail-anim');
    }
    if (!row) {
        const hint = document.createElement('p');
        hint.className = 'sf-detail-hint';
        hint.textContent = 'Select a sector on the map or in the list to see its full breakdown.';
        el.appendChild(hint);
        return;
    }
    const head = document.createElement('div');
    head.className = 'sf-detail-head';
    const identity = document.createElement('span');
    identity.className = 'sf-detail-identity';
    const ticker = document.createElement('strong');
    ticker.className = 'sf-detail-ticker';
    ticker.textContent = row.etf;
    const title = document.createElement('span');
    title.className = 'sf-detail-title';
    title.textContent = row.sector_name;
    identity.append(ticker, title);
    const pressure = document.createElement('span');
    pressure.className = `sf-detail-pressure sf-detail-${core.pressureLane(row.heat_score)}`;
    pressure.textContent = `${core.pressureSymbol(row.heat_score)} ${core.heatDirectionLabel(row.heat_score)}`;
    head.append(identity, pressure);
    el.appendChild(head);

    const readout = document.createElement('p');
    readout.className = 'sf-detail-readout';
    readout.textContent = core.sectorReadout(row, timeframeLabel);
    el.appendChild(readout);

    const metrics = document.createElement('div');
    metrics.className = 'sf-detail-metrics';
    metrics.append(
        detailMetric('Rotation momentum', `${core.pressureSymbol(row.heat_score)} ${core.formatHeat(row.heat_score)}`, core.pressureLane(row.heat_score)),
        detailMetric('Vs SPY', core.formatSignedPct(row.relative_return_pct)),
        detailMetric('Sector return', core.formatSignedPct(row.sector_return_pct)),
        detailMetric('Last price', row.price == null ? '—' : `$${Number(row.price).toFixed(2)}`),
    );
    el.appendChild(metrics);

    const confidence = document.createElement('div');
    confidence.className = 'sf-detail-confidence';
    const confidenceHead = document.createElement('div');
    confidenceHead.className = 'sf-detail-confidence-head';
    const confidenceLabel = document.createElement('span');
    confidenceLabel.textContent = 'Model confidence';
    const confidenceValue = document.createElement('strong');
    confidenceValue.textContent = core.formatConfidence(row.confidence);
    confidenceHead.append(confidenceLabel, confidenceValue);
    const confidenceTrack = document.createElement('span');
    confidenceTrack.className = 'sf-detail-confidence-track';
    const confidenceFill = document.createElement('span');
    confidenceFill.className = 'sf-detail-confidence-fill';
    confidenceFill.style.width = `${Math.round(Math.max(0, Math.min(1, Number(row.confidence) || 0)) * 100)}%`;
    confidenceTrack.appendChild(confidenceFill);
    confidence.append(confidenceHead, confidenceTrack);
    el.appendChild(confidence);

    const grid = document.createElement('div');
    grid.className = 'sf-detail-grid';
    grid.append(
        detailRow('Window', timeframeLabel),
        detailRow('SPY return', core.formatSignedPct(row.spy_return_pct)),
        detailRow('Volume ratio', row.volume_ratio == null ? '—' : `${Number(row.volume_ratio).toFixed(2)}×`),
        detailRow('Directional pressure', Number(row.directional_pressure ?? 0).toFixed(2)),
        detailRow('Data status', String(row.data_status || 'ok')),
    );
    el.appendChild(grid);

    const related = core.topEdges((edges || []).filter((edge) =>
        edge.source_etf === row.etf || edge.destination_etf === row.etf), 3);
    const routes = document.createElement('div');
    routes.className = 'sf-detail-routes';
    const routesTitle = document.createElement('span');
    routesTitle.className = 'sf-detail-section-label';
    routesTitle.textContent = 'Connected routes';
    routes.appendChild(routesTitle);
    if (!related.length) {
        const empty = document.createElement('p');
        empty.className = 'sf-detail-route-empty';
        empty.textContent = 'No directional route clears the model threshold for this sector.';
        routes.appendChild(empty);
    } else {
        const list = document.createElement('ul');
        list.className = 'sf-detail-route-list';
        related.forEach((edge) => {
            const item = document.createElement('li');
            const route = document.createElement('strong');
            route.textContent = `${edge.source_etf} → ${edge.destination_etf}`;
            const meta = document.createElement('span');
            meta.textContent = `Magnitude ${Math.round(Number(edge.rotation_strength) || 0)} · Confidence ${core.formatConfidence(edge.confidence)}`;
            item.append(route, meta);
            list.appendChild(item);
        });
        routes.appendChild(list);
    }
    el.appendChild(routes);

    const history = document.createElement('button');
    history.type = 'button';
    history.className = 'sf-detail-history';
    history.textContent = 'Inspect historical trend';
    history.addEventListener('click', () => onInspectHistory && onInspectHistory(row.etf));
    el.appendChild(history);
}

/* ── Mobile ranked list + top relationships ──────────────────────── */

export function renderRankList(el, rows, selectedEtf, onSelect, enter) {
    clear(el);
    const ordered = core.sortedByHeat(rows);
    ordered.forEach((row, index) => {
        const li = document.createElement('li');
        if (enter) markEnter(li, index);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `sf-rank-item${row.etf === selectedEtf ? ' sf-rank-selected' : ''}`;
        button.dataset.etf = row.etf;
        button.setAttribute('aria-label', core.describeSector(row));
        button.setAttribute('aria-expanded', row.etf === selectedEtf ? 'true' : 'false');
        button.addEventListener('click', () => onSelect && onSelect(row.etf));

        const rank = document.createElement('span');
        rank.className = 'sf-rank-num';
        rank.textContent = String(index + 1);
        const name = document.createElement('span');
        name.className = 'sf-rank-name';
        name.textContent = row.sector_name;
        const etf = document.createElement('span');
        etf.className = 'sf-rank-etf';
        etf.textContent = row.etf;
        const rel = document.createElement('span');
        rel.className = 'sf-rank-rel';
        rel.textContent = core.formatSignedPct(row.relative_return_pct);

        button.append(rank, name, etf, rel, heatBadge(row));
        li.appendChild(button);
        el.appendChild(li);
    });
}

/* ═══════════════════════════════════════════════════════════════════
   Rotation Atlas renderers.

   Encoding rules held here on purpose:
   - Heat is polarity, so the tape and the timeframe strip use one diverging
     ramp with a neutral gray midpoint (colors in CSS, keyed by heat tier).
   - Matrix persistence is magnitude, so it uses one sequential gold ramp.
   - Signal marks are annotation, not data, so they wear the brand accent and
     never a heat color.
   Every cell carries its numbers in a hover tooltip and a focus label, and a
   table view mirrors the tape, so nothing is encoded by color alone.
   ═══════════════════════════════════════════════════════════════════ */

const ET_DAY_SHORT_FMT = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric',
});
const ET_CLOCK_FMT = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true,
});

export function formatEtDay(ms) {
    return ET_DAY_SHORT_FMT.format(new Date(ms));
}

export function formatEtClock(ms) {
    return ET_CLOCK_FMT.format(new Date(ms)).replace(' ', '');
}

function tickLabel(tick) {
    return tick.kind === 'day' ? formatEtDay(tick.ms) : formatEtClock(tick.ms);
}

/* ── Heat tape ───────────────────────────────────────────────────── */

function buildTapeRow(sector, index, geometry, { tape, selectedEtf, onSelect, tooltip }) {
    const y = core.rowY(index, geometry);
    const group = svgEl('g', {
        class: `sf-tape-row${sector.etf === selectedEtf ? ' sf-tape-row-selected' : ''}`,
        'data-etf': sector.etf,
    });

    const label = svgEl('text', {
        class: 'sf-tape-label', x: geometry.gridLeft - 10, y: y + geometry.rowHeight / 2 + 4,
        'text-anchor': 'end', tabindex: '0', role: 'button',
        'aria-label': core.tapeRowSummary(sector, tape.granularity),
        'aria-pressed': sector.etf === selectedEtf ? 'true' : 'false',
        'data-etf-label': sector.etf,
    });
    label.textContent = core.tapeLabel(sector);
    const select = () => onSelect && onSelect(sector.etf);
    label.addEventListener('click', select);
    label.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            select();
        }
    });
    label.addEventListener('focus', () => tooltip.showPinned(core.tapeRowSummary(sector, tape.granularity)));
    label.addEventListener('blur', tooltip.hide);
    group.appendChild(label);

    // One rect per column. Gapless on purpose: this is a continuous tape, so a
    // spacer between cells would read as missing captures.
    sector.cells.forEach((cell, columnIndex) => {
        const x = core.columnX(columnIndex, geometry);
        const rect = svgEl('rect', {
            class: cell
                ? `sf-tape-cell sf-tape-${cell.tier}${cell.degraded ? ' sf-tape-degraded' : ''}`
                : 'sf-tape-cell sf-tape-gap',
            x: x.toFixed(2), y, width: Math.max(0.8, geometry.cellWidth).toFixed(2), height: geometry.rowHeight,
        });
        if (cell) {
            const text = core.describeTapeCell(sector, cell, tape.granularity);
            rect.addEventListener('mousemove', (event) => tooltip.show(
                `${formatTapeStamp(cell.ms, tape.granularity)} · ${text}`, event
            ));
            rect.addEventListener('mouseleave', tooltip.hide);
        }
        group.appendChild(rect);
    });

    // Selection is a frame around the row, not a stroke on every cell: at a few
    // pixels per cell, per-cell strokes turn the row into stripes and read as
    // missing data.
    if (sector.etf === selectedEtf) {
        group.appendChild(svgEl('rect', {
            class: 'sf-tape-row-frame', fill: 'none', rx: 2,
            x: (geometry.gridLeft - 1).toFixed(2), y: y - 1,
            width: (geometry.gridWidth + 2).toFixed(2), height: geometry.rowHeight + 2,
        }));
    }

    return group;
}

function formatTapeStamp(ms, granularity) {
    return granularity === 'daily' ? formatEtDay(ms) : `${formatEtDay(ms)} ${formatEtClock(ms)} ET`;
}

function buildSignalMarks(marks, geometry, tooltip) {
    const layer = svgEl('g', { class: 'sf-tape-marks' });
    if (!marks.length) return layer;
    const baseline = geometry.markLane - 4;
    for (const mark of marks) {
        const x = core.columnX(mark.captureIndex, geometry) + geometry.cellWidth / 2;
        const group = svgEl('g', {
            class: `sf-tape-mark${mark.broad ? ' sf-tape-mark-broad' : ''}`,
            tabindex: '0', role: 'img',
            'aria-label': core.describeSignalMark(mark),
        });
        // Fixed 10px pin so overlapping alerts stay legible; a 2px surface ring
        // separates marks that land on adjacent columns.
        group.appendChild(svgEl('path', {
            class: 'sf-tape-mark-pin',
            d: `M ${(x - 5).toFixed(2)} ${baseline - 9} L ${(x + 5).toFixed(2)} ${baseline - 9} L ${x.toFixed(2)} ${baseline} Z`,
        }));
        group.appendChild(svgEl('line', {
            class: 'sf-tape-mark-stem',
            x1: x.toFixed(2), y1: baseline, x2: x.toFixed(2), y2: geometry.axisTop,
        }));
        const label = core.describeSignalMark(mark);
        group.addEventListener('mousemove', (event) => tooltip.show(
            `${formatEtDay(mark.ms)} ${formatEtClock(mark.ms)} ET · ${label}`, event
        ));
        group.addEventListener('mouseleave', tooltip.hide);
        group.addEventListener('focus', () => tooltip.showPinned(label));
        group.addEventListener('blur', tooltip.hide);
        layer.appendChild(group);
    }
    return layer;
}

/**
 * Dispersion domain is fixed at 0 to 50 rather than scaled to the window, so
 * the strip means the same thing on a quiet day as on a violent one. Scaling to
 * the window's own max would make every day look equally dramatic.
 */
export const DISPERSION_CEILING = 50;

function buildRegimeStrip(regime, geometry, tooltip) {
    const layer = svgEl('g', { class: 'sf-regime-strip' });
    const values = regime.map((r) => r.dispersion).filter((d) => d != null);
    if (!values.length) return layer;
    const top = geometry.regimeTop + 14;
    const usable = geometry.regimeHeight - 18;

    const caption = svgEl('text', {
        class: 'sf-regime-caption', x: geometry.gridLeft - 10, y: top + usable / 2 + 4, 'text-anchor': 'end',
    });
    caption.textContent = `Dispersion 0-${DISPERSION_CEILING}`;
    layer.appendChild(caption);

    layer.appendChild(svgEl('line', {
        class: 'sf-regime-baseline',
        x1: geometry.gridLeft, y1: top + usable, x2: geometry.gridLeft + geometry.gridWidth, y2: top + usable,
    }));

    regime.forEach((point, index) => {
        if (point.dispersion == null) return;
        const height = Math.max(1, Math.min(1, point.dispersion / DISPERSION_CEILING) * usable);
        const rect = svgEl('rect', {
            class: 'sf-regime-bar',
            x: core.columnX(index, geometry).toFixed(2),
            y: (top + usable - height).toFixed(2),
            width: Math.max(0.8, geometry.cellWidth).toFixed(2),
            height: height.toFixed(2),
        });
        const text = `Dispersion ${point.dispersion.toFixed(1)}, spread ${Math.round(point.spread)} points`
            + (point.leader ? `, led by ${point.leader.sector_name}` : '');
        rect.addEventListener('mousemove', (event) => tooltip.show(text, event));
        rect.addEventListener('mouseleave', tooltip.hide);
        layer.appendChild(rect);
    });
    return layer;
}

export function renderHeatTape(svg, tooltip, { tape, regime, marks = [], selectedEtf, onSelect }) {
    clear(svg);
    if (!tape || !tape.captureCount) {
        svg.setAttribute('viewBox', '0 0 980 120');
        return null;
    }
    const geometry = core.tapeGeometry({
        captureCount: tape.captureCount,
        sectorCount: tape.sectorCount,
        withMarks: marks.length > 0,
        withRegime: Boolean(regime && regime.length),
    });
    svg.setAttribute('viewBox', `0 0 ${core.TAPE_LAYOUT.width} ${Math.ceil(geometry.height)}`);

    const rowLayer = svgEl('g', { class: 'sf-tape-rows' });
    tape.sectors.forEach((sector, index) => {
        rowLayer.appendChild(buildTapeRow(sector, index, geometry, { tape, selectedEtf, onSelect, tooltip }));
    });
    svg.appendChild(rowLayer);

    if (marks.length) svg.appendChild(buildSignalMarks(marks, geometry, tooltip));

    const axis = svgEl('g', { class: 'sf-tape-axis' });
    for (const tick of core.tapeAxisTicks(tape.captures)) {
        const x = core.columnX(tick.index, geometry);
        axis.appendChild(svgEl('line', {
            class: 'sf-tape-axis-tick', x1: x.toFixed(2), y1: geometry.axisTop,
            x2: x.toFixed(2), y2: geometry.axisTop + 4,
        }));
        const text = svgEl('text', {
            class: 'sf-tape-axis-label', x: x.toFixed(2), y: geometry.axisTop + 16,
        });
        text.textContent = tickLabel(tick);
        axis.appendChild(text);
    }
    svg.appendChild(axis);

    if (regime && regime.length) svg.appendChild(buildRegimeStrip(regime, geometry, tooltip));
    return geometry;
}

/* ── Heat legend (identity is never color alone) ─────────────────── */

const LEGEND_STEPS = [
    { tier: 'neg-3', label: '-60 and below' },
    { tier: 'neg-2', label: '-30' },
    { tier: 'neg-1', label: '-16' },
    { tier: 'neutral', label: 'neutral' },
    { tier: 'pos-1', label: '+16' },
    { tier: 'pos-2', label: '+30' },
    { tier: 'pos-3', label: '+60 and above' },
];

function legendEnd(text) {
    const span = document.createElement('span');
    span.className = 'sf-legend-end';
    span.textContent = text;
    return span;
}

export function renderHeatLegend(el) {
    clear(el);
    const scale = document.createElement('div');
    scale.className = 'sf-legend-scale';
    scale.append(legendEnd('Outflow -100'));
    for (const step of LEGEND_STEPS) {
        const swatch = document.createElement('span');
        swatch.className = `sf-legend-swatch sf-tape-${step.tier}`;
        swatch.setAttribute('role', 'img');
        swatch.setAttribute('aria-label', `Heat ${step.label}`);
        swatch.title = `Heat ${step.label}`;
        scale.appendChild(swatch);
    }
    scale.append(legendEnd('+100 Inflow'));
    el.appendChild(scale);
}

export function renderMatrixLegend(el, { granularity = 'capture' } = {}) {
    clear(el);
    const scale = document.createElement('div');
    scale.className = 'sf-legend-scale';
    const unit = granularity === 'daily' ? 'sessions' : 'captures';
    scale.append(legendEnd(`Never drawn`));
    for (let step = 1; step <= 4; step += 1) {
        const swatch = document.createElement('span');
        swatch.className = `sf-legend-swatch sf-matrix-step-${step}`;
        const label = ['under 8%', '8 to 20%', '20 to 40%', 'over 40%'][step - 1];
        swatch.setAttribute('role', 'img');
        swatch.setAttribute('aria-label', `Drawn in ${label} of ${unit}`);
        swatch.title = `Drawn in ${label} of ${unit}`;
        scale.appendChild(swatch);
    }
    scale.append(legendEnd(`Most persistent`));
    el.appendChild(scale);
}

/* ── Rotation matrix (sequential gold ramp: persistence) ─────────── */

export const MATRIX_LAYOUT = { labelWidth: 62, headerHeight: 54, pad: 8, cell: 34 };

export function renderEdgeMatrix(svg, tooltip, { matrix, granularity = 'capture', onSelect, selectedEtf }) {
    clear(svg);
    const etfs = matrix ? matrix.etfs : [];
    if (!etfs.length) {
        svg.setAttribute('viewBox', '0 0 560 120');
        return;
    }
    const { labelWidth, headerHeight, pad, cell } = MATRIX_LAYOUT;
    const gridSize = cell * etfs.length;
    const width = labelWidth + gridSize + pad;
    const height = headerHeight + gridSize + pad;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    // Column headers (destination) and row labels (source).
    etfs.forEach((etf, i) => {
        const x = labelWidth + i * cell + cell / 2;
        const header = svgEl('text', {
            class: `sf-matrix-head${etf === selectedEtf ? ' sf-matrix-head-active' : ''}`,
            x, y: headerHeight - 12, transform: `rotate(-45 ${x} ${headerHeight - 12})`,
        });
        header.textContent = etf;
        svg.appendChild(header);

        const y = headerHeight + i * cell + cell / 2 + 4;
        const rowLabel = svgEl('text', {
            class: `sf-matrix-head${etf === selectedEtf ? ' sf-matrix-head-active' : ''}`,
            x: labelWidth - 8, y, 'text-anchor': 'end',
        });
        rowLabel.textContent = etf;
        svg.appendChild(rowLabel);
    });

    for (let r = 0; r < etfs.length; r += 1) {
        for (let c = 0; c < etfs.length; c += 1) {
            const source = etfs[r];
            const destination = etfs[c];
            const x = labelWidth + c * cell;
            const y = headerHeight + r * cell;
            if (source === destination) {
                svg.appendChild(svgEl('rect', {
                    class: 'sf-matrix-diagonal', x: x + 1, y: y + 1, width: cell - 2, height: cell - 2, rx: 4,
                }));
                continue;
            }
            const data = matrix.byKey.get(`${source}>${destination}`);
            const step = core.matrixStep(data ? data.persistence : 0);
            const label = data
                ? core.describeMatrixCell(data, granularity)
                : `${source} toward ${destination}: no rotation drawn in this window`;
            // 2px surface gap between cells so adjacent fills stay separable.
            const rect = svgEl('rect', {
                class: `sf-matrix-cell sf-matrix-step-${step}`,
                x: x + 1, y: y + 1, width: cell - 2, height: cell - 2, rx: 4,
                tabindex: step > 0 ? '0' : null,
                role: step > 0 ? 'img' : null,
                'aria-label': step > 0 ? label : null,
                'data-pair': `${source}>${destination}`,
            });
            if (step > 0) {
                rect.addEventListener('mousemove', (event) => tooltip.show(label, event));
                rect.addEventListener('mouseleave', tooltip.hide);
                rect.addEventListener('focus', () => tooltip.showPinned(label));
                rect.addEventListener('blur', tooltip.hide);
                if (onSelect) rect.addEventListener('click', () => onSelect(source));
            }
            svg.appendChild(rect);

            // Direct label on the strongest cells only, never on every cell.
            if (data && data.persistence >= 0.2) {
                const text = svgEl('text', {
                    class: 'sf-matrix-value', x: x + cell / 2, y: y + cell / 2 + 4,
                });
                text.textContent = String(Math.round(data.persistence * 100));
                svg.appendChild(text);
            }
        }
    }

    const axisNote = svgEl('text', { class: 'sf-matrix-axis-note', x: 2, y: 14 });
    axisNote.textContent = 'From ↓ / To →';
    svg.appendChild(axisNote);
}

export function renderMatrixTop(el, matrix, granularity) {
    clear(el);
    const top = (matrix ? matrix.cells : []).slice(0, 5);
    if (!top.length) {
        el.appendChild(emptyItem('No rotation pair was drawn in this window.'));
        return;
    }
    const unit = granularity === 'daily' ? 'sessions' : 'captures';
    top.forEach((cell) => {
        const li = document.createElement('li');
        li.className = 'sf-pair-item';
        li.setAttribute('aria-label', core.describeMatrixCell(cell, granularity));
        const route = document.createElement('span');
        route.className = 'sf-pair-route';
        route.textContent = `${cell.source_etf} → ${cell.destination_etf}`;
        const meta = document.createElement('span');
        meta.className = 'sf-pair-meta';
        meta.textContent = `${cell.captures} ${unit} · ${Math.round(cell.persistence * 100)}% of window · avg strength ${Math.round(cell.avgStrength)}`;
        li.append(route, meta);
        el.appendChild(li);
    });
}

/* ── Timeframe agreement strip ───────────────────────────────────── */

export const TF_STRIP_LAYOUT = { width: 980, labelWidth: 78, laneHeight: 22, laneGap: 4, pad: 16, footer: 22 };

export function renderTimeframeStrip(svg, tooltip, { agreement, sectorName }) {
    clear(svg);
    if (!agreement || !agreement.captures.length) {
        svg.setAttribute('viewBox', '0 0 980 80');
        return;
    }
    const { width, labelWidth, laneHeight, laneGap, pad, footer } = TF_STRIP_LAYOUT;
    const count = agreement.captures.length;
    const available = width - labelWidth - pad;
    const cellWidth = Math.max(1, Math.min(44, available / count));
    const height = agreement.lanes.length * (laneHeight + laneGap) - laneGap + footer;
    svg.setAttribute('viewBox', `0 0 ${width} ${Math.ceil(height)}`);

    agreement.lanes.forEach((lane, laneIndex) => {
        const y = laneIndex * (laneHeight + laneGap);
        const label = svgEl('text', {
            class: 'sf-tf-lane-label', x: labelWidth - 10, y: y + laneHeight / 2 + 4, 'text-anchor': 'end',
        });
        label.textContent = lane.label;
        svg.appendChild(label);

        lane.cells.forEach((cell, i) => {
            const x = labelWidth + i * cellWidth;
            const rect = svgEl('rect', {
                class: cell ? `sf-tape-cell sf-tape-${cell.tier}` : 'sf-tape-cell sf-tape-gap',
                x: x.toFixed(2), y, width: Math.max(0.8, cellWidth).toFixed(2), height: laneHeight,
            });
            if (cell) {
                const text = `${sectorName || agreement.etf} on ${lane.description}: heat ${core.formatHeat(cell.heat)} `
                    + `at ${formatEtDay(cell.ms)} ${formatEtClock(cell.ms)} ET`;
                rect.addEventListener('mousemove', (event) => tooltip.show(text, event));
                rect.addEventListener('mouseleave', tooltip.hide);
            }
            svg.appendChild(rect);
        });
    });

    // Footer: columns where all four lanes point the same way.
    const footerY = agreement.lanes.length * (laneHeight + laneGap) + 2;
    const caption = svgEl('text', {
        class: 'sf-tf-lane-label', x: labelWidth - 10, y: footerY + 12, 'text-anchor': 'end',
    });
    caption.textContent = 'Aligned';
    svg.appendChild(caption);
    agreement.agreement.forEach((point, i) => {
        if (point.score == null) return;
        const rect = svgEl('rect', {
            class: `sf-tf-agree${point.score >= 0.999 ? ' sf-tf-agree-full' : ''}`,
            x: (labelWidth + i * cellWidth).toFixed(2),
            y: footerY + (point.score >= 0.999 ? 2 : 6),
            width: Math.max(0.8, cellWidth).toFixed(2),
            height: point.score >= 0.999 ? 14 : 6,
        });
        const text = `${formatEtDay(point.ms)} ${formatEtClock(point.ms)} ET: ${core.agreementLabel(point.score)}`;
        rect.addEventListener('mousemove', (event) => tooltip.show(text, event));
        rect.addEventListener('mouseleave', tooltip.hide);
        svg.appendChild(rect);
    });
}

/* ── Window summary + table view ─────────────────────────────────── */

function summaryChip(label, value) {
    const div = document.createElement('div');
    div.className = 'sf-atlas-chip';
    const dt = document.createElement('span');
    dt.className = 'sf-atlas-chip-label';
    dt.textContent = label;
    const dd = document.createElement('span');
    dd.className = 'sf-atlas-chip-value';
    dd.textContent = value;
    div.append(dt, dd);
    return div;
}

export function renderAtlasSummary(el, summary, rangeLabel) {
    clear(el);
    if (!summary) {
        el.appendChild(summaryChip('Window', 'No data'));
        return;
    }
    const unit = summary.granularity === 'daily' ? 'sessions' : 'captures';
    el.append(
        summaryChip('Window', `${rangeLabel} · ${summary.captureCount} ${unit}`),
        summaryChip('Leadership changes', String(summary.leadershipChanges)),
        summaryChip('Sectors that led', String(summary.distinctLeaders)),
        summaryChip('Avg dispersion', summary.avgDispersion == null ? '—' : summary.avgDispersion.toFixed(1)),
        summaryChip('Hottest now', summary.hottest ? `${summary.hottest.etf} ${core.formatHeat(summary.hottest.heat)}` : '—'),
        summaryChip('Coldest now', summary.coldest ? `${summary.coldest.etf} ${core.formatHeat(summary.coldest.heat)}` : '—'),
    );
}

/** Table mirror of the tape, so the grid is never the only way to read it. */
export function renderAtlasTable(el, tape) {
    clear(el);
    if (!tape || !tape.sectorCount) return;
    const table = document.createElement('table');
    table.className = 'sf-atlas-table';
    const caption = document.createElement('caption');
    const unit = tape.granularity === 'daily' ? 'sessions' : 'captures';
    caption.textContent = `Sector heat across the window (${tape.captureCount} ${unit})`;
    table.appendChild(caption);

    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const heading of ['Sector', 'ETF', 'Open', 'Latest', 'Low', 'High', 'Average']) {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = heading;
        headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const sector of tape.sectors) {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = sector.sector_name;
        tr.appendChild(th);
        const values = [
            sector.etf,
            core.formatHeat(sector.openHeat),
            core.formatHeat(sector.closeHeat),
            core.formatHeat(sector.minHeat),
            core.formatHeat(sector.maxHeat),
            sector.avgHeat == null ? '—' : core.formatHeat(sector.avgHeat),
        ];
        for (const value of values) {
            const td = document.createElement('td');
            td.textContent = value;
            tr.appendChild(td);
        }
        tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    el.appendChild(table);
}

export function renderMobileEdges(el, edges, enter) {
    clear(el);
    const top = core.topEdges(edges, 3);
    if (!top.length) {
        el.appendChild(emptyItem('No rotation relationship clears the model thresholds right now.'));
        return;
    }
    top.forEach((edge, index) => {
        const li = document.createElement('li');
        li.className = 'sf-mobile-edge';
        if (enter) markEnter(li, index);
        const route = document.createElement('span');
        route.className = 'sf-mobile-edge-route';
        route.textContent = `${edge.source_sector} → ${edge.destination_sector}`;
        const meta = document.createElement('span');
        meta.className = 'sf-mobile-edge-meta';
        meta.textContent = `Strength ${edge.rotation_strength} · Conf ${core.formatConfidence(edge.confidence)}`;
        li.setAttribute('aria-label', core.describeEdge(edge));
        li.append(route, meta);
        el.appendChild(li);
    });
}
