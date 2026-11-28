#!/usr/bin/env node
/**
 * Sector Rotation Flow — frontend test suite (node, zero dependencies).
 * Covers the pure page logic in assets/js/pages/sector-flow-core.mjs plus
 * static gate checks on the page files. Run: node scripts/test-sector-flow.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const core = await import(`file://${join(repoRoot, 'assets/js/pages/sector-flow-core.mjs')}`);

let passed = 0;
let failed = 0;

function check(name, condition) {
    if (condition) {
        passed += 1;
    } else {
        failed += 1;
        console.error(`  ✗ ${name}`);
    }
}

function approx(a, b, eps = 1e-9) {
    return Math.abs(a - b) < eps;
}

const CAPTURED = '2026-07-10T19:55:00+00:00';

function row(etf, heat, overrides = {}) {
    return {
        captured_at: CAPTURED,
        timeframe: 'session',
        sector_name: etf,
        etf,
        relative_return_pct: heat / 100,
        heat_score: heat,
        confidence: 0.7,
        ...overrides,
    };
}

const fullRows = [55, 35, 22, 8, 3, 0, -4, -9, -18, -33, -61].map((h, i) => row(`E${i}`, h));

/* ── Heat class selection ── */
check('heatTier strong positive', core.heatTier(72) === 'pos-3');
check('heatTier mid positive', core.heatTier(45) === 'pos-2');
check('heatTier weak positive', core.heatTier(16) === 'pos-1');
check('heatTier neutral band includes +15', core.heatTier(15) === 'neutral');
check('heatTier neutral band includes -15', core.heatTier(-15) === 'neutral');
check('heatTier zero neutral', core.heatTier(0) === 'neutral');
check('heatTier weak negative', core.heatTier(-16) === 'neg-1');
check('heatTier mid negative', core.heatTier(-30) === 'neg-2');
check('heatTier strong negative', core.heatTier(-60) === 'neg-3');
check('formatHeat positive sign', core.formatHeat(42) === '+42');
check('formatHeat negative sign', core.formatHeat(-38) === '-38');
check('heatDirectionLabel inflow', core.heatDirectionLabel(40) === 'inflow pressure');
check('heatDirectionLabel outflow', core.heatDirectionLabel(-40) === 'outflow pressure');
check('heatDirectionLabel neutral', core.heatDirectionLabel(3) === 'neutral rotation');

/* ── Stale state logic ── */
const T0 = Date.parse('2026-07-08T14:00:00Z'); // Wed 10:00 ET (EDT)
check('live within 10 minutes during market hours',
    core.computeDataState({ capturedAtMs: T0 - 9 * 60000, nowMs: T0, marketOpen: true }) === 'live');
check('stale beyond 10 minutes during market hours',
    core.computeDataState({ capturedAtMs: T0 - 11 * 60000, nowMs: T0, marketOpen: true }) === 'stale');
check('closed when market closed even if fresh',
    core.computeDataState({ capturedAtMs: T0 - 1 * 60000, nowMs: T0, marketOpen: false }) === 'closed');

/* ── Market clock (fixed instants, EDT and EST) ── */
check('market open Wed 10:00 ET (July)', core.isMarketOpenAt(new Date('2026-07-08T14:00:00Z')) === true);
check('market closed Saturday', core.isMarketOpenAt(new Date('2026-07-11T14:00:00Z')) === false);
check('market closed Wed evening', core.isMarketOpenAt(new Date('2026-07-08T23:00:00Z')) === false);
check('market open Wed 09:35 ET (January, EST)', core.isMarketOpenAt(new Date('2026-01-07T14:35:00Z')) === true);
check('market closed Wed 09:15 ET (January, EST)', core.isMarketOpenAt(new Date('2026-01-07T14:15:00Z')) === false);

/* ── Snapshot timestamp consistency ── */
check('valid snapshot accepted', core.validateSnapshotRows(fullRows, 'session').ok === true);
check('full snapshot is not partial', core.validateSnapshotRows(fullRows, 'session').partial === false);
check('short snapshot flagged partial', core.validateSnapshotRows(fullRows.slice(0, 6), 'session').partial === true);
check('empty snapshot rejected', core.validateSnapshotRows([], 'session').reason === 'empty');
const mixed = [row('A', 10), { ...row('B', 12), captured_at: '2026-07-10T19:50:00+00:00' }];
check('mixed timestamps rejected', core.validateSnapshotRows(mixed, 'session').reason === 'mixed_timestamps');
const wrongTf = [row('A', 10), { ...row('B', 12), timeframe: '5m' }];
check('mixed timeframes rejected', core.validateSnapshotRows(wrongTf, 'session').reason === 'mixed_timeframes');
const missingField = [{ ...row('A', 10), confidence: null }];
check('missing field rejected', core.validateSnapshotRows(missingField, 'session').reason === 'missing_field:confidence');

/* ── Edge validation and top-3 selection ── */
const edges = [
    { captured_at: CAPTURED, source_etf: 'E10', destination_etf: 'E0', source_sector: 'S10', destination_sector: 'S0', rotation_strength: 80, confidence: 0.7 },
    { captured_at: CAPTURED, source_etf: 'E9', destination_etf: 'E0', source_sector: 'S9', destination_sector: 'S0', rotation_strength: 55, confidence: 0.6 },
    { captured_at: CAPTURED, source_etf: 'E10', destination_etf: 'E1', source_sector: 'S10', destination_sector: 'S1', rotation_strength: 40, confidence: 0.5 },
    { captured_at: CAPTURED, source_etf: 'E9', destination_etf: 'E1', source_sector: 'S9', destination_sector: 'S1', rotation_strength: 30, confidence: 0.4 },
];
check('edge rows matching capture pass', core.validateEdgeRows(edges, CAPTURED).length === 4);
check('edge rows from other capture dropped',
    core.validateEdgeRows([{ ...edges[0], captured_at: '2026-07-10T19:50:00+00:00' }], CAPTURED).length === 0);
const top3 = core.topEdges(edges, 3);
check('topEdges limits to 3', top3.length === 3);
check('topEdges sorted by strength', top3[0].rotation_strength === 80 && top3[2].rotation_strength === 40);
check('empty edges stay empty', core.topEdges([], 3).length === 0);

/* ── Rankings + regime label ── */
check('topInflows only above +15', core.topInflows(fullRows).every((r) => r.heat_score > 15));
check('topInflows sorted desc', core.topInflows(fullRows)[0].heat_score === 55);
check('topOutflows only below -15', core.topOutflows(fullRows).every((r) => r.heat_score < -15));
check('topOutflows strongest first', core.topOutflows(fullRows)[0].heat_score === -61);
check('regime active rotation', core.rotationRegimeLabel(fullRows) === 'Active rotation');
check('regime broad inflow', core.rotationRegimeLabel([row('A', 40), row('B', 30), row('C', 2)]) === 'Broad inflow tilt');
check('regime broad outflow', core.rotationRegimeLabel([row('A', -40), row('B', -30), row('C', 2)]) === 'Broad outflow tilt');
check('regime narrow', core.rotationRegimeLabel([row('A', 40), row('B', -30), row('C', 2)]) === 'Narrow rotation');
check('regime neutral', core.rotationRegimeLabel([row('A', 4), row('B', -3)]) === 'Neutral / quiet');
check('regime no data', core.rotationRegimeLabel([]) === 'No data');

/* ── Reduced motion behavior ── */
check('animates when live without reduced motion', core.shouldAnimate({ dataState: 'live', reducedMotion: false }) === true);
check('no animation under reduced motion', core.shouldAnimate({ dataState: 'live', reducedMotion: true }) === false);
check('no animation when stale', core.shouldAnimate({ dataState: 'stale', reducedMotion: false }) === false);
check('no animation when closed', core.shouldAnimate({ dataState: 'closed', reducedMotion: false }) === false);

/* ── Map geometry ── */
const flowPositions = core.flowMapPositions(fullRows);
check('desktop map uses the available detail-row height instead of letterboxing',
    core.MAP_VIEWBOX.width === 1120 && core.MAP_VIEWBOX.height === 700);
const positions = Object.values(flowPositions);
check('11 node positions', positions.length === 11);
check('positions unique', new Set(positions.map((p) => `${p.x},${p.y}`)).size === 11);
check('positions inside viewBox', positions.every((p) =>
    p.x >= 0 && p.x <= core.MAP_VIEWBOX.width && p.y >= 0 && p.y <= core.MAP_VIEWBOX.height));
const pathA = core.edgePath(flowPositions.E10, flowPositions.E0);
const pathB = core.edgePath(flowPositions.E9, flowPositions.E1, core.MAP_VIEWBOX, 24);
check('edgePath is a cubic path', /^M [\d.]+ [\d.]+ C /.test(pathA));
check('edgePath distinct per pair', pathA !== pathB);
check('edge width scales with strength', core.edgeStrokeWidth(100) > core.edgeStrokeWidth(10));
check('edge width bounded', approx(core.edgeStrokeWidth(0), 1.1) && approx(core.edgeStrokeWidth(100), 3.2));
check('edge opacity scales with confidence', core.edgeOpacity(0.9) > core.edgeOpacity(0.3));

/* ── V2 decision-map model ── */
check('pressure lanes classify direction without relying on color',
    core.pressureLane(40) === 'inflow'
    && core.pressureLane(-40) === 'outflow'
    && core.pressureLane(10) === 'neutral');
check('pressure symbols restate direction',
    core.pressureSymbol(40) === '▲'
    && core.pressureSymbol(-40) === '▼'
    && core.pressureSymbol(0) === '•');
check('flow map positions every sector', Object.keys(flowPositions).length === fullRows.length);
check('flow map positions stay unique',
    new Set(Object.values(flowPositions).map((p) => `${p.x},${p.y}`)).size === fullRows.length);
check('flow map uses stable outflow, neutral, and inflow columns',
    flowPositions.E10.x < flowPositions.E5.x && flowPositions.E5.x < flowPositions.E0.x);
const crowdedLane = core.flowMapPositions(Array.from({ length: 11 }, (_, i) => row(`P${i}`, 20 + i)));
check('crowded pressure lane splits instead of overlapping',
    new Set(Object.values(crowdedLane).map((p) => `${p.x},${p.y}`)).size === 11
    && new Set(Object.values(crowdedLane).map((p) => p.x)).size === 2);
check('top-three flow filter limits default visual noise',
    core.filterFlowEdges(edges, { mode: 'top3' }).length === 3);
check('selected flow filter isolates related routes',
    core.filterFlowEdges(edges, { mode: 'selected', selectedEtf: 'E1' }).every((edge) =>
        edge.source_etf === 'E1' || edge.destination_etf === 'E1'));
check('all flow filter preserves every validated relationship',
    core.filterFlowEdges(edges, { mode: 'all' }).length === edges.length);
check('rankings can sort inflows by confidence',
    core.rankedPressureRows([
        row('A', 50, { confidence: 0.4 }),
        row('B', 30, { confidence: 0.9 }),
    ], 'inflow', 'confidence')[0].etf === 'B');
const liveSummary = core.liveSnapshotSummary(fullRows, edges);
check('live summary names leader, laggard, confidence, and route count',
    liveSummary.leader.etf === 'E0'
    && liveSummary.laggard.etf === 'E10'
    && approx(liveSummary.avgConfidence, 0.7)
    && liveSummary.routeCount === edges.length);

/* ── Formatting helpers ── */
check('formatSignedPct positive', core.formatSignedPct(0.31) === '+0.31%');
check('formatSignedPct negative', core.formatSignedPct(-0.4) === '-0.40%');
check('formatSignedPct invalid', core.formatSignedPct(null) === '—');
check('formatConfidence percent', core.formatConfidence(0.71) === '71%');
check('freshnessLabel minutes', core.freshnessLabel(T0 - 2 * 60000, T0) === '2m ago');
check('freshnessLabel under a minute', core.freshnessLabel(T0 - 10000, T0) === 'under a minute ago');

/* ── Static gate checks: authentication and page wiring stay intact ── */
const pageHtml = readFileSync(join(repoRoot, 'sector-flow.html'), 'utf8');
const head = pageHtml.slice(0, pageHtml.indexOf('</head>'));
check('sector-flow has bcs-auth-pending gate style', head.includes('bcs-auth-pending body{visibility:hidden'));
check('sector-flow adds bcs-auth-pending class', head.includes("document.documentElement.classList.add('bcs-auth-pending')"));
check('sector-flow is noindex', head.includes('noindex, nofollow'));
check('sector-flow uses internal nav', pageHtml.includes('data-nav-type="internal"'));
check('sector-flow loads nav component', pageHtml.includes('assets/js/nav-component.js'));
check('sector-flow loads footer component', pageHtml.includes('assets/js/footer-component.js'));
check('sector-flow app is a module',
    /<script type="module" src="assets\/js\/pages\/sector-flow-app\.js(\?v=[\w-]+)?">/.test(pageHtml));
check('sector-flow carries the model-estimate disclosure',
    pageHtml.includes('Rotation relationships are model generated estimates')
    && pageHtml.includes('do not represent directly observed transfers of capital between sectors'));
check('V2 exposes horizon, comparison, flow filtering, and sortable rankings',
    pageHtml.includes('data-tf="5m"')
    && pageHtml.includes('data-compare="relative"')
    && pageHtml.includes('id="sf-flow-filter"')
    && pageHtml.includes('id="sf-rank-sort"'));
check('V2 provides a mobile all-sector selection surface', pageHtml.includes('id="sf-rank-list"'));
check('V2 history is reachable from the sector detail action',
    readFileSync(join(repoRoot, 'assets/js/pages/sector-flow-render.mjs'), 'utf8')
        .includes('Inspect historical trend'));

const appJs = readFileSync(join(repoRoot, 'assets/js/pages/sector-flow-app.js'), 'utf8');
check('app imports the single Supabase client', appJs.includes("from '/src/lib/supabase-browser.js'"));
check('app never instantiates a second client', !appJs.includes('createClient('));
check('app evaluates member access', appJs.includes('evaluateMemberStateAccess') && appJs.includes('requireSetup: true'));
check('app redirects inactive members', appJs.includes('redirectToInactiveAccount'));
check('app uses root-absolute imports', !/from '\.\//.test(appJs));

const coreSrc = readFileSync(join(repoRoot, 'assets/js/pages/sector-flow-core.mjs'), 'utf8');
check('core has no DOM access', !coreSrc.includes('document.') && !coreSrc.includes('window.'));
check('core has no fetch', !coreSrc.includes('fetch('));

const dashboardHtml = readFileSync(join(repoRoot, 'dashboard.html'), 'utf8');
const dashboardHead = dashboardHtml.slice(0, dashboardHtml.indexOf('</head>'));
check('dashboard auth gate intact', dashboardHead.includes("document.documentElement.classList.add('bcs-auth-pending')"));
// The preview card moved into the dmc-panel system; it is the panel class, not
// the original card-* class, that proves the preview is still on the dashboard.
check('dashboard has sector rotation preview card', dashboardHtml.includes('sector-flow-panel'));
check('dashboard preview is a strip: story and scale only, no groups',
    dashboardHtml.includes('id="sfp-story"')
    && dashboardHtml.includes('id="sfp-tip"')
    && !dashboardHtml.includes('id="sfp-inflow"') && !dashboardHtml.includes('id="sfp-outflow"')
    && !dashboardHtml.includes('id="sfp-quiet"') && !dashboardHtml.includes('id="sfp-fresh"'));
check('dashboard preview links to sector-flow', dashboardHtml.includes('href="sector-flow"'));

check('dashboard preview renders the dot scale',
    dashboardHtml.includes('id="sfp-scale"') && dashboardHtml.includes('id="sfp-scale-dots"')
    && dashboardHtml.includes('id="sfp-scale-min"') && dashboardHtml.includes('id="sfp-scale-max"'));
check('dashboard scale is described in text as well as color',
    dashboardHtml.includes('id="sfp-scale-desc"') && dashboardHtml.includes('role="group"'));
check('dashboard has no Unusual Activity preview panel',
    !dashboardHtml.includes('unusual-preview') && !dashboardHtml.includes('id="uap-'));
check('economic and sentiment cards moved up into the pulse area',
    dashboardHtml.indexOf('card-econ') < dashboardHtml.indexOf('<!-- Bento Grid -->')
    && dashboardHtml.indexOf('card-fg') < dashboardHtml.indexOf('<!-- Bento Grid -->')
    && dashboardHtml.indexOf('sector-flow-panel') < dashboardHtml.indexOf('<!-- Bento Grid -->'));
check('sentiment badge keeps its live signal as a CSS dot, not a 32px mark',
    dashboardHtml.includes('class="fg-live-dot"')
    && !dashboardHtml.slice(dashboardHtml.indexOf('id="fg-zone-badge"'), dashboardHtml.indexOf('id="fg-zone-badge"') + 300).includes('<img'));
// The old check asserted no live.svg anywhere on the page; the NFLX channel
// icon legitimately uses it now, so the badge is checked in its own slice.

const dashboardApp = readFileSync(join(repoRoot, 'assets/js/pages/dashboard-app.js'), 'utf8');
check('dashboard preview fails to honest empty state', dashboardApp.includes("fail('Not available yet.')"));
// Matches an import specifier, not a prose mention: the preview is allowed to
// name the module it mirrors thresholds from, it just may not import it.
check('dashboard preview does not import page modules of another page',
    !/from\s+'[^']*sector-flow-[^']*'/.test(dashboardApp));
check('dashboard preview builds its own rotation model', dashboardApp.includes('function buildPreviewRotation('));
check('dashboard preview renders its own rotation card', dashboardApp.includes('function renderPreviewRotation('));
check('dashboard preview dots are buttons with tooltip data',
    dashboardApp.includes("createElement('button')") && dashboardApp.includes("setAttribute('data-sector'")
    && dashboardApp.includes('function attachSfpTooltip(') && dashboardApp.includes("getElementById('sfp-tip')"));
check('dashboard has no Unusual Activity preview loader', !dashboardApp.includes('loadUnusualActivityPreview'));
check('dashboard preview caps its snapshot query', /PREVIEW_ROW_CAP\s*=\s*\d+/.test(dashboardApp));
check('dashboard preview no longer builds the tape',
    !dashboardApp.includes('buildPreviewTape') && !dashboardApp.includes('renderPreviewTape'));
// Drift guard: the preview restates heatTier() locally because page modules are
// not shared. If core's thresholds move, this fails until the preview follows.
const TIER_THRESHOLDS = 'Math.abs(h) >= 60 ? 3 : Math.abs(h) >= 30 ? 2 : Math.abs(h) > 15 ? 1 : 0';
check('preview heat tiers match the core ramp',
    coreSrc.includes(TIER_THRESHOLDS) && dashboardApp.includes(TIER_THRESHOLDS));
// Drift guard: the preview restates the dot range locally for the same reason.
// If core's range moves, this fails until the preview follows.
check('preview dot range matches the core scale',
    coreSrc.includes('SECTOR_DOT_MIN = -70') && dashboardApp.includes('SECTOR_DOT_MIN = -70')
    && coreSrc.includes('SECTOR_DOT_MAX = 70') && dashboardApp.includes('SECTOR_DOT_MAX = 70'));

const dashboardCss = readFileSync(join(repoRoot, 'assets/css/pages/dashboard.css'), 'utf8');
check('preview scale gradient has a neutral midpoint', dashboardCss.includes('--sfp-scale-mid'));
check('preview scale dots live in their own track', dashboardCss.includes('.sfp-scale-track'));
check('preview scale never uses overflow hidden',
    !/\.sfp-scale[^{]*\{[^}]*overflow[^:]*:\s*hidden/.test(dashboardCss));
check('preview tooltip has its own CSS', dashboardCss.includes('.sfp-tip'));
check('sentiment badge dot is sized in CSS',
    dashboardCss.includes('.fg-zone-badge .fg-live-dot {')
    && dashboardCss.includes('width: 10px;'));
check('moved cards stack in DOM order on phones, not bento order',
    dashboardCss.includes('.dmc-panels .card-econ, .dmc-panels .card-fg { order: 0; }'));
check('pulse area is chart plus rail plus sector strip',
    dashboardCss.includes('.pulse-panel { grid-column: 1; grid-row: 1 / span 2;')
    && dashboardCss.includes('.dmc-panels .card-econ { grid-column: 2; grid-row: 1;')
    && dashboardCss.includes('.dmc-panels .card-fg { grid-column: 2; grid-row: 2;')
    && dashboardCss.includes('.sector-flow-panel { grid-column: 1 / -1; grid-row: 3;'));
check('preview rotation replaces the tape styles',
    dashboardCss.includes('.sfp-rotation') && !dashboardCss.includes('.sfp-tape'));

/* ── Dashboard preview: readable rotation (3A-3B) ──
   The Sep 11 session is the reference Hamza approved against: four
   sectors flowing in, four flowing out, three quiet. Every sentence,
   position, and group below is computed from these rows. */

const SEP11_CAPTURED = Date.parse('2026-09-11T14:55:00Z'); // 10:55 AM ET
const sep11Rows = [
    row('XLC', 57, { sector_name: 'Communication Services' }),
    row('XLK', 50, { sector_name: 'Technology' }),
    row('XLE', 45, { sector_name: 'Energy' }),
    row('XLY', 19, { sector_name: 'Consumer Discretionary' }),
    row('XLRE', 8, { sector_name: 'Real Estate' }),
    row('XLI', 8, { sector_name: 'Industrials' }),
    row('XLB', -7, { sector_name: 'Materials' }),
    row('XLP', -16, { sector_name: 'Consumer Staples' }),
    row('XLV', -37, { sector_name: 'Health Care' }),
    row('XLF', -54, { sector_name: 'Financials' }),
    row('XLU', -68, { sector_name: 'Utilities' }),
];

check('story names top two inflow and top two outflow',
    core.sectorStory(sep11Rows) === 'Money is rotating into communication services and tech, and out of utilities and financials.');
check('story one-sided inflow names only what exists',
    core.sectorStory([row('XLK', 40, { sector_name: 'Technology' }), row('XLV', 3, { sector_name: 'Health Care' })])
    === 'Money is rotating into tech. Nothing is flowing out today.');
check('story one-sided outflow names only what exists',
    core.sectorStory([row('XLU', -40, { sector_name: 'Utilities' }), row('XLV', 3, { sector_name: 'Health Care' })])
    === 'No sectors are pulling money in today. Money is flowing out of utilities.');
check('story all quiet never fakes a sector',
    core.sectorStory([row('A', 4), row('B', -3)])
    === 'Flows are quiet today. No sector is pulling money in or pushing it out.');
check('story empty data stays quiet',
    core.sectorStory([]) === 'Flows are quiet today. No sector is pulling money in or pushing it out.');

const sep11Groups = core.groupSectorRows(sep11Rows);
check('inflow holds only above +15, strongest first',
    sep11Groups.inflow.map((r) => r.etf).join(',') === 'XLC,XLK,XLE,XLY');
check('outflow holds only below -15, strongest outflow first',
    sep11Groups.outflow.map((r) => r.etf).join(',') === 'XLU,XLF,XLV,XLP');
check('quiet holds only within 15',
    sep11Groups.quiet.map((r) => r.etf).join(',') === 'XLRE,XLI,XLB');
const thresholdGroups = core.groupSectorRows([row('A', 15), row('B', -15), row('C', 16), row('D', -16)]);
check('group thresholds treat +15 and -15 as quiet',
    thresholdGroups.quiet.length === 2 && thresholdGroups.inflow.length === 1 && thresholdGroups.outflow.length === 1);
check('grouping empty data is empty',
    core.groupSectorRows([]).inflow.length === 0
    && core.groupSectorRows([]).outflow.length === 0
    && core.groupSectorRows([]).quiet.length === 0);

const sep11Dots = core.sectorDotPositions(sep11Rows);
const dotByEtf = Object.fromEntries(sep11Dots.map((d) => [d.etf, d]));
check('dots place +57 near the right end', dotByEtf.XLC.pct === 90.7);
check('dots place -68 near the left end', dotByEtf.XLU.pct === 1.4);
check('dots place zero at the middle', core.sectorDotPositions([row('A', 0)])[0].pct === 50);
check('dots clamp beyond the range',
    core.sectorDotPositions([row('A', 80), row('B', -90)]).map((d) => d.pct).join(',') === '100,0');
check('overlapping dots nudge apart instead of stacking',
    [dotByEtf.XLRE.pct, dotByEtf.XLI.pct].sort((a, b) => a - b).join(',') === '54.7,56.7');
check('dot tone follows the sign',
    dotByEtf.XLC.tone === 'pos' && dotByEtf.XLU.tone === 'neg' && dotByEtf.XLB.tone === 'neutral');
check('dots keep the sector name', dotByEtf.XLC.sector_name === 'Communication Services');

check('session date formats in ET', core.formatEtShortDate(SEP11_CAPTURED) === 'Sep 11');
check('session date of junk is an em dash', core.formatEtShortDate('not a date') === '—');
check('fresh capture reads fresh',
    core.previewFreshnessLine(SEP11_CAPTURED, SEP11_CAPTURED + 2 * 60 * 60 * 1000) === 'Last updated Sep 11.');
check('stale capture adds the market-hours line',
    core.previewFreshnessLine(SEP11_CAPTURED, SEP11_CAPTURED + 25 * 60 * 60 * 1000)
    === 'Last updated Sep 11. Live data publishes during market hours.');
check('capture exactly a day old still reads fresh',
    core.previewFreshnessLine(SEP11_CAPTURED, SEP11_CAPTURED + 24 * 60 * 60 * 1000) === 'Last updated Sep 11.');
check('freshness accepts the ISO timestamp the loader passes',
    core.previewFreshnessLine('2026-09-11T14:55:00Z', SEP11_CAPTURED + 25 * 60 * 60 * 1000)
    === 'Last updated Sep 11. Live data publishes during market hours.');

const sep11Model = core.buildPreviewRotation(sep11Rows, SEP11_CAPTURED, SEP11_CAPTURED + 25 * 60 * 60 * 1000);
check('preview model carries the story', sep11Model.story === core.sectorStory(sep11Rows));
check('preview model plots every sector', sep11Model.dots.length === 11);
check('preview model scale extremes come from the rows', sep11Model.scaleMin === -68 && sep11Model.scaleMax === 57);
check('preview model session date is the capture date', sep11Model.sessionDate === 'Sep 11');
check('preview model freshness line is stale for Sep 11',
    sep11Model.freshLine === 'Last updated Sep 11. Live data publishes during market hours.');
check('preview model of empty data has null extremes',
    core.buildPreviewRotation([], SEP11_CAPTURED, SEP11_CAPTURED).scaleMin === null
    && core.buildPreviewRotation([], SEP11_CAPTURED, SEP11_CAPTURED).scaleMax === null);

/* ── Dashboard preview render: the mirror in dashboard-app.js ──
   The preview restates the core helpers locally, so the suite runs the
   mirror verbatim in a vm with a stub DOM and the Sep 11 fixture. A
   literal drift check cannot catch a render bug; this caught the
   freshness line reading fresh on an ISO timestamp. */
{
    const appSrc = readFileSync(join(repoRoot, 'assets/js/pages/dashboard-app.js'), 'utf8');
    const mirrorStart = appSrc.indexOf('        const PREVIEW_ROW_CAP = 20;');
    const renderStart = appSrc.indexOf('        function renderPreviewRotation(rows, capturedAt) {', mirrorStart);
    let depth = 0, renderEnd = -1;
    for (let i = renderStart; i < appSrc.length; i += 1) {
        if (appSrc[i] === '{') depth += 1;
        else if (appSrc[i] === '}') { depth -= 1; if (depth === 0) { renderEnd = i + 1; break; } }
    }
    const mirror = appSrc.slice(mirrorStart, renderEnd).split('\n').map((l) => l.replace(/^        /, '')).join('\n');
    const makeEl = (tag) => {
        const el = { tagName: tag, children: [], style: {}, attributes: {}, hidden: false, _text: '',
            appendChild(c) { this.children.push(c); return c; },
            setAttribute(k, v) { this.attributes[k] = v; } };
        Object.defineProperty(el, 'textContent', {
            get() { return this._text; },
            set(v) { this._text = String(v); this.children = []; },
        });
        return el;
    };
    const renderIds = {};
    const renderNow = SEP11_CAPTURED + 25 * 60 * 60 * 1000;
    class RenderDate extends Date { static now() { return renderNow; } }
    const renderCtx = vm.createContext({
        document: {
            getElementById(id) { if (!renderIds[id]) renderIds[id] = makeEl('div#' + id); return renderIds[id]; },
            createElement(tag) { return makeEl(tag); },
        },
        Date: RenderDate, Intl,
    });
    vm.runInContext(mirror + '\nthis.__renderPreviewRotation = renderPreviewRotation;', renderCtx);
    vm.runInContext('__renderPreviewRotation('
        + JSON.stringify(sep11Rows.map((r) => ({ ...r, captured_at: '2026-09-11T14:55:00Z' })))
        + ', "2026-09-11T14:55:00Z");', renderCtx);
    const renderTxt = (id) => renderIds[id].textContent;
    check('mirror renders the approved story',
        renderTxt('sfp-story') === 'Money is rotating into communication services and tech, and out of utilities and financials.');
    check('mirror plots eleven dots',
        renderIds['sfp-scale-dots'].children.length === 11);
    check('mirror places the extreme dots',
        renderIds['sfp-scale-dots'].children.some((d) => d.style.left === '90.7%')
        && renderIds['sfp-scale-dots'].children.some((d) => d.style.left === '1.4%'));
    check('mirror nudges the overlapping dots apart',
        renderIds['sfp-scale-dots'].children.some((d) => d.style.left === '54.7%')
        && renderIds['sfp-scale-dots'].children.some((d) => d.style.left === '56.7%'));
    check('mirror labels the scale from the rows',
        renderTxt('sfp-scale-min') === '-68 outflow' && renderTxt('sfp-scale-max') === '+57 inflow');
    check('mirror plots dots as buttons with sector data',
        renderIds['sfp-scale-dots'].children.every((d) => d.tagName === 'button')
        && renderIds['sfp-scale-dots'].children.some((d) => d.attributes['data-sector'] === 'Communication Services'
            && d.attributes['data-heat'] === '57' && d.attributes['data-tone'] === 'pos'
            && d.style.left === '90.7%')
        && renderIds['sfp-scale-dots'].children.some((d) => d.attributes['data-sector'] === 'Utilities'
            && d.attributes['data-heat'] === '-68' && d.attributes['data-tone'] === 'neg'
            && d.style.left === '1.4%'));
    check('mirror names each dot for screen readers',
        renderIds['sfp-scale-dots'].children.some((d) => d.attributes['aria-label'] === 'Communication Services: +57, Inflow'));
    check('mirror shows the card', renderIds['sfp-rotation'].hidden === false);
}

const legalGuards = readFileSync(join(repoRoot, 'scripts/legal-guards.mjs'), 'utf8');
check('legal-guards enforces sector-flow gate', legalGuards.includes("'sector-flow.html'"));

const migration = readFileSync(join(repoRoot, 'supabase/migrations/20260712000001_sector_flow.sql'), 'utf8');
check('migration enables RLS on snapshots', migration.includes('alter table public.sector_flow_snapshots enable row level security'));
check('migration enables RLS on edges', migration.includes('alter table public.sector_flow_edges enable row level security'));
check('migration read policy is authenticated-only', migration.includes('to authenticated'));
check('migration has snapshot unique constraint', migration.includes('unique (captured_at, timeframe, etf)'));
check('migration has edge unique constraint', migration.includes('unique (captured_at, timeframe, source_etf, destination_etf)'));
check('migration grants no browser writes', !/for (insert|update|delete)/.test(migration));

/* ══════════════════════════════════════════════════════════════════
   Rotation Atlas
   ══════════════════════════════════════════════════════════════════ */

const ATLAS_ETFS = ['XLK', 'XLC', 'XLY', 'XLP', 'XLE'];

/** Synthetic capture-level rows: n captures, 5 minutes apart, per ETF. */
function atlasRows(captureCount, { startIso = '2026-07-27T14:00:00.000Z', timeframe = 'session' } = {}) {
    const start = Date.parse(startIso);
    const rows = [];
    for (let c = 0; c < captureCount; c++) {
        const ms = start + c * 5 * 60000;
        const iso = new Date(ms).toISOString();
        ATLAS_ETFS.forEach((etf, i) => {
            rows.push({
                captured_at: iso,
                market_date: iso.slice(0, 10),
                timeframe,
                etf,
                sector_name: `Sector ${etf}`,
                heat_score: (i - 2) * 25 + c,
                confidence: 0.8,
                relative_return_pct: 0.1 * i,
                data_status: 'ok',
            });
        });
    }
    return rows;
}

const tapeRows = atlasRows(6);
const tape = core.buildHeatTape(tapeRows);
check('tape column count equals capture count', tape.captureCount === 6);
check('tape row count equals sector count', tape.sectorCount === 5);
check('tape granularity is capture', tape.granularity === 'capture');
check('tape columns are chronological',
    tape.captures.every((c, i) => i === 0 || c.ms > tape.captures[i - 1].ms));
check('tape rows ranked by newest column', tape.sectors[0].closeHeat >= tape.sectors[1].closeHeat);
check('tape row keeps open and close heat',
    tape.sectors[0].openHeat === 50 && tape.sectors[0].closeHeat === 55);
check('tape row tracks its range',
    tape.sectors[0].minHeat === 50 && tape.sectors[0].maxHeat === 55);
check('tape cell count matches columns', tape.sectors[0].cells.length === 6);
check('tape empty input is safe', core.buildHeatTape([]).captureCount === 0);
check('tape rejects rows with no heat', core.buildHeatTape([{ etf: 'XLK', captured_at: '2026-07-27T14:00:00Z' }]).captureCount === 0);

const holed = atlasRows(4).filter((r) => !(r.etf === 'XLE' && r.captured_at.endsWith('10:00.000Z')));
const holedTape = core.buildHeatTape(holed);
const xle = holedTape.sectors.find((s) => s.etf === 'XLE');
check('missing capture becomes a null cell', xle.cells.filter(Boolean).length === 3 && xle.cells.includes(null));
check('missing capture does not drop the column', holedTape.captureCount === 4);

const dailyRows = [
    { market_date: '2026-07-27', timeframe: 'session', etf: 'XLK', sector_name: 'Technology', close_heat: 40, avg_heat: 30, min_heat: 10, max_heat: 55, open_heat: 12, avg_confidence: 0.9, captures: 77 },
    { market_date: '2026-07-28', timeframe: 'session', etf: 'XLK', sector_name: 'Technology', close_heat: -12, avg_heat: -5, min_heat: -30, max_heat: 8, open_heat: 4, avg_confidence: 0.9, captures: 71 },
];
const dailyTape = core.buildHeatTape(dailyRows);
check('daily rollup rows build a tape', dailyTape.captureCount === 2);
check('daily tape is flagged daily', dailyTape.granularity === 'daily');
check('daily tape uses close heat', dailyTape.sectors[0].closeHeat === -12);
check('daily tape counts two days', dailyTape.dayCount === 2);

check('heatBucket positive above band', core.heatBucket(20) === 1);
check('heatBucket negative below band', core.heatBucket(-20) === -1);
check('heatBucket neutral inside band', core.heatBucket(15) === 0 && core.heatBucket(-15) === 0);

/* ── Regime strip ── */
const regime = core.regimeSeries(tape);
check('regime has one point per column', regime.length === tape.captureCount);
check('regime dispersion is positive with spread sectors', regime[0].dispersion > 0);
check('regime names the leader', regime[0].leader.etf === 'XLE');
check('regime names the laggard', regime[0].laggard.etf === 'XLK');
check('regime spread is max minus min', regime[0].spread === 100);
const flatTape = core.buildHeatTape(atlasRows(2).map((r) => ({ ...r, heat_score: 5 })));
check('flat cross-section has zero dispersion', core.regimeSeries(flatTape)[0].dispersion === 0);
check('regime of an empty tape is empty', core.regimeSeries(core.buildHeatTape([])).length === 0);

const leaderSwaps = core.leadershipChanges([
    { leader: { etf: 'XLK' } }, { leader: { etf: 'XLK' } }, { leader: { etf: 'XLE' } }, { leader: { etf: 'XLK' } },
]);
check('leadership changes counted', leaderSwaps.changes === 2);
check('distinct leaders counted', leaderSwaps.distinct === 2);

/* ── Rotation matrix ── */
const matrixEdges = [
    ...Array.from({ length: 45 }, () => ({ source_etf: 'XLI', destination_etf: 'XLP', source_sector: 'Industrials', destination_sector: 'Consumer Staples', rotation_strength: 80, confidence: 0.9 })),
    ...Array.from({ length: 5 }, () => ({ source_etf: 'XLK', destination_etf: 'XLE', source_sector: 'Technology', destination_sector: 'Energy', rotation_strength: 100, confidence: 0.8 })),
];
const matrix = core.aggregateEdgeMatrix(matrixEdges, { captureCount: 100 });
check('matrix collapses repeated pairs', matrix.cells.length === 2);
check('matrix ranks by persistence not peak strength', matrix.cells[0].source_etf === 'XLI');
check('matrix persistence is share of captures', approx(matrix.cells[0].persistence, 0.45, 1e-9));
check('matrix averages strength over appearances', Math.round(matrix.cells[0].avgStrength) === 80);
check('matrix keeps max strength', matrix.cells[1].maxStrength === 100);
check('matrix axis lists only sectors present', matrix.etfs.length === 4);
// Present sectors only, ordered by SECTOR_ETFS, not by first appearance.
check('matrix axis is in canonical order', matrix.etfs.join(',') === 'XLK,XLP,XLE,XLI');
check('matrix lookup by pair works', matrix.byKey.get('XLI>XLP').captures === 45);
check('matrix persistence caps at 1', core.aggregateEdgeMatrix(matrixEdges, { captureCount: 10 }).cells[0].persistence === 1);
check('matrix of no edges is empty', core.aggregateEdgeMatrix([], { captureCount: 10 }).cells.length === 0);

const rollupMatrix = core.aggregateEdgeMatrix([
    { source_etf: 'XLI', destination_etf: 'XLP', source_sector: 'Industrials', destination_sector: 'Consumer Staples', captures: 30, avg_strength: 70, max_strength: 95, avg_confidence: 0.88 },
    { source_etf: 'XLI', destination_etf: 'XLP', source_sector: 'Industrials', destination_sector: 'Consumer Staples', captures: 10, avg_strength: 90, max_strength: 100, avg_confidence: 0.9 },
], { captureCount: 80 });
check('rollup rows sum captures', rollupMatrix.cells[0].captures === 40);
check('rollup strength is capture-weighted', approx(rollupMatrix.cells[0].avgStrength, 75, 1e-9));
check('rollup keeps the higher max', rollupMatrix.cells[0].maxStrength === 100);

check('matrixStep zero for never drawn', core.matrixStep(0) === 0);
check('matrixStep rises with persistence',
    core.matrixStep(0.05) === 1 && core.matrixStep(0.15) === 2 && core.matrixStep(0.3) === 3 && core.matrixStep(0.6) === 4);
check('matrixStep handles junk', core.matrixStep(null) === 0);

/* ── Timeframe agreement ── */
function tfRows(etf, spec) {
    const rows = [];
    Object.entries(spec).forEach(([tf, heats]) => {
        heats.forEach((heat, i) => {
            rows.push({
                captured_at: new Date(Date.parse('2026-07-27T14:00:00.000Z') + i * 5 * 60000).toISOString(),
                timeframe: tf, etf, sector_name: 'Technology', heat_score: heat, confidence: 0.85,
            });
        });
    });
    return rows;
}
const agreeRows = tfRows('XLK', { '5m': [40, 40, -40], '30m': [40, 40, 40], '1h': [40, 40, 40], session: [40, -40, 40] });
const byTf = {};
for (const r of agreeRows) (byTf[r.timeframe] = byTf[r.timeframe] || []).push(r);
const agreement = core.buildTimeframeAgreement(byTf, 'XLK');
check('agreement has one lane per timeframe', agreement.lanes.length === 4);
check('agreement lanes are in timeframe order', agreement.lanes.map((l) => l.tf).join(',') === '5m,30m,1h,session');
check('agreement columns align across timeframes', agreement.captures.length === 3);
check('agreement full alignment scores 1', agreement.agreement[0].score === 1);
check('agreement three of four scores 0.75', approx(agreement.agreement[1].score, 0.75, 1e-9));
check('agreement counts fully aligned columns', agreement.alignedColumns === 1);
check('agreement average is over full columns', approx(agreement.agreementPct, (1 + 0.75 + 0.75) / 3, 1e-9));
check('agreement ignores other sectors', core.buildTimeframeAgreement(byTf, 'XLE').captures.length === 0);
check('agreement of nothing is safe', core.buildTimeframeAgreement({}, 'XLK').agreementPct === null);
check('agreementLabel full', core.agreementLabel(1) === 'All timeframes aligned');
check('agreementLabel three', core.agreementLabel(0.75) === 'Three of four aligned');
check('agreementLabel split', core.agreementLabel(0.5) === 'Split two and two');
check('agreementLabel no data', core.agreementLabel(null) === 'No data');

/* ── Signal overlay (context only) ── */
check('AAPL maps to XLK', core.tickerSectorEtf('AAPL') === 'XLK');
check('NVDA maps to XLK', core.tickerSectorEtf('NVDA') === 'XLK');
check('META maps to XLC', core.tickerSectorEtf('META') === 'XLC');
check('AMZN maps to XLY', core.tickerSectorEtf('AMZN') === 'XLY');
check('TSLA maps to XLY', core.tickerSectorEtf('TSLA') === 'XLY');
check('SPY maps to the broad-market lane', core.tickerSectorEtf('SPY') === core.BROAD_MARKET_KEY);
check('unknown ticker maps to nothing', core.tickerSectorEtf('GME') === null);

const signalTape = core.buildHeatTape(atlasRows(6));
const marks = core.alignSignalsToTape([
    { stock: 'AAPL', contract_type: 'Call', timestamp: '2026-07-27T14:11:00.000Z' },
    { stock: 'SPY', contract_type: 'Put', timestamp: '2026-07-27T14:21:30.000Z' },
    { stock: 'TSLA', contract_type: 'Call', timestamp: '2026-07-26T14:00:00.000Z' },
    { stock: 'META', contract_type: 'Call', timestamp: '2026-07-27T23:00:00.000Z' },
], signalTape);
check('signal lands on the preceding capture', marks[0].captureIndex === 2);
check('signal before the window is dropped', marks.every((m) => m.ticker !== 'TSLA'));
check('signal after the window is dropped', marks.every((m) => m.ticker !== 'META'));
check('two in-window signals survive', marks.length === 2);
check('SPY is flagged broad, not placed on a sector row', marks[1].broad === true && marks[1].etf === null);
check('sector signal carries the heat at that capture', marks[0].heatAtEntry === signalTape.sectors.find((s) => s.etf === 'XLK').cells[2].heat);
check('signal marks are chronological', marks[0].ms < marks[1].ms);
check('signals with no tape are dropped', core.alignSignalsToTape([{ stock: 'AAPL', timestamp: '2026-07-27T14:11:00.000Z' }], core.buildHeatTape([])).length === 0);
check('signal mark description is fenced as context',
    /context only, not a cause or an outcome/i.test(core.describeSignalMark(marks[0])));
check('broad signal description says no single sector',
    /broad market alert/i.test(core.describeSignalMark(marks[1])));

/* ── Window trimming ── */
const multiDay = [
    ...atlasRows(2, { startIso: '2026-07-24T14:00:00.000Z' }),
    ...atlasRows(2, { startIso: '2026-07-27T14:00:00.000Z' }),
    ...atlasRows(2, { startIso: '2026-07-28T14:00:00.000Z' }),
];
check('trim keeps the newest day only', new Set(core.filterRecentTradingDays(multiDay, 1).map(core.rowDayKey)).size === 1);
check('trim keeps two newest days', new Set(core.filterRecentTradingDays(multiDay, 2).map(core.rowDayKey)).size === 2);
check('trim beyond available days keeps all', new Set(core.filterRecentTradingDays(multiDay, 30).map(core.rowDayKey)).size === 3);
check('trim of nothing is empty', core.filterRecentTradingDays([], 5).length === 0);
check('rowDayKey prefers market_date', core.rowDayKey({ market_date: '2026-07-27' }) === '2026-07-27');
check('queryFloorDate reaches back past the window',
    core.queryFloorDate(Date.parse('2026-07-29T14:00:00Z'), 5) < '2026-07-24');

/* ── Atlas summary ── */
const summary = core.summarizeAtlas({ tape, matrix, regime });
check('summary counts captures', summary.captureCount === 6);
check('summary names the hottest sector', summary.hottest.etf === 'XLE');
check('summary names the coldest sector', summary.coldest.etf === 'XLK');
check('summary carries the top pair', summary.topPair.source_etf === 'XLI');
check('summary reports average dispersion', summary.avgDispersion > 0);
check('summary of an empty tape is null', core.summarizeAtlas({ tape: core.buildHeatTape([]), matrix, regime: [] }) === null);

/* ── Tape geometry ── */
const geo = core.tapeGeometry({ captureCount: 80, sectorCount: 11 });
check('tape geometry fits the viewBox width', geo.width <= core.TAPE_LAYOUT.width + 0.001);
check('tape cell width is positive', geo.cellWidth > 0);
check('tape cell width is capped', core.tapeGeometry({ captureCount: 2, sectorCount: 11 }).cellWidth === core.TAPE_LAYOUT.maxCellWidth);
check('dense tape keeps a minimum cell width', core.tapeGeometry({ captureCount: 5000, sectorCount: 11 }).cellWidth === core.TAPE_LAYOUT.minCellWidth);
check('tape rows do not overlap', core.rowY(1, geo) - core.rowY(0, geo) === geo.rowHeight + geo.rowGap);
check('tape columns advance by cell width', approx(core.columnX(1, geo) - core.columnX(0, geo), geo.cellWidth, 1e-9));
check('tape grid starts after the labels', core.columnX(0, geo) === core.TAPE_LAYOUT.labelWidth);
check('regime strip sits below the axis', geo.regimeTop > geo.axisTop);
check('tape height covers every band', geo.height === geo.regimeTop + geo.regimeHeight);
check('tape without marks has no mark lane', core.tapeGeometry({ captureCount: 10, sectorCount: 11, withMarks: false }).markLane === 0);

const singleDayTicks = core.tapeAxisTicks(tape.captures);
check('single-day ticks are time ticks', singleDayTicks.every((t) => t.kind === 'time'));
check('single-day ticks include the last column',
    singleDayTicks[singleDayTicks.length - 1].index === tape.captureCount - 1);
const multiDayTape = core.buildHeatTape(multiDay);
const multiDayTicks = core.tapeAxisTicks(multiDayTape.captures);
check('multi-day ticks are day ticks', multiDayTicks.every((t) => t.kind === 'day'));
check('multi-day ticks are one per day', multiDayTicks.length === 3);
check('axis ticks of nothing are empty', core.tapeAxisTicks([]).length === 0);

/* ── Atlas constants ── */
check('three atlas ranges', core.ATLAS_RANGES.length === 3);
check('long window reads the rollup', core.atlasRange('2w').source === 'daily');
check('short windows read captures',
    core.atlasRange('1d').source === 'capture' && core.atlasRange('5d').source === 'capture');
check('unknown range falls back to the first', core.atlasRange('zzz').id === core.ATLAS_RANGES[0].id);
check('eleven canonical sector ETFs', core.SECTOR_ETFS.length === 11);
check('sector ETFs are unique', new Set(core.SECTOR_ETFS.map((s) => s.etf)).size === 11);

/* ── Atlas page + guard wiring ── */
check('page has the atlas view toggle', pageHtml.includes('data-view="atlas"') && pageHtml.includes('data-view="map"'));
check('page has all three atlas ranges',
    pageHtml.includes('data-range="1d"') && pageHtml.includes('data-range="5d"') && pageHtml.includes('data-range="2w"'));
check('page has the tape, matrix, and strip targets',
    pageHtml.includes('id="sf-tape"') && pageHtml.includes('id="sf-matrix"') && pageHtml.includes('id="sf-tf-strip"'));
check('page has a table view of the tape', pageHtml.includes('id="sf-atlas-table"'));
check('atlas repeats the model-estimate disclosure',
    (pageHtml.match(/Rotation relationships are model generated estimates/g) || []).length >= 2);
check('atlas fences aggregation as still modeled',
    pageHtml.includes('Aggregating captures across a window does not turn these estimates into measurements'));
check('atlas fences the alert overlay as context only',
    pageHtml.includes('They are context only, not a claim that rotation caused the alert'));
check('atlas refuses a performance claim from the overlay',
    pageHtml.includes('far too small to support a performance conclusion'));

check('app pages atlas reads instead of trusting one response', appJs.includes('fetchAllRows') && appJs.includes('.range('));

// Paging an unordered query lets Postgres repeat rows on one page and drop
// them from another, which draws a tape with duplicated or missing columns and
// reports no error. Every paged query needs a total order, so a second
// tiebreaker .order() must follow the timestamp/date one.
const pagedQueries = appJs.split('fetchAllRows(() => supabase').slice(1);
check('every paged query is built', pagedQueries.length === 5);
check('every paged query has a tiebreaker order', pagedQueries.every((chunk) => {
    const head = chunk.slice(0, chunk.indexOf('controller.signal') + 1 || 900);
    return (head.match(/\.order\(/g) || []).length >= 2;
}));

// Cache-busting: sector-flow.html was already in members' browser history, so a
// stale cached app module leaves the new atlas button wired to nothing. The
// module's own imports are separate requests, so they need the token too.
const ASSET_VERSION_RE = /\?v=\d{8}-[a-z]+/;
check('page versions the sector-flow stylesheet',
    /pages\/sector-flow\.css\?v=\d{8}-[a-z]+/.test(pageHtml));
check('page versions the app module',
    /pages\/sector-flow-app\.js\?v=\d{8}-[a-z]+/.test(pageHtml));
check('app versions its core and render imports',
    (appJs.match(/sector-flow-(core|render)\.mjs\?v=\d{8}-[a-z]+/g) || []).length === 2);
check('render versions its core import', ASSET_VERSION_RE.test(
    (readFileSync(join(repoRoot, 'assets/js/pages/sector-flow-render.mjs'), 'utf8')
        .match(/import \* as core from '[^']+'/) || [''])[0]));
check('app reads the rollup views for the long window',
    appJs.includes("from('sector_flow_daily')") && appJs.includes("from('sector_flow_edge_daily')"));
check('app degrades when the rollup is missing', appJs.includes('Two-week view needs the rollup views'));
check('atlas signal fetch never blocks the tape', appJs.includes('/* context only */'));

const rollupMigration = readFileSync(join(repoRoot, 'supabase/migrations/20260729000001_sector_flow_rollups.sql'), 'utf8');
check('rollup views are security_invoker', (rollupMigration.match(/security_invoker = true/g) || []).length === 2);
check('rollup views grant select to authenticated only',
    rollupMigration.includes('grant select on public.sector_flow_daily to authenticated')
    && rollupMigration.includes('revoke all on public.sector_flow_daily from anon'));
check('rollup migration creates no tables', !/create table/i.test(rollupMigration));
check('rollup migration is flagged manual', /never run automatically/i.test(rollupMigration));

/* ══════════════════════════════════════════════════════════════════
   Sector constituents — which company moved the sector
   ══════════════════════════════════════════════════════════════════ */

const CONSTITUENT_PAYLOAD = {
    holdings_as_of: '2026-07-31',
    quote_at: 1785600000,
    priced: true,
    reason: 'ok',
    sectors: {
        XLK: {
            sector_name: 'Technology',
            etf_change_pct: -1.2,
            top_weight_pct: 43.84,
            holdings: [
                { symbol: 'NVDA', name: 'NVIDIA', weight: 13.53, change_pct: -2.8, contribution_pp: -0.379 },
                { symbol: 'AAPL', name: 'Apple', weight: 12.79, change_pct: -1.1, contribution_pp: -0.141 },
                { symbol: 'MSFT', name: 'Microsoft', weight: 7.97, change_pct: -0.9, contribution_pp: -0.072 },
                { symbol: 'AVGO', name: 'Broadcom', weight: 4.99, change_pct: -3.4, contribution_pp: -0.17 },
                { symbol: 'AMD', name: 'Advanced Micro Devices', weight: 4.56, change_pct: 0.8, contribution_pp: 0.036 },
            ],
        },
    },
};

const conView = core.sectorConstituents(CONSTITUENT_PAYLOAD, 'XLK');
check('constituents view resolves a sector', conView !== null && conView.etf === 'XLK');
check('constituents keep the fund and quote context',
    conView.sectorName === 'Technology' && conView.quoteAt === 1785600000 && conView.priced === true);
// Ranked by absolute contribution, so a mid-weight name with a big move
// outranks a heavier name that barely moved. AVGO must beat AAPL here.
check('constituents rank by absolute contribution, not weight',
    conView.holdings.map((h) => h.symbol).join(',') === 'NVDA,AVGO,AAPL,MSFT,AMD');
check('constituents expose the widest contribution for bar scaling',
    approx(conView.maxAbsContribution, 0.379, 1e-9));
check('contribution share is relative to the widest bar',
    approx(core.contributionShare(conView.holdings[0], conView.maxAbsContribution), 1, 1e-9)
    && core.contributionShare(conView.holdings[4], conView.maxAbsContribution) < 0.11);
check('contribution share is zero without a contribution',
    core.contributionShare({ contributionPp: null }, 0.379) === 0);
check('contribution formats with a sign and a pp unit',
    core.formatContribution(-0.379) === '-0.38pp' && core.formatContribution(0.036) === '+0.04pp');
check('contribution formats missing data honestly', core.formatContribution(null) === '—');

const conSummary = core.describeConstituents(conView);
check('constituent summary names the biggest mover and its direction',
    conSummary.startsWith('NVDA dragged XLK the hardest at -0.38pp'));
check('constituent summary never claims measured money flow',
    !/money (flow|moved)|capital (flow|moved)/i.test(conSummary));

// Unpriced payloads must degrade to weights, never to invented numbers.
const unpriced = core.sectorConstituents({
    holdings_as_of: '2026-07-31', priced: false, reason: 'no_api_key',
    sectors: { XLK: { sector_name: 'Technology', top_weight_pct: 43.84, holdings: [
        { symbol: 'AAPL', name: 'Apple', weight: 12.79, change_pct: null, contribution_pp: null },
        { symbol: 'NVDA', name: 'NVIDIA', weight: 13.53, change_pct: null, contribution_pp: null },
    ] } },
}, 'XLK');
check('unpriced constituents fall back to weight order',
    unpriced.priced === false && unpriced.holdings[0].symbol === 'NVDA');
check('unpriced constituents surface why prices are missing', unpriced.reason === 'no_api_key');
check('unpriced constituents produce no summary', core.describeConstituents(unpriced) === null);
check('constituents return null for an unknown sector',
    core.sectorConstituents(CONSTITUENT_PAYLOAD, 'XLE') === null
    && core.sectorConstituents(null, 'XLK') === null);

const holdingsRaw = readFileSync(join(repoRoot, 'backend/data/sector_holdings.json'), 'utf8');
const holdings = JSON.parse(holdingsRaw);
check('holdings dataset covers all eleven sectors', Object.keys(holdings.sectors).length === 11);
check('holdings dataset matches the atlas ETF list',
    core.SECTOR_ETFS.every((s) => Array.isArray(holdings.sectors[s.etf]?.holdings)));
check('holdings dataset carries five names per sector',
    Object.values(holdings.sectors).every((s) => s.holdings.length === 5));
check('holdings weights are plausible percentages',
    Object.values(holdings.sectors).every((s) => s.holdings.every(
        (h) => typeof h.weight === 'number' && h.weight > 0 && h.weight < 50)));
check('holdings weights never exceed the whole fund',
    Object.values(holdings.sectors).every(
        (s) => s.holdings.reduce((t, h) => t + h.weight, 0) < 100));
check('holdings symbols are unique within a sector',
    Object.values(holdings.sectors).every(
        (s) => new Set(s.holdings.map((h) => h.symbol)).size === 5));
// The weights are a dated snapshot. Anything that ships them must be able to
// say when they were captured and where they came from.
check('holdings dataset is dated and sourced',
    /^\d{4}-\d{2}-\d{2}$/.test(holdings.as_of) && typeof holdings.source === 'string'
    && holdings.source.length > 20);

const sectorRoute = readFileSync(join(repoRoot, 'backend/routes/sector.py'), 'utf8');
check('constituents route is registered on the app',
    sectorRoute.includes("@app.route('/api/sector/constituents')"));
check('constituents route reads its key from the environment',
    sectorRoute.includes("os.environ.get('FINNHUB_API'"));
check('constituents route accepts either Finnhub variable name',
    sectorRoute.includes("os.environ.get('FINNHUB_API_KEY'"));
check('constituents route no longer depends on Polygon', !sectorRoute.includes('POLYGON'));
// 66 symbols against a 60/min tier: the sweep must be paced, and it must not
// happen inside a request or the endpoint times out.
// One sector at a time (6 quotes), not a 66-symbol sweep: that is what keeps
// the response inline and under the rate limit.
check('constituents route prices one sector per request',
    sectorRoute.includes("request.args.get('etf')"));
check('constituents route caches quotes across sectors and members',
    sectorRoute.includes('_QUOTES') && /QUOTE_TTL_SECONDS/.test(sectorRoute));
check('constituents route reports why prices are missing',
    ["'no_api_key'", "'rate_limited'", "'ok'"].every((r) => sectorRoute.includes(r))
    && sectorRoute.includes("'key_present'"));
check('constituents route never returns the key itself',
    !/jsonify\([^)]*FINNHUB/s.test(sectorRoute) && !sectorRoute.includes("'key':"));
check('constituents route reads the key at call time',
    sectorRoute.includes('def _finnhub_key()'));
check('constituents route handles the rate-limit response',
    sectorRoute.includes('429'));
check('constituents route maps dotted tickers for Finnhub',
    /replace\((["'])\.\1,\s*(["'])-\2\)/.test(sectorRoute));
check('constituents route never hardcodes a key', !/apiKey=[A-Za-z0-9_]{8,}/.test(sectorRoute));
check('constituents route degrades to weights without prices',
    sectorRoute.includes("'priced'") && sectorRoute.includes('_load_holdings()'));
check('main_flask imports the sector route',
    readFileSync(join(repoRoot, 'backend/main_flask.py'), 'utf8').includes('from routes.sector import'));

const conPageHtml = readFileSync(join(repoRoot, 'sector-flow.html'), 'utf8');
check('page uses one responsive constituent container',
    conPageHtml.includes('id="sf-constituents"') && !conPageHtml.includes('id="sf-mobile-constituents"'));
check('V2 assets are cache-busted together',
    (conPageHtml.match(/v=20260801-v2/g) || []).length >= 2
    && appJs.includes('sector-flow-core.mjs?v=20260801-v2')
    && appJs.includes('sector-flow-render.mjs?v=20260801-v2'));
check('app fetches constituents from the Flask backend',
    appJs.includes('/api/sector/constituents'));
check('app requests constituents for the selected sector only',
    appJs.includes('/api/sector/constituents?etf=') && appJs.includes('encodeURIComponent(etf)'));
check('app does not refetch a sector it already priced',
    appJs.includes('contribution_pp != null') && appJs.includes('constituentRequests'));

// Nav: the tool has to be reachable from the nav, not just by URL.
const navManifest = JSON.parse(readFileSync(join(repoRoot, 'assets/data/nav-manifest.json'), 'utf8'));
check('sector flow is in the nav Tools menu',
    navManifest.toolsLinks.some((l) => l.href === 'sector-flow' && /sector/i.test(l.label)));
const navComponent = readFileSync(join(repoRoot, 'assets/js/nav-component.js'), 'utf8');
check('nav fallback list matches the manifest', navComponent.includes("href: 'sector-flow'"));
check('generated nav manifest is in sync with its source',
    readFileSync(join(repoRoot, 'assets/js/nav-manifest.js'), 'utf8').includes('"sector-flow"'));
// The tools list is duplicated in four places. Miss one and the link appears
// on some pages and not others, which is worse than missing everywhere.
check('every nav tools list carries the same entry',
    [ 'assets/js/nav-component.js', 'assets/js/nav-markup.mjs', 'assets/js/nav-manifest.js' ]
        .every((rel) => readFileSync(join(repoRoot, rel), 'utf8').includes('sector-flow')));

const renderSrc = readFileSync(join(repoRoot, 'assets/js/pages/sector-flow-render.mjs'), 'utf8');
check('render module has no fetch', !renderSrc.includes('fetch('));
check('render module has no auth', !renderSrc.includes('supabase'));

// The render and app modules are only ever read as text above, so a syntax
// error in either would sail through every other assertion and surface only in
// the browser. `node --check` parses the file without resolving its imports,
// which matters because both use browser root-absolute specifiers that Node
// cannot resolve.
for (const rel of [
    'assets/js/pages/sector-flow-render.mjs',
    'assets/js/pages/sector-flow-app.js',
    'assets/js/pages/sector-flow-core.mjs',
]) {
    let parsed = true;
    try {
        execFileSync(process.execPath, ['--check', join(repoRoot, rel)], { stdio: 'pipe' });
    } catch (error) {
        parsed = false;
        console.error(`  ✗ ${rel} does not parse: ${String(error.stderr || error.message).split('\n').slice(0, 3).join(' ')}`);
    }
    check(`${rel} parses`, parsed);
}

check('render module exports every atlas renderer',
    ['renderHeatTape', 'renderEdgeMatrix', 'renderTimeframeStrip', 'renderAtlasTable',
        'renderHeatLegend', 'renderMatrixLegend', 'renderAtlasSummary', 'renderMatrixTop']
        .every((name) => new RegExp(`export function ${name}\\b`).test(renderSrc)));

const cssSrc = readFileSync(join(repoRoot, 'assets/css/pages/sector-flow.css'), 'utf8');
check('atlas heat ramp has a neutral midpoint', cssSrc.includes('--sf-tape-zero'));
check('atlas ramps are declared as variables',
    cssSrc.includes('--sf-tape-pos-3') && cssSrc.includes('--sf-matrix-4'));
check('atlas never uses overflow hidden', !/\.sf-(tape|matrix|atlas)[^{]*\{[^}]*overflow:\s*hidden/.test(cssSrc));
check('wide atlas grids scroll in their own container', cssSrc.includes('.sf-tape-wrap, .sf-matrix-wrap'));

if (failed > 0) {
    console.error(`\n[sector-flow tests] FAILED: ${failed} of ${passed + failed}`);
    process.exit(1);
}
console.log(`[sector-flow tests] OK: ${passed} assertions passed`);
