/**
 * Sector Rotation Flow — DOM/SVG rendering (no fetch, no auth, no polling).
 * Belongs to sector-flow.html only. Kept separate from the app wiring so the
 * exact production rendering path can be exercised with fixture data in
 * tests and local previews.
 */
import * as core from '/assets/js/pages/sector-flow-core.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(name, attrs = {}) {
    const el = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attrs)) {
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

function buildNode(row, pos, { selectedEtf, onSelect, enter, enterIndex }) {
    const { width: w, height: h } = core.NODE_SIZE;
    const tier = core.heatTier(row.heat_score);
    const g = svgEl('g', {
        class: `sf-node sf-heat-${tier}${row.etf === selectedEtf ? ' sf-node-selected' : ''}${enter ? ' sf-node-enter' : ''}`,
        transform: `translate(${pos.x - w / 2}, ${pos.y - h / 2})`,
        tabindex: '0',
        role: 'button',
        'aria-label': nodeAriaLabel(row),
        'aria-pressed': row.etf === selectedEtf ? 'true' : 'false',
        'data-etf': row.etf,
    });
    if (enter) g.style.animationDelay = `${enterIndex * 40}ms`;
    g.appendChild(svgEl('rect', { class: 'sf-node-box', width: w, height: h, rx: 10 }));

    const etf = svgEl('text', { class: 'sf-node-etf', x: 12, y: 24 });
    etf.textContent = row.etf;
    g.appendChild(etf);

    const heat = svgEl('text', { class: 'sf-node-heat', x: w - 12, y: 24, 'text-anchor': 'end' });
    heat.textContent = core.formatHeat(row.heat_score);
    g.appendChild(heat);

    const name = svgEl('text', { class: 'sf-node-name', x: 12, y: 41 });
    name.textContent = row.sector_name;
    g.appendChild(name);

    const rel = svgEl('text', { class: 'sf-node-rel', x: 12, y: 60 });
    rel.textContent = `Rel ${core.formatSignedPct(row.relative_return_pct)}`;
    g.appendChild(rel);

    const conf = svgEl('text', { class: 'sf-node-conf', x: w - 12, y: 60, 'text-anchor': 'end' });
    conf.textContent = `Conf ${core.formatConfidence(row.confidence)}`;
    g.appendChild(conf);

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

function buildEdge(edge, positionByEtf, tooltip) {
    const src = positionByEtf[edge.source_etf];
    const dst = positionByEtf[edge.destination_etf];
    if (!src || !dst) return null;
    const path = svgEl('path', {
        class: 'sf-edge',
        d: core.edgePath(src, dst),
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
        d: path.getAttribute('d'),
        'stroke-width': Math.max(1.4, core.edgeStrokeWidth(edge.rotation_strength) * 0.8).toFixed(2),
        fill: 'none',
        'aria-hidden': 'true',
    });

    const group = svgEl('g', { class: 'sf-edge-group' });
    group.append(path, flow);
    return group;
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

export function renderMap(svg, tooltip, { rows, edges, selectedEtf, animate, onSelect, enter }) {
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

    const ordered = core.sortedByHeat(rows);
    const positions = core.nodePositions(ordered.length);
    const positionByEtf = {};
    ordered.forEach((row, i) => { positionByEtf[row.etf] = positions[i]; });

    const edgeLayer = svgEl('g', { class: `sf-edge-layer${enter ? ' sf-edge-layer-enter' : ''}` });
    for (const edge of edges) {
        const path = buildEdge(edge, positionByEtf, tooltip);
        if (path) edgeLayer.appendChild(path);
    }
    svg.appendChild(edgeLayer);

    const nodeLayer = svgEl('g', { class: 'sf-node-layer' });
    ordered.forEach((row, i) => {
        nodeLayer.appendChild(buildNode(row, positions[i], { selectedEtf, onSelect, enter, enterIndex: i }));
    });
    svg.appendChild(nodeLayer);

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

function flowListItem(row, onSelect) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sf-flow-item';
    button.setAttribute('aria-label', core.describeSector(row));
    button.addEventListener('click', () => onSelect && onSelect(row.etf));

    const name = document.createElement('span');
    name.className = 'sf-flow-name';
    name.textContent = row.sector_name;
    const etf = document.createElement('span');
    etf.className = 'sf-flow-etf';
    etf.textContent = row.etf;
    const rel = document.createElement('span');
    rel.className = 'sf-flow-rel';
    rel.textContent = core.formatSignedPct(row.relative_return_pct);

    button.append(name, etf, rel, heatBadge(row));
    li.appendChild(button);
    return li;
}

export function renderFlowLists(inflowsEl, outflowsEl, rows, onSelect, enter) {
    clear(inflowsEl);
    clear(outflowsEl);
    const inflows = core.topInflows(rows);
    const outflows = core.topOutflows(rows);
    inflows.forEach((row, i) => {
        const li = flowListItem(row, onSelect);
        if (enter) markEnter(li, i);
        inflowsEl.appendChild(li);
    });
    outflows.forEach((row, i) => {
        const li = flowListItem(row, onSelect);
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

export function renderDetail(el, row, timeframeLabel, animate) {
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
    const title = document.createElement('span');
    title.className = 'sf-detail-title';
    title.textContent = `${row.sector_name} (${row.etf})`;
    head.append(title, heatBadge(row));
    el.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'sf-detail-grid';
    grid.append(
        detailRow('Window', timeframeLabel),
        detailRow('Heat score', core.formatHeat(row.heat_score)),
        detailRow('Pressure', core.heatDirectionLabel(row.heat_score)),
        detailRow('Sector return', core.formatSignedPct(row.sector_return_pct)),
        detailRow('SPY return', core.formatSignedPct(row.spy_return_pct)),
        detailRow('Relative return', core.formatSignedPct(row.relative_return_pct)),
        detailRow('Volume ratio', row.volume_ratio == null ? '—' : `${Number(row.volume_ratio).toFixed(2)}×`),
        detailRow('Directional pressure', Number(row.directional_pressure ?? 0).toFixed(2)),
        detailRow('Model confidence', core.formatConfidence(row.confidence)),
        detailRow('Last price', row.price == null ? '—' : `$${Number(row.price).toFixed(2)}`),
        detailRow('Data status', String(row.data_status || 'ok')),
    );
    el.appendChild(grid);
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
