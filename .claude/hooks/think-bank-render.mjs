// Think Bank static renderer.
// Reads .claude/think-bank.json, settles a force-directed layout, and writes a
// fully self-contained .claude/think-bank.html: an inline SVG graph that renders
// with NO JavaScript (so it shows in any file preview / sandboxed webview), plus a
// readable, categorized list of every thought. Run via: think-bank.sh build.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

// Script lives at .claude/hooks/think-bank-render.mjs → resolve two levels up to repo root.
// Using import.meta.url makes paths correct regardless of CWD or CLAUDE_PROJECT_DIR.
const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');

const JSON_PATH   = join(REPO_ROOT, '.claude', 'think-bank.json');
const OUT         = join(REPO_ROOT, '.claude', 'think-bank.html');
const OUT3        = join(REPO_ROOT, '.claude', 'think-bank-3d.html');
const OUT_DEPLOY  = join(REPO_ROOT, 'think-bank.html'); // staff-gated page published to the site at /think-bank
const APP3D       = join(REPO_ROOT, '.claude', 'hooks', 'think-bank-3d.app.js');
const CSS3D       = join(REPO_ROOT, '.claude', 'hooks', 'think-bank-3d.css');
// Categories whose thoughts must never enter the deployed payload. Client-side gating
// hides the UI, not the page source, so anything exploitable (security findings) stays
// local only. These nodes remain in .claude/ (excluded from the Pages build).
const DEPLOY_EXCLUDE = new Set(['security']);

let data;
try {
  data = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
} catch (err) {
  // A corrupt memory file must never take down the whole site deploy. Warn loudly,
  // skip rendering the (staff-only, non-critical) /think-bank page, and let the rest
  // of the Pages build proceed. Fix the JSON and re-deploy to refresh the page.
  console.error(`[think-bank-render] SKIPPED — ${JSON_PATH} is not valid JSON: ${err.message}`);
  console.error('[think-bank-render] Site deploy continues; /think-bank page not updated this run.');
  process.exit(0);
}
const cats = data.categories || [];
const catColor = Object.fromEntries(cats.map(c => [c.id, c.color]));
const catName = Object.fromEntries(cats.map(c => [c.id, c.name]));
const colorOf = n => catColor[n.category] || '#b3a17d';

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- Force layout (settled synchronously, then frozen into the SVG) ----
const nodes = data.nodes.map((n, i) => {
  const a = i / data.nodes.length * Math.PI * 2;
  return { ...n, x: Math.cos(a) * 70, y: Math.sin(a) * 70, vx: 0, vy: 0, deg: 0 };
});
const idx = Object.fromEntries(nodes.map(n => [n.id, n]));
const edges = (data.edges || []).filter(e => idx[e.from] && idx[e.to]);
edges.forEach(e => { idx[e.from].deg++; idx[e.to].deg++; });

let alpha = 1;
for (let t = 0; t < 600; t++) {
  const k = alpha;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 0.01, d = Math.sqrt(d2);
      const rep = 3000 / d2, fx = dx / d * rep, fy = dy / d * rep;
      a.vx += fx * k; a.vy += fy * k; b.vx -= fx * k; b.vy -= fy * k;
    }
  }
  edges.forEach(e => {
    const a = idx[e.from], b = idx[e.to];
    let dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 0.01;
    const f = (d - 115) * 0.02 * k, fx = dx / d * f, fy = dy / d * f;
    a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
  });
  nodes.forEach(n => { n.vx += (-n.x) * 0.006 * k; n.vy += (-n.y) * 0.006 * k; n.vx *= 0.85; n.vy *= 0.85; n.x += n.vx; n.y += n.vy; });
  alpha = Math.max(alpha * 0.99, 0.02);
}

const radius = n => 13 + Math.min(n.deg, 6) * 3;
let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
nodes.forEach(n => { const r = radius(n) + 46; // room for the label under each node
  minx = Math.min(minx, n.x - r); miny = Math.min(miny, n.y - r);
  maxx = Math.max(maxx, n.x + r); maxy = Math.max(maxy, n.y + r); });
const pad = 24;
const vbx = minx - pad, vby = miny - pad, vbw = (maxx - minx) + pad * 2, vbh = (maxy - miny) + pad * 2;

// ---- SVG ----
const edgeSvg = edges.map(e => {
  const a = idx[e.from], b = idx[e.to];
  return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="rgba(201,176,55,0.28)" stroke-width="1.5"/>`;
}).join('');

const nodeSvg = nodes.map(n => {
  const r = radius(n);
  return `<a href="#node-${esc(n.id)}">`
    + `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${r}" fill="${colorOf(n)}" stroke="rgba(0,0,0,0.35)" stroke-width="1"/>`
    + `<text x="${n.x.toFixed(1)}" y="${(n.y + r + 16).toFixed(1)}" text-anchor="middle" font-size="15" font-weight="700" fill="rgba(255,255,255,0.82)" font-family="-apple-system,Segoe UI,Roboto,sans-serif">${esc(n.shortName || n.name)}</text>`
    + `</a>`;
}).join('');

const svg = `<svg viewBox="${vbx.toFixed(0)} ${vby.toFixed(0)} ${vbw.toFixed(0)} ${vbh.toFixed(0)}" xmlns="http://www.w3.org/2000/svg" class="graph" role="img" aria-label="Think Bank knowledge graph">`
  + `<g>${edgeSvg}</g><g>${nodeSvg}</g></svg>`;

// ---- Legend ----
const legend = cats.filter(c => nodes.some(n => n.category === c.id)).map(c => {
  const count = nodes.filter(n => n.category === c.id).length;
  return `<span class="chip"><span class="dot" style="background:${c.color}"></span>${esc(c.name)} (${count})</span>`;
}).join('');

// ---- Readable list, grouped by category ----
const list = cats.filter(c => nodes.some(n => n.category === c.id)).map(c => {
  const items = nodes.filter(n => n.category === c.id).map(n => {
    const rel = edges.filter(e => e.from === n.id || e.to === n.id).map(e => {
      const other = e.from === n.id ? idx[e.to] : idx[e.from];
      const dir = e.from === n.id ? e.rel : ('&larr; ' + e.rel);
      return `<a class="lnk" href="#node-${esc(other.id)}">${esc(other.shortName || other.name)} <span class="rel">(${dir})</span></a>`;
    }).join('');
    const tags = (n.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('');
    return `<article class="card" id="node-${esc(n.id)}">`
      + `<div class="cardhead"><span class="dot" style="background:${colorOf(n)}"></span><h3>${esc(n.shortName || n.name)}</h3></div>`
      + `<p class="learned">${esc(n.learned)}</p>`
      + `<p class="ctx"><span class="lbl">Where it came from</span>${esc(n.context)}</p>`
      + (tags ? `<div class="tags">${tags}</div>` : '')
      + (rel ? `<div class="links"><span class="lbl">Linked</span>${rel}</div>` : '')
      + `<div class="meta">${esc(n.source || '')} · ${esc(n.confidence || '')} · ${esc(n.updated || n.created || '')}</div>`
      + `</article>`;
  }).join('');
  return `<section class="catsec"><h2><span class="dot" style="background:${c.color}"></span>${esc(c.name)}</h2>${items}</section>`;
}).join('');

const html = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Think Bank — Knowledge Web</title>
<style>
  :root{--gold:#c9b037;--gold-soft:#E2CFB5;--bg:#080B0F;--panel:rgba(10,14,22,0.72);--line:rgba(201,176,55,0.18);--muted:#A0A0A0}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%}
  .wrap{max-width:760px;margin:0 auto;padding:20px 16px 60px}
  h1{font-size:1.2rem;margin:0 0 4px}.h1 b{color:var(--gold-soft)}
  .sub{color:var(--muted);font-size:0.74rem;margin:0 0 14px;line-height:1.4}
  .graph{width:100%;height:auto;display:block;background:radial-gradient(circle at 50% 40%,rgba(201,176,55,0.05),transparent 70%);
    border:1px solid var(--line);border-radius:14px;margin-bottom:14px}
  .legend{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:22px}
  .chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;font-size:0.62rem;font-weight:700;
    border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);color:rgba(255,255,255,0.66)}
  .dot{width:9px;height:9px;border-radius:50%;flex:none}
  .catsec{margin-bottom:26px}
  .catsec>h2{display:flex;align-items:center;gap:8px;font-size:0.7rem;text-transform:uppercase;letter-spacing:0.14em;
    color:rgba(255,255,255,0.5);margin:0 0 10px;font-weight:800}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:13px;padding:14px;margin-bottom:10px;
    box-shadow:0 10px 28px rgba(0,0,0,0.3)}
  .card:target{border-color:rgba(201,176,55,0.55);box-shadow:0 0 0 2px rgba(201,176,55,0.25)}
  .cardhead{display:flex;align-items:center;gap:8px;margin-bottom:8px}
  .cardhead h3{margin:0;font-size:0.96rem}
  .learned{margin:0 0 10px;font-size:0.82rem;line-height:1.5;color:rgba(255,255,255,0.9)}
  .ctx{margin:0 0 10px;font-size:0.74rem;line-height:1.5;color:var(--muted)}
  .lbl{display:block;font-size:0.54rem;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:rgba(255,255,255,0.4);margin-bottom:3px}
  .tags{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px}
  .tag{font-size:0.6rem;color:rgba(255,255,255,0.5);background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.08);border-radius:5px;padding:2px 7px}
  .links{margin-bottom:10px}
  .lnk{display:block;font-size:0.76rem;color:var(--gold-soft);text-decoration:none;padding:3px 0}
  .rel{color:var(--muted);font-style:italic}
  .meta{font-size:0.62rem;color:rgba(255,255,255,0.35)}
  a{color:var(--gold-soft)}
  text{pointer-events:none}
</style></head>
<body><div class="wrap">
  <h1 class="h1">Think <b>Bank</b> Web</h1>
  <p class="sub">${nodes.length} thoughts, ${edges.length} links. The map renders with no scripts, so it shows anywhere. Tap a node to jump to what was learned. For the spatial 3D version (orbit, zoom, isolate categories), open <code>think-bank-3d.html</code> in a real browser. Generated by think-bank.sh build.</p>
  ${svg}
  <div class="legend">${legend}</div>
  ${list}
</div></body></html>`;

writeFileSync(OUT, html);

// ---- 3D spatial explorer ----
// Categories get real spatial neighborhoods. Edges still pull related thoughts
// together, so cross-category learning remains visible instead of becoming a list.
const activeCategories = cats.filter(category => data.nodes.some(node => node.category === category.id));
const categoryCenters = Object.fromEntries(activeCategories.map((category, index) => {
  const phi = Math.acos(1 - 2 * (index + 0.5) / activeCategories.length);
  const theta = Math.PI * (1 + Math.sqrt(5)) * index;
  return [category.id, {
    x: Math.sin(phi) * Math.cos(theta) * 175,
    y: Math.sin(phi) * Math.sin(theta) * 175,
    z: Math.cos(phi) * 175,
  }];
}));
const categoryOrdinals = {};
const n3 = data.nodes.map(node => {
  const ordinal = categoryOrdinals[node.category] || 0;
  categoryOrdinals[node.category] = ordinal + 1;
  const center = categoryCenters[node.category] || { x: 0, y: 0, z: 0 };
  const phi = Math.acos(1 - 2 * ((ordinal % 31) + 0.5) / 31);
  const theta = Math.PI * (1 + Math.sqrt(5)) * ordinal;
  return {
    ...node,
    x: center.x + Math.sin(phi) * Math.cos(theta) * 26,
    y: center.y + Math.sin(phi) * Math.sin(theta) * 26,
    z: center.z + Math.cos(phi) * 26,
    vx: 0, vy: 0, vz: 0, deg: 0,
  };
});
const i3 = Object.fromEntries(n3.map(node => [node.id, node]));
const e3 = (data.edges || []).filter(edge => i3[edge.from] && i3[edge.to]);
e3.forEach(edge => { i3[edge.from].deg += 1; i3[edge.to].deg += 1; });

let a3 = 1;
for (let tick = 0; tick < 850; tick++) {
  const strength = a3;
  for (let i = 0; i < n3.length; i++) {
    const A = n3[i];
    for (let j = i + 1; j < n3.length; j++) {
      const B = n3[j];
      const dx = A.x - B.x;
      const dy = A.y - B.y;
      const dz = A.z - B.z;
      const d2 = dx * dx + dy * dy + dz * dz || 0.01;
      const distance = Math.sqrt(d2);
      const repulsion = 1700 / d2;
      const fx = dx / distance * repulsion;
      const fy = dy / distance * repulsion;
      const fz = dz / distance * repulsion;
      A.vx += fx * strength; A.vy += fy * strength; A.vz += fz * strength;
      B.vx -= fx * strength; B.vy -= fy * strength; B.vz -= fz * strength;
    }
  }
  e3.forEach(edge => {
    const A = i3[edge.from];
    const B = i3[edge.to];
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const dz = B.z - A.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
    const pull = (distance - 82) * 0.012 * strength;
    const fx = dx / distance * pull;
    const fy = dy / distance * pull;
    const fz = dz / distance * pull;
    A.vx += fx; A.vy += fy; A.vz += fz;
    B.vx -= fx; B.vy -= fy; B.vz -= fz;
  });
  n3.forEach(node => {
    const center = categoryCenters[node.category] || { x: 0, y: 0, z: 0 };
    node.vx += (center.x - node.x) * 0.007 * strength;
    node.vy += (center.y - node.y) * 0.007 * strength;
    node.vz += (center.z - node.z) * 0.007 * strength;
    node.vx *= 0.86; node.vy *= 0.86; node.vz *= 0.86;
    node.x += node.vx; node.y += node.vy; node.z += node.vz;
  });
  a3 = Math.max(a3 * 0.99, 0.02);
}

function payloadHealth(payloadNodes, payloadEdges) {
  const base = data.machine?.health || {};
  const degree = Object.fromEntries(payloadNodes.map(node => [node.id, 0]));
  const adjacency = Object.fromEntries(payloadNodes.map(node => [node.id, []]));
  payloadEdges.forEach(edge => {
    degree[edge.from] += 1;
    degree[edge.to] += 1;
    adjacency[edge.from].push(edge.to);
    adjacency[edge.to].push(edge.from);
  });
  const seen = new Set();
  const componentSizes = [];
  payloadNodes.forEach(node => {
    if (seen.has(node.id)) return;
    const pending = [node.id];
    let size = 0;
    seen.add(node.id);
    while (pending.length) {
      const current = pending.pop();
      size += 1;
      adjacency[current].forEach(neighbor => {
        if (seen.has(neighbor)) return;
        seen.add(neighbor);
        pending.push(neighbor);
      });
    }
    componentSizes.push(size);
  });
  componentSizes.sort((a, b) => b - a);
  const tierCounts = { 1: 0, 2: 0, 3: 0 };
  payloadNodes.forEach(node => { tierCounts[node.tier ?? 3] = (tierCounts[node.tier ?? 3] || 0) + 1; });
  const isolatedNodes = payloadNodes.filter(node => degree[node.id] === 0).length;
  return {
    ...base,
    nodeCount: payloadNodes.length,
    edgeCount: payloadEdges.length,
    connectedNodes: payloadNodes.length - isolatedNodes,
    isolatedNodes,
    componentCount: componentSizes.length,
    largestComponent: componentSizes[0] || 0,
    largestComponentCoverage: payloadNodes.length ? Math.round(((componentSizes[0] || 0) / payloadNodes.length) * 100) : 0,
    relationTypes: new Set(payloadEdges.map(edge => edge.rel)).size,
    tierCounts,
    fullNamesOver42: payloadNodes.filter(node => String(node.name || '').length > 42).length,
    compactNamesOver42: payloadNodes.filter(node => String(node.shortName || '').length > 42).length,
    latestUpdate: payloadNodes.reduce((latest, node) => {
      const date = node.updated || node.created || '';
      return date > latest ? date : latest;
    }, ''),
  };
}

const serializeNodes = payloadNodes => payloadNodes.map(node => ({
  id: node.id,
  name: node.name,
  shortName: node.shortName,
  category: node.category,
  tier: node.tier ?? 3,
  learned: node.learned,
  context: node.context,
  tags: node.tags || [],
  source: node.source,
  confidence: node.confidence,
  created: node.created,
  updated: node.updated,
  x: +node.x.toFixed(2),
  y: +node.y.toFixed(2),
  z: +node.z.toFixed(2),
}));

const serializeEdges = payloadEdges => payloadEdges.map(edge => ({ from: edge.from, to: edge.to, rel: edge.rel }));
const viewerCss = readFileSync(CSS3D, 'utf8');
const app3d = readFileSync(APP3D, 'utf8');

const viewerMarkup = `
  <div class="brain-app">
    <header class="brain-topbar">
      <div>
        <p class="brain-kicker">Agent memory system</p>
        <div class="brain-title-row"><h1 class="brain-title">Think Bank</h1><span class="brain-status" id="brain-status"></span></div>
      </div>
      <div class="brain-metrics" aria-label="Think Bank totals">
        <div class="brain-metric"><strong id="node-count"></strong><span>thoughts</span></div>
        <div class="brain-metric"><strong id="edge-count"></strong><span>connections</span></div>
        <div class="brain-metric"><strong id="coverage-count"></strong><span>main web</span></div>
        <div class="brain-metric"><strong id="latest-update"></strong><span>latest learning</span></div>
      </div>
      <div class="view-tabs" role="tablist" aria-label="Think Bank views">
        <button type="button" class="view-tab" data-view="map" role="tab" aria-selected="true">3D Map</button>
        <button type="button" class="view-tab" data-view="ledger" role="tab" aria-selected="false">Learning</button>
        <button type="button" class="view-tab" data-view="health" role="tab" aria-selected="false">System Health</button>
      </div>
    </header>

    <section class="brain-view is-active" id="map-view" role="tabpanel">
      <div class="map-layout">
        <aside class="index-rail" aria-label="Knowledge index">
          <label class="search-label" for="search"><span>Find a thought</span><input class="search-input" id="search" type="search" placeholder="Search titles or lessons"></label>
          <div class="search-results" id="search-results"></div>
          <div class="category-heading"><strong>Knowledge areas</strong><span>select one</span></div>
          <div class="category-list" id="category-list"></div>
        </aside>

        <div class="graph-stage" id="graph-stage">
          <div class="mobile-explore">
            <label class="sr-only" for="mobile-search">Find a thought</label>
            <input class="search-input" id="mobile-search" type="search" placeholder="Find a thought">
            <label class="sr-only" for="category-mobile">Knowledge area</label>
            <select class="mobile-category" id="category-mobile"></select>
          </div>
          <canvas id="c" role="img" aria-label="Interactive 3D map of Think Bank thoughts and their connections"></canvas>
          <div class="graph-tools">
            <button type="button" class="tool-button" id="orbit" aria-pressed="false">Orbit</button>
            <button type="button" class="tool-button" id="reset">Reset view</button>
          </div>
          <p class="map-note" id="map-note">Select a node to trace what shaped it and what it changes.</p>
        </div>

        <aside class="thought-panel" id="thought-panel" aria-live="polite">
          <div class="panel-empty">
            <p class="section-kicker">Connection reader</p>
            <h2>Pick one thought.</h2>
            <p>The map will isolate its direct network. Arrows show direction. The inspector explains each relationship in plain language.</p>
            <div class="connection-key">
              <div class="key-row"><strong>Shapes this</strong><span>Thoughts that feed, support, or refine the selected lesson.</span></div>
              <div class="key-row"><strong>This shapes</strong><span>Thoughts the selected lesson influences next.</span></div>
            </div>
          </div>
          <div class="panel-content">
            <div class="panel-head">
              <div class="node-category"><span class="category-dot" id="panel-category-dot"></span><span id="panel-category"></span></div>
              <h2 id="panel-name"></h2>
              <button type="button" class="close-button" id="panel-close" aria-label="Close thought details">&times;</button>
              <div class="node-meta"><span class="meta-pill" id="panel-source"></span><span class="meta-pill" id="panel-tier"></span><span class="meta-pill" id="panel-date"></span></div>
            </div>
            <div class="field"><p class="field-label">What the agent learned</p><p class="field-value" id="panel-learned"></p></div>
            <div class="connection-section"><h3>What shapes this thought</h3><div class="connection-list" id="inbound-links"></div></div>
            <div class="connection-section"><h3>What this thought shapes</h3><div class="connection-list" id="outbound-links"></div></div>
            <div class="field"><p class="field-label">Why it entered memory</p><p class="field-value is-context" id="panel-context"></p></div>
          </div>
        </aside>
      </div>
    </section>

    <section class="brain-view" id="ledger-view" role="tabpanel">
      <div class="content-view"><div class="content-shell">
        <div class="content-head">
          <div><p class="section-kicker">Learning ledger</p><h2>What the agents retained</h2><p>Every row separates the quick title from the reusable lesson. Open a row to trace its place in the 3D map.</p></div>
          <div class="ledger-actions"><label class="sr-only" for="ledger-search">Search the learning ledger</label><input class="search-input" id="ledger-search" type="search" placeholder="Search the ledger"><span class="content-count" id="ledger-count"></span></div>
        </div>
        <div class="ledger-list" id="ledger-list"></div>
      </div></div>
    </section>

    <section class="brain-view" id="health-view" role="tabpanel">
      <div class="content-view"><div class="content-shell">
        <div class="content-head"><div><p class="section-kicker">System health</p><h2>Is the Think Bank working?</h2><p>The answer comes from the graph itself. These checks are derived from the current build, not entered by hand.</p></div></div>
        <div class="health-summary">
          <div class="health-lead"><h3 id="health-title"></h3><p id="health-description"></p></div>
          <div class="health-stat"><strong id="health-coverage"></strong><span>of thoughts sit in the main connected web</span></div>
          <div class="health-stat"><strong id="health-isolated"></strong><span>thoughts have no connection yet</span></div>
          <div class="health-stat"><strong id="health-latest"></strong><span>most recent retained lesson</span></div>
        </div>

        <div class="health-grid">
          <div>
            <section class="health-section"><h3>Build audit</h3><div class="audit-list" id="health-audit"></div></section>
            <section class="health-section"><h3>How learning reaches the next agent</h3><div class="learning-flow">
              <div class="flow-step"><strong>1. Capture</strong><span>A self-grade, agent lesson, or operator principle becomes a node.</span></div>
              <div class="flow-step"><strong>2. Connect</strong><span>The node links to related knowledge with a directional relationship.</span></div>
              <div class="flow-step"><strong>3. Validate</strong><span>The build normalizes labels, removes invalid links, and checks graph health.</span></div>
              <div class="flow-step"><strong>4. Inject</strong><span>Always-on rules and matching triggers enter the next agent's context.</span></div>
            </div></section>
          </div>
          <div>
            <section class="health-section"><h3>What each connection means</h3><table class="relation-table"><thead><tr><th>Relationship</th><th>Read it as</th></tr></thead><tbody id="relation-body"></tbody></table></section>
            <section class="health-section"><div class="category-heading"><h3>Unlinked thought queue</h3><span id="cleanup-count"></span></div><div class="cleanup-list" id="cleanup-list"></div></section>
          </div>
        </div>
      </div></div>
    </section>
    <div id="err"></div>
  </div>`;

const data3 = JSON.stringify({
  categories: cats,
  nodes: serializeNodes(n3),
  edges: serializeEdges(e3),
  health: payloadHealth(n3, e3),
});

const html3 = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Think Bank | Knowledge Explorer</title>
<style>${viewerCss}</style>
</head><body class="tb-local">
  <main id="stage">${viewerMarkup}</main>
  <script>window.THINK_BANK = ${data3};</script>
  <script>${app3d}</script>
</body></html>`;
writeFileSync(OUT3, html3);

// ---- Deployed staff-gated page (/think-bank), security nodes stripped from payload ----
const depNodes = n3.filter(node => !DEPLOY_EXCLUDE.has(node.category));
const depIds = new Set(depNodes.map(node => node.id));
const depEdges = e3.filter(edge => depIds.has(edge.from) && depIds.has(edge.to));
const depCats = cats.filter(category => depNodes.some(node => node.category === category.id));
const dataDeploy = JSON.stringify({
  categories: depCats,
  nodes: serializeNodes(depNodes),
  edges: serializeEdges(depEdges),
  health: payloadHealth(depNodes, depEdges),
});

const deployHtml = `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Think Bank - Blue Chip Signals</title>
<link rel="icon" href="/assets/images/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/assets/images/apple-touch-icon.png">
<link rel="stylesheet" href="/assets/css/signal-style.css">
<style>${viewerCss}</style>
</head><body class="tb-deploy">
  <section id="auth-gate"><div class="gi">
    <div class="gate-spinner" id="gate-spinner"></div>
    <h2 id="gate-title">Verifying access</h2>
    <p id="gate-msg">Checking your staff credentials.</p>
    <a href="/login" class="gate-btn hidden" id="gate-login">Go to login</a>
  </div></section>
  <div id="nav-placeholder" data-nav-type="internal" data-base="/"></div>
  <script src="/assets/js/nav-component.js"></script>
  <main id="stage" class="hidden">${viewerMarkup}</main>
  <script type="module">
    import { getSupabase } from '/src/lib/supabase-browser.js';
    import { isStaffUser } from '/assets/js/supabase-auth-check.js';
    function gate(title, message, showLogin) {
      document.getElementById('gate-spinner').classList.add('hidden');
      document.getElementById('gate-title').textContent = title;
      document.getElementById('gate-msg').textContent = message;
      if (showLogin) document.getElementById('gate-login').classList.remove('hidden');
    }
    (async () => {
      try {
        const supabase = await getSupabase();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return gate('Sign in required', 'Sign in as staff to view the Think Bank.', true);
        const staff = await isStaffUser(supabase);
        if (!staff) return gate('Access denied', 'Your account is not authorized for the Think Bank.');
        document.getElementById('auth-gate').style.display = 'none';
        document.getElementById('stage').classList.remove('hidden');
        window.dispatchEvent(new Event('resize'));
      } catch (error) {
        gate('Something went wrong', 'Could not verify access. Refresh to retry.');
      }
    })();
  </script>
  <script>window.THINK_BANK = ${dataDeploy};</script>
  <script>${app3d}</script>
</body></html>`;
writeFileSync(OUT_DEPLOY, deployHtml);

console.log(`Rendered ${OUT} (static SVG), ${OUT3} (3D explorer), ${OUT_DEPLOY} (staff-gated deploy: ${depNodes.length}/${nodes.length} nodes, security stripped) - ${edges.length} edges`);
