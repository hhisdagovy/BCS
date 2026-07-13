#!/usr/bin/env node
/**
 * Sector Rotation Flow — frontend test suite (node, zero dependencies).
 * Covers the pure page logic in assets/js/pages/sector-flow-core.mjs plus
 * static gate checks on the page files. Run: node scripts/test-sector-flow.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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
const positions = core.nodePositions(11);
check('11 node positions', positions.length === 11);
check('positions unique', new Set(positions.map((p) => `${p.x},${p.y}`)).size === 11);
check('positions inside viewBox', positions.every((p) =>
    p.x >= 0 && p.x <= core.MAP_VIEWBOX.width && p.y >= 0 && p.y <= core.MAP_VIEWBOX.height));
const pathA = core.edgePath(positions[0], positions[5]);
const pathB = core.edgePath(positions[1], positions[6]);
check('edgePath is a cubic path', /^M [\d.]+ [\d.]+ C /.test(pathA));
check('edgePath distinct per pair', pathA !== pathB);
check('edge width scales with strength', core.edgeStrokeWidth(100) > core.edgeStrokeWidth(10));
check('edge width bounded', approx(core.edgeStrokeWidth(0), 1.5) && approx(core.edgeStrokeWidth(100), 6.5));
check('edge opacity scales with confidence', core.edgeOpacity(0.9) > core.edgeOpacity(0.3));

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
check('sector-flow app is a module', pageHtml.includes('<script type="module" src="assets/js/pages/sector-flow-app.js">'));
check('sector-flow carries the model-estimate disclosure',
    pageHtml.includes('Rotation relationships are model generated estimates')
    && pageHtml.includes('do not represent directly observed transfers of capital between sectors'));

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
check('dashboard has sector rotation preview card', dashboardHtml.includes('card-sector-flow'));
check('dashboard preview links to sector-flow', dashboardHtml.includes('href="sector-flow"'));

const dashboardApp = readFileSync(join(repoRoot, 'assets/js/pages/dashboard-app.js'), 'utf8');
check('dashboard preview fails to honest empty state', dashboardApp.includes("fail('Not available yet.')"));
check('dashboard preview does not import page modules of another page', !dashboardApp.includes('sector-flow-core'));

const legalGuards = readFileSync(join(repoRoot, 'scripts/legal-guards.mjs'), 'utf8');
check('legal-guards enforces sector-flow gate', legalGuards.includes("'sector-flow.html'"));

const migration = readFileSync(join(repoRoot, 'supabase/migrations/20260712000001_sector_flow.sql'), 'utf8');
check('migration enables RLS on snapshots', migration.includes('alter table public.sector_flow_snapshots enable row level security'));
check('migration enables RLS on edges', migration.includes('alter table public.sector_flow_edges enable row level security'));
check('migration read policy is authenticated-only', migration.includes('to authenticated'));
check('migration has snapshot unique constraint', migration.includes('unique (captured_at, timeframe, etf)'));
check('migration has edge unique constraint', migration.includes('unique (captured_at, timeframe, source_etf, destination_etf)'));
check('migration grants no browser writes', !/for (insert|update|delete)/.test(migration));

if (failed > 0) {
    console.error(`\n[sector-flow tests] FAILED: ${failed} of ${passed + failed}`);
    process.exit(1);
}
console.log(`[sector-flow tests] OK: ${passed} assertions passed`);
